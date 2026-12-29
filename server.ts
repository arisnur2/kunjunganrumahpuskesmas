import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { db } from './server/db.ts';
import {
  createSessionToken,
  extractBearerToken,
  getEnvAdminEmail,
  getEnvKaderUsername,
  getEnvPjUsername,
  hashPassword,
  isEnvAdminConfigured,
  isEnvKaderConfigured,
  isEnvPjConfigured,
  verifyEnvAdminPassword,
  verifyEnvKaderPassword,
  verifyEnvPjPassword,
  verifyPassword,
  verifySessionToken,
  type SessionPayload,
  type UserRole,
} from './server/auth.ts';
import {
  PROGRAMS,
  PROGRAM_CODES,
  VILLAGES,
  maskNik,
  type ProgramCode,
  type VisitRecord,
  type VisitStatus,
} from './src/shared/constants.ts';

declare global {
  namespace Express {
    interface Request {
      authUser?: SessionPayload;
    }
  }
}

const PORT = Number(process.env.PORT || 3000);

const visitSchema = z.object({
  visit_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD'),
  program_code: z.enum(PROGRAM_CODES as [ProgramCode, ...ProgramCode[]]),
  village: z.string().min(2).max(80),
  dusun_rt_rw: z.string().max(120).optional().default(''),
  patient_name: z.string().min(2, 'Nama pasien/KK wajib diisi').max(120),
  nik: z.string().max(32).optional().default(''),
  gender: z.enum(['L', 'P']).default('P'),
  age: z.union([z.number().int().min(0).max(130), z.null()]).optional().default(null),
  phone: z.string().max(32).optional().default(''),
  officer_name: z.string().min(2, 'Nama petugas wajib diisi').max(120),
  category: z.string().min(2).max(120),
  findings: z.string().max(1000).optional().default(''),
  action_taken: z.string().max(1000).optional().default(''),
  status: z.enum(['selesai', 'tindak_lanjut', 'rujukan']).default('selesai'),
  extra: z.record(z.string(), z.string().max(300)).optional().default({}),
});

const targetsSchema = z.object({
  yearMonth: z.string().regex(/^\d{4}-\d{2}$/),
  targets: z.array(
    z.object({
      program_code: z.enum(PROGRAM_CODES as [ProgramCode, ...ProgramCode[]]),
      target_count: z.number().int().min(0).max(5000),
    })
  ),
});

const staffSchema = z.object({
  name: z.string().min(2).max(120),
  nip: z.string().max(60).optional().default(''),
  role_title: z.string().min(2).max(100),
  program_focus: z.string().max(40).optional().default('semua'),
  village_area: z.string().max(200).optional().default('Semua Desa'),
  phone: z.string().max(32).optional().default(''),
});

const settingsSchema = z.object({
  puskesmas_name: z.string().min(2).max(150).optional(),
  kepala_puskesmas: z.string().min(2).max(150).optional(),
  nip_kepala: z.string().max(60).optional(),
  alamat: z.string().max(250).optional(),
});

function maskPhone(phone: string | undefined | null): string {
  if (!phone) return '-';
  const clean = phone.replace(/\s+/g, '');
  if (clean.length < 7) return clean;
  return `${clean.slice(0, 4)}••••${clean.slice(-3)}`;
}

function redactVisitForPublic(row: VisitRecord): VisitRecord {
  return {
    ...row,
    nik: row.nik ? maskNik(row.nik) : '',
    phone: row.phone ? maskPhone(row.phone) : '',
  };
}

async function logAudit(
  actor: SessionPayload,
  action: string,
  entityType: string,
  entityId: string | number,
  summary: string
): Promise<void> {
  try {
    await db.execute(
      `INSERT INTO audit_logs (actor_email, actor_role, action, entity_type, entity_id, summary)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [actor.email, actor.role, action, entityType, String(entityId), summary.slice(0, 300)]
    );
  } catch (err) {
    console.error('Audit log error:', err);
  }
}

function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  const token = extractBearerToken(req.headers.authorization);
  const payload = verifySessionToken(token);
  if (payload) {
    req.authUser = payload;
  }
  next();
}

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req.headers.authorization);
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
    return;
  }
  req.authUser = payload;
  next();
}

function requireStaffOrAdmin(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req.headers.authorization);
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
    return;
  }
  if (payload.role !== 'admin' && payload.role !== 'petugas') {
    res.status(403).json({ error: 'Akses ini khusus untuk Admin atau Karyawan/Pemegang Program.' });
    return;
  }
  req.authUser = payload;
  next();
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req.headers.authorization);
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Sesi tidak valid. Silakan masuk sebagai Admin.' });
    return;
  }
  if (payload.role !== 'admin') {
    res.status(403).json({ error: 'Akses ini khusus untuk Administrator Puskesmas.' });
    return;
  }
  req.authUser = payload;
  next();
}

function getDaysInMonth(ym: string): number {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

function getPreviousYearMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

async function startServer() {
  await db.init();

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Basic security headers (compatible with AI Studio iframe embedding)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Health & storage mode check
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      app: 'Kunjungan Rumah Puskesmas Kebonagung Pacitan',
      storageMode: db.getMode(),
    });
  });

  // Auth status (apakah admin sudah di-setup atau env ADMIN_PASSWORD sudah aktif)
  app.get('/api/auth/status', optionalAuth, async (req, res) => {
    try {
      const envConfigured = isEnvAdminConfigured();
      const adminRow = await db.query<{ cnt: number }>(
        `SELECT COUNT(*) as cnt FROM users WHERE role = 'admin'`
      );
      const hasDbAdmin = Number(adminRow.results[0]?.cnt ?? 0) > 0;
      res.json({
        needsSetup: !envConfigured && !hasDbAdmin,
        envAdminActive: envConfigured,
        storageMode: db.getMode(),
        user: req.authUser
          ? {
              email: req.authUser.email,
              name: req.authUser.name,
              role: req.authUser.role,
            }
          : null,
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal memeriksa status autentikasi.' });
    }
  });

  // First-run atomic admin setup/claim route (locks itself once claimed or when env ADMIN_PASSWORD is set)
  app.post('/api/auth/setup', async (req, res) => {
    try {
      if (isEnvAdminConfigured()) {
        res.status(409).json({
          error: 'Password admin sudah dikonfigurasi melalui variabel server ADMIN_PASSWORD.',
        });
        return;
      }

      const existing = await db.query<{ cnt: number }>(
        `SELECT COUNT(*) as cnt FROM users WHERE role = 'admin'`
      );
      if (Number(existing.results[0]?.cnt ?? 0) > 0) {
        res.status(409).json({
          error: 'Akun admin pertama sudah diaktifkan. Silakan masuk dengan kredensial yang ada.',
        });
        return;
      }

      const parsed = z
        .object({
          name: z.string().min(2).max(120),
          email: z.string().email().max(150),
          password: z.string().min(8, 'Password minimal 8 karakter').max(128),
        })
        .safeParse(req.body);

      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Input tidak valid.' });
        return;
      }

      const { name, email, password } = parsed.data;
      const { hash, salt } = hashPassword(password);
      const result = await db.execute(
        `INSERT INTO users (email, name, role, jabatan, password_hash, password_salt)
         VALUES (?, ?, 'admin', 'Administrator Puskesmas', ?, ?)`,
        [email.toLowerCase().trim(), name.trim(), hash, salt]
      );

      const userId = Number(result.meta?.last_row_id ?? 1);
      const sessionPayload = {
        userId,
        email: email.toLowerCase().trim(),
        name: name.trim(),
        role: 'admin' as const,
      };
      const token = createSessionToken(sessionPayload);
      await logAudit(
        { ...sessionPayload, exp: Date.now() },
        'ADMIN_SETUP',
        'users',
        userId,
        `Aktivasi akun admin pertama (${sessionPayload.email})`
      );

      res.status(201).json({
        token,
        user: { email: sessionPayload.email, name: sessionPayload.name, role: sessionPayload.role },
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal mengaktifkan akun admin.' });
    }
  });

  // Login Admin / Pemegang Program / Kader
  app.post('/api/auth/login', async (req, res) => {
    try {
      const parsed = z
        .object({
          email: z.string().min(3).max(150),
          password: z.string().min(1).max(128),
          expectedRole: z.enum(['admin', 'petugas', 'kader']).optional(),
        })
        .safeParse(req.body);

      if (!parsed.success) {
        res.status(400).json({ error: 'User ID / Email dan password wajib diisi.' });
        return;
      }

      const email = parsed.data.email.toLowerCase().trim();
      const { password, expectedRole } = parsed.data;
      const envEmail = getEnvAdminEmail().toLowerCase().trim();
      const envPj = getEnvPjUsername().toLowerCase().trim();
      const envKader = getEnvKaderUsername().toLowerCase().trim();

      const rejectWrongPortal = (actualRole: UserRole): boolean => {
        if (!expectedRole || expectedRole === actualRole) return false;
        if (actualRole === 'petugas') {
          res.status(403).json({
            error: 'Akun ini adalah akun Karyawan/Pemegang Program. Silakan masuk melalui menu Login Karyawan.',
          });
          return true;
        }
        if (actualRole === 'kader') {
          res.status(403).json({
            error: 'Akun ini adalah akun Kader Kunjungan Rumah. Silakan masuk melalui menu Login Kader.',
          });
          return true;
        }
        res.status(403).json({
          error: 'Akun ini adalah akun Administrator. Silakan masuk melalui menu Login Admin.',
        });
        return true;
      };

      // Prioritas utama: ADMIN_PASSWORD / PJPROGRAM_PASSWORD / KADER_PASSWORD di environment server
      if (isEnvAdminConfigured() && email === envEmail && verifyEnvAdminPassword(password)) {
        if (rejectWrongPortal('admin')) return;
        const sessionPayload = {
          userId: 0,
          email: envEmail,
          name: 'Admin Puskesmas Kebonagung',
          role: 'admin' as const,
        };
        const token = createSessionToken(sessionPayload);
        await logAudit(
          { ...sessionPayload, exp: Date.now() },
          'LOGIN',
          'auth',
          0,
          'Admin masuk menggunakan kredensial server'
        );
        res.json({
          token,
          user: { email: sessionPayload.email, name: sessionPayload.name, role: sessionPayload.role },
        });
        return;
      }

      if (isEnvPjConfigured() && email === envPj && verifyEnvPjPassword(password)) {
        if (rejectWrongPortal('petugas')) return;
        const sessionPayload = {
          userId: 0,
          email: envPj,
          name: 'Pemegang Program',
          role: 'petugas' as const,
        };
        const token = createSessionToken(sessionPayload);
        await logAudit(
          { ...sessionPayload, exp: Date.now() },
          'LOGIN',
          'auth',
          0,
          'Pemegang program masuk menggunakan kredensial server'
        );
        res.json({
          token,
          user: { email: sessionPayload.email, name: sessionPayload.name, role: sessionPayload.role },
        });
        return;
      }

      if (isEnvKaderConfigured() && email === envKader && verifyEnvKaderPassword(password)) {
        if (rejectWrongPortal('kader')) return;
        const sessionPayload = {
          userId: 0,
          email: envKader,
          name: 'Kader Puskesmas Kebonagung',
          role: 'kader' as const,
        };
        const token = createSessionToken(sessionPayload);
        await logAudit(
          { ...sessionPayload, exp: Date.now() },
          'LOGIN',
          'auth',
          0,
          'Kader masuk menggunakan kredensial server'
        );
        res.json({
          token,
          user: { email: sessionPayload.email, name: sessionPayload.name, role: sessionPayload.role },
        });
        return;
      }

      const userRes = await db.query<{
        id: number;
        email: string;
        name: string;
        role: UserRole;
        password_hash: string;
        password_salt: string;
        active: number;
      }>(
        `SELECT id, email, name, role, password_hash, password_salt, active FROM users WHERE LOWER(TRIM(email)) = ?`,
        [email]
      );

      const user = userRes.results[0];
      if (!user || !user.active || !verifyPassword(password, user.password_hash, user.password_salt)) {
        res.status(401).json({ error: 'User ID/email atau password tidak sesuai.' });
        return;
      }

      if (rejectWrongPortal(user.role)) return;

      const sessionPayload = {
        userId: Number(user.id),
        email: user.email,
        name: user.name,
        role: user.role,
      };
      const token = createSessionToken(sessionPayload);
      await logAudit(
        { ...sessionPayload, exp: Date.now() },
        'LOGIN',
        'auth',
        user.id,
        `Pengguna masuk (${user.role})`
      );

      res.json({
        token,
        user: { email: user.email, name: user.name, role: user.role },
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Terjadi kesalahan saat proses masuk.' });
    }
  });

  // Ringkasan & Statistik Bulanan + Grafik Tren Harian + Matriks Program x Desa (khusus Admin & Karyawan)
  app.get('/api/summary', requireStaffOrAdmin, async (req, res) => {
    try {
      const now = new Date();
      const defaultYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const rawMonth = String(req.query.month || defaultYm);
      const yearMonth = /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : defaultYm;
      const programFilter = String(req.query.program || 'semua');
      const validProgram =
        programFilter !== 'semua' && PROGRAM_CODES.includes(programFilter as ProgramCode)
          ? (programFilter as ProgramCode)
          : null;

      const prevYm = getPreviousYearMonth(yearMonth);
      const daysInMonth = getDaysInMonth(yearMonth);

      const currentParams: unknown[] = [`${yearMonth}-%`];
      let currentWhere = 'WHERE visit_date LIKE ?';
      if (validProgram) {
        currentWhere += ' AND program_code = ?';
        currentParams.push(validProgram);
      }

      const prevParams: unknown[] = [`${prevYm}-%`];
      let prevWhere = 'WHERE visit_date LIKE ?';
      if (validProgram) {
        prevWhere += ' AND program_code = ?';
        prevParams.push(validProgram);
      }

      const [visitsRes, prevCountRes, targetsRes] = await Promise.all([
        db.query<{
          visit_date: string;
          program_code: ProgramCode;
          village: string;
          status: VisitStatus;
          verified: number;
        }>(
          `SELECT visit_date, program_code, village, status, verified FROM visits ${currentWhere}`,
          currentParams
        ),
        db.query<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM visits ${prevWhere}`, prevParams),
        db.query<{ program_code: ProgramCode; target_count: number }>(
          `SELECT program_code, target_count FROM program_targets WHERE year_month = ?`,
          [yearMonth]
        ),
      ]);

      const rows = visitsRes.results;
      const previousMonthTotal = Number(prevCountRes.results[0]?.cnt ?? 0);

      const targetMap: Record<ProgramCode, number> = {} as Record<ProgramCode, number>;
      for (const prog of PROGRAMS) {
        targetMap[prog.code] = prog.defaultTarget;
      }
      for (const t of targetsRes.results) {
        if (PROGRAM_CODES.includes(t.program_code)) {
          targetMap[t.program_code] = Number(t.target_count);
        }
      }

      const statusCounts = { selesai: 0, tindak_lanjut: 0, rujukan: 0 };
      let verifiedCount = 0;
      const villageSet = new Set<string>();

      const programBuckets = new Map<
        ProgramCode,
        { count: number; selesai: number; tindak_lanjut: number; rujukan: number; verified: number }
      >();
      for (const prog of PROGRAMS) {
        programBuckets.set(prog.code, { count: 0, selesai: 0, tindak_lanjut: 0, rujukan: 0, verified: 0 });
      }

      const dailyBuckets = new Map<
        number,
        {
          day: number;
          date: string;
          total: number;
          selesai: number;
          tindak_lanjut: number;
          rujukan: number;
          [key: string]: string | number;
        }
      >();
      for (let d = 1; d <= daysInMonth; d++) {
        const dayObj: {
          day: number;
          date: string;
          total: number;
          selesai: number;
          tindak_lanjut: number;
          rujukan: number;
          [key: string]: string | number;
        } = {
          day: d,
          date: `${yearMonth}-${String(d).padStart(2, '0')}`,
          total: 0,
          selesai: 0,
          tindak_lanjut: 0,
          rujukan: 0,
        };
        for (const code of PROGRAM_CODES) {
          dayObj[code] = 0;
        }
        dailyBuckets.set(d, dayObj);
      }

      const villageBuckets = new Map<
        string,
        {
          village: string;
          total: number;
          selesai: number;
          tindak_lanjut: number;
          rujukan: number;
          byProgram: Record<ProgramCode, number>;
        }
      >();
      for (const v of VILLAGES) {
        const byProgram = {} as Record<ProgramCode, number>;
        for (const code of PROGRAM_CODES) byProgram[code] = 0;
        villageBuckets.set(v, {
          village: v,
          total: 0,
          selesai: 0,
          tindak_lanjut: 0,
          rujukan: 0,
          byProgram,
        });
      }

      for (const row of rows) {
        const st = row.status === 'rujukan' ? 'rujukan' : row.status === 'tindak_lanjut' ? 'tindak_lanjut' : 'selesai';
        statusCounts[st]++;
        if (Number(row.verified) === 1) verifiedCount++;
        if (row.village) villageSet.add(row.village);

        const pb = programBuckets.get(row.program_code);
        if (pb) {
          pb.count++;
          pb[st]++;
          if (Number(row.verified) === 1) pb.verified++;
        }

        const dayNum = Number(row.visit_date.slice(8, 10));
        const dbk = dailyBuckets.get(dayNum);
        if (dbk) {
          dbk.total++;
          dbk[st]++;
          dbk[row.program_code] = Number(dbk[row.program_code] ?? 0) + 1;
        }

        if (!villageBuckets.has(row.village)) {
          const byProgram = {} as Record<ProgramCode, number>;
          for (const code of PROGRAM_CODES) byProgram[code] = 0;
          villageBuckets.set(row.village, {
            village: row.village,
            total: 0,
            selesai: 0,
            tindak_lanjut: 0,
            rujukan: 0,
            byProgram,
          });
        }
        const vb = villageBuckets.get(row.village)!;
        vb.total++;
        vb[st]++;
        if (PROGRAM_CODES.includes(row.program_code)) {
          vb.byProgram[row.program_code] = (vb.byProgram[row.program_code] || 0) + 1;
        }
      }

      const programSummary = PROGRAMS.map((prog) => {
        const b = programBuckets.get(prog.code)!;
        const target = targetMap[prog.code] ?? prog.defaultTarget;
        const achievementPct = target > 0 ? Math.round((b.count / target) * 100) : 0;
        return {
          code: prog.code,
          name: prog.name,
          shortName: prog.shortName,
          chartColor: prog.chartColor,
          count: b.count,
          target,
          achievementPct,
          selesai: b.selesai,
          tindak_lanjut: b.tindak_lanjut,
          rujukan: b.rujukan,
          verified: b.verified,
        };
      });

      const totalTarget = validProgram
        ? targetMap[validProgram] ?? 0
        : programSummary.reduce((sum, p) => sum + p.target, 0);
      const totalVisits = rows.length;
      const achievementPct = totalTarget > 0 ? Math.round((totalVisits / totalTarget) * 100) : 0;

      res.json({
        yearMonth,
        daysInMonth,
        storageMode: db.getMode(),
        totalVisits,
        previousMonthTotal,
        totalTarget,
        achievementPct,
        verifiedCount,
        statusCounts,
        villagesCovered: villageSet.size,
        totalVillages: VILLAGES.length,
        programSummary,
        dailyTrend: Array.from(dailyBuckets.values()),
        villageSummary: Array.from(villageBuckets.values()).sort((a, b) => b.total - a.total),
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal memuat ringkasan kunjungan.' });
    }
  });

  // Daftar kunjungan (wajib login; NIK & HP tetap disamarkan untuk non-admin)
  app.get('/api/visits', requireAuth, async (req, res) => {
    try {
      const month = String(req.query.month || '');
      const program = String(req.query.program || 'semua');
      const village = String(req.query.village || 'semua');
      const status = String(req.query.status || 'semua');
      const search = String(req.query.search || '').trim();
      const limit = Math.min(Math.max(Number(req.query.limit || 200), 1), 1000);
      const offset = Math.max(Number(req.query.offset || 0), 0);

      const clauses: string[] = [];
      const params: unknown[] = [];

      if (month && /^\d{4}-\d{2}$/.test(month)) {
        clauses.push('visit_date LIKE ?');
        params.push(`${month}-%`);
      }
      if (program && program !== 'semua' && PROGRAM_CODES.includes(program as ProgramCode)) {
        clauses.push('program_code = ?');
        params.push(program);
      }
      if (village && village !== 'semua') {
        clauses.push('village = ?');
        params.push(village);
      }
      if (status && ['selesai', 'tindak_lanjut', 'rujukan'].includes(status)) {
        clauses.push('status = ?');
        params.push(status);
      }
      if (search) {
        clauses.push(
          '(patient_name LIKE ? OR officer_name LIKE ? OR category LIKE ? OR findings LIKE ? OR village LIKE ?)'
        );
        const like = `%${search}%`;
        params.push(like, like, like, like, like);
      }

      if (req.authUser?.role === 'kader') {
        clauses.push('extra_json LIKE ?');
        params.push(`%"kader_user":"${req.authUser.email}"%`);
      }

      const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
      const [countRes, rowsRes] = await Promise.all([
        db.query<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM visits ${where}`, params),
        db.query<VisitRecord>(
          `SELECT * FROM visits ${where} ORDER BY visit_date DESC, id DESC LIMIT ? OFFSET ?`,
          [...params, limit, offset]
        ),
      ]);

      const shouldRedact = req.authUser?.role === 'kader';
      const items = shouldRedact
        ? rowsRes.results.map(redactVisitForPublic)
        : rowsRes.results;

      res.json({
        total: Number(countRes.results[0]?.cnt ?? 0),
        items,
        redacted: shouldRedact,
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal memuat data kunjungan.' });
    }
  });

  // Tambah kunjungan baru (perlu login Admin/Karyawan/Kader)
  app.post('/api/visits', requireAuth, async (req, res) => {
    try {
      const parsed = visitSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data kunjungan tidak valid.' });
        return;
      }

      const v = parsed.data;
      const isKader = req.authUser?.role === 'kader';
      const extraPayload: Record<string, string> = { ...(v.extra ?? {}) };
      if (isKader && req.authUser) {
        extraPayload.sumber_entri = 'kader';
        extraPayload.kader_user = req.authUser.email;
      }
      const result = await db.execute(
        `INSERT INTO visits (
          visit_date, program_code, village, dusun_rt_rw, patient_name, nik, gender, age, phone,
          officer_name, category, findings, action_taken, status, verified, extra_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
        [
          v.visit_date,
          v.program_code,
          v.village,
          v.dusun_rt_rw,
          v.patient_name,
          v.nik,
          v.gender,
          v.age,
          v.phone,
          v.officer_name,
          v.category,
          v.findings,
          v.action_taken,
          v.status,
          JSON.stringify(extraPayload),
        ]
      );

      const id = Number(result.meta?.last_row_id ?? 0);
      await logAudit(
        req.authUser!,
        isKader ? 'CREATE_VISIT_KADER' : 'CREATE_VISIT',
        'visits',
        id,
        `Input ${isKader ? '[Kader] ' : ''}${v.program_code.toUpperCase()} - ${v.patient_name} (${v.village})`
      );

      const created = await db.query<VisitRecord>(`SELECT * FROM visits WHERE id = ?`, [id]);
      res.status(201).json({ item: created.results[0] ?? null });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal menyimpan data kunjungan.' });
    }
  });

  // Update kunjungan (Admin)
  app.put('/api/visits/:id', requireAdmin, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'ID kunjungan tidak valid.' });
        return;
      }

      const parsed = visitSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data perubahan tidak valid.' });
        return;
      }

      const v = parsed.data;
      const result = await db.execute(
        `UPDATE visits SET
          visit_date = ?, program_code = ?, village = ?, dusun_rt_rw = ?, patient_name = ?,
          nik = ?, gender = ?, age = ?, phone = ?, officer_name = ?, category = ?,
          findings = ?, action_taken = ?, status = ?, extra_json = ?, updated_at = datetime('now')
         WHERE id = ?`,
        [
          v.visit_date,
          v.program_code,
          v.village,
          v.dusun_rt_rw,
          v.patient_name,
          v.nik,
          v.gender,
          v.age,
          v.phone,
          v.officer_name,
          v.category,
          v.findings,
          v.action_taken,
          v.status,
          JSON.stringify(v.extra ?? {}),
          id,
        ]
      );

      if ((result.meta?.changes ?? 0) === 0) {
        res.status(404).json({ error: 'Data kunjungan tidak ditemukan.' });
        return;
      }

      await logAudit(
        req.authUser!,
        'UPDATE_VISIT',
        'visits',
        id,
        `Ubah ${v.program_code.toUpperCase()} - ${v.patient_name}`
      );

      const updated = await db.query<VisitRecord>(`SELECT * FROM visits WHERE id = ?`, [id]);
      res.json({ item: updated.results[0] ?? null });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal memperbarui data kunjungan.' });
    }
  });

  // Verifikasi / batal verifikasi kunjungan (Admin)
  app.post('/api/visits/:id/verify', requireAdmin, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'ID kunjungan tidak valid.' });
        return;
      }
      const verified = req.body?.verified ? 1 : 0;
      const result = await db.execute(
        `UPDATE visits SET
          verified = ?, verified_by = ?, verified_at = ?, updated_at = datetime('now')
         WHERE id = ?`,
        [
          verified,
          verified ? req.authUser!.name : '',
          verified ? new Date().toISOString().replace('T', ' ').slice(0, 19) : null,
          id,
        ]
      );

      if ((result.meta?.changes ?? 0) === 0) {
        res.status(404).json({ error: 'Data kunjungan tidak ditemukan.' });
        return;
      }

      await logAudit(
        req.authUser!,
        verified ? 'VERIFY_VISIT' : 'UNVERIFY_VISIT',
        'visits',
        id,
        `${verified ? 'Verifikasi' : 'Batalkan verifikasi'} laporan kunjungan #${id}`
      );
      res.json({ ok: true, id, verified });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal memproses verifikasi.' });
    }
  });

  // Hapus kunjungan (Admin)
  app.delete('/api/visits/:id', requireAdmin, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'ID kunjungan tidak valid.' });
        return;
      }

      const existing = await db.query<{ patient_name: string; program_code: string }>(
        `SELECT patient_name, program_code FROM visits WHERE id = ?`,
        [id]
      );
      if (!existing.results[0]) {
        res.status(404).json({ error: 'Data kunjungan tidak ditemukan.' });
        return;
      }

      await db.execute(`DELETE FROM visits WHERE id = ?`, [id]);
      await logAudit(
        req.authUser!,
        'DELETE_VISIT',
        'visits',
        id,
        `Hapus ${existing.results[0].program_code.toUpperCase()} - ${existing.results[0].patient_name}`
      );
      res.json({ ok: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal menghapus data kunjungan.' });
    }
  });

  // Target bulanan (khusus Admin/Karyawan)
  app.get('/api/targets', requireStaffOrAdmin, async (req, res) => {
    try {
      const now = new Date();
      const defaultYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const ym = /^\d{4}-\d{2}$/.test(String(req.query.month || '')) ? String(req.query.month) : defaultYm;

      const rows = await db.query<{ program_code: ProgramCode; target_count: number }>(
        `SELECT program_code, target_count FROM program_targets WHERE year_month = ?`,
        [ym]
      );
      const map = new Map<string, number>();
      for (const r of rows.results) map.set(r.program_code, Number(r.target_count));

      res.json({
        yearMonth: ym,
        targets: PROGRAMS.map((p) => ({
          program_code: p.code,
          name: p.name,
          target_count: map.has(p.code) ? map.get(p.code)! : p.defaultTarget,
        })),
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal memuat target bulanan.' });
    }
  });

  app.put('/api/targets', requireAdmin, async (req, res) => {
    try {
      const parsed = targetsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Format target bulanan tidak valid.' });
        return;
      }

      const { yearMonth, targets } = parsed.data;
      for (const item of targets) {
        await db.execute(
          `INSERT INTO program_targets (program_code, year_month, target_count, updated_at)
           VALUES (?, ?, ?, datetime('now'))
           ON CONFLICT(program_code, year_month)
           DO UPDATE SET target_count = excluded.target_count, updated_at = datetime('now')`,
          [item.program_code, yearMonth, item.target_count]
        );
      }

      await logAudit(
        req.authUser!,
        'UPDATE_TARGETS',
        'program_targets',
        yearMonth,
        `Memperbarui target bulanan periode ${yearMonth}`
      );
      res.json({ ok: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal menyimpan target bulanan.' });
    }
  });

  // Direktori petugas / kader (khusus Admin/Karyawan)
  app.get('/api/staff', requireStaffOrAdmin, async (req, res) => {
    try {
      const rows = await db.query<{
        id: number;
        name: string;
        nip: string;
        role_title: string;
        program_focus: string;
        village_area: string;
        phone: string;
        active: number;
        created_at: string;
      }>(`SELECT * FROM staff_directory ORDER BY active DESC, name ASC`);

      const isAdmin = req.authUser?.role === 'admin';
      const items = isAdmin
        ? rows.results
        : rows.results.map((r) => ({ ...r, nip: r.nip ? '••••••••' : '', phone: maskPhone(r.phone) }));
      res.json({ items });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal memuat daftar petugas.' });
    }
  });

  app.post('/api/staff', requireAdmin, async (req, res) => {
    try {
      const parsed = staffSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data petugas tidak valid.' });
        return;
      }
      const s = parsed.data;
      const result = await db.execute(
        `INSERT INTO staff_directory (name, nip, role_title, program_focus, village_area, phone)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [s.name, s.nip, s.role_title, s.program_focus, s.village_area, s.phone]
      );
      const id = Number(result.meta?.last_row_id ?? 0);
      await logAudit(req.authUser!, 'CREATE_STAFF', 'staff_directory', id, `Tambah petugas ${s.name}`);
      res.status(201).json({ ok: true, id });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal menambah petugas.' });
    }
  });

  app.delete('/api/staff/:id', requireAdmin, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'ID petugas tidak valid.' });
        return;
      }
      await db.execute(`DELETE FROM staff_directory WHERE id = ?`, [id]);
      await logAudit(req.authUser!, 'DELETE_STAFF', 'staff_directory', id, `Hapus petugas #${id}`);
      res.json({ ok: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal menghapus petugas.' });
    }
  });

  // Pengaturan Puskesmas untuk Kop Laporan (publik hanya nama & alamat)
  app.get('/api/settings', optionalAuth, async (req, res) => {
    try {
      const rows = await db.query<{ key: string; value: string }>(
        `SELECT key, value FROM app_settings WHERE key NOT LIKE '\\_%' ESCAPE '\\'`
      );
      const settings: Record<string, string> = {
        puskesmas_name: 'UPT Puskesmas Kebonagung',
        kepala_puskesmas: 'dr. H. Slamet Widodo',
        nip_kepala: '19760512 200501 1 009',
        alamat: 'Jl. Raya Pacitan–Lorok Km. 12, Kebonagung, Pacitan, Jawa Timur 63561',
      };
      for (const r of rows.results) {
        settings[r.key] = r.value;
      }
      if (!req.authUser) {
        res.json({
          settings: {
            puskesmas_name: settings.puskesmas_name,
            alamat: settings.alamat,
          },
        });
        return;
      }
      res.json({ settings });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal memuat pengaturan.' });
    }
  });

  app.put('/api/settings', requireAdmin, async (req, res) => {
    try {
      const parsed = settingsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data pengaturan tidak valid.' });
        return;
      }
      for (const [k, v] of Object.entries(parsed.data)) {
        if (typeof v === 'string') {
          await db.execute(
            `INSERT INTO app_settings (key, value, updated_at)
             VALUES (?, ?, datetime('now'))
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
            [k, v]
          );
        }
      }
      await logAudit(req.authUser!, 'UPDATE_SETTINGS', 'app_settings', 'global', 'Perbarui identitas kop laporan');
      res.json({ ok: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal menyimpan pengaturan.' });
    }
  });

  // Audit Log (khusus Admin)
  app.get('/api/audit-logs', requireAdmin, async (_req, res) => {
    try {
      const rows = await db.query(`SELECT * FROM audit_logs ORDER BY id DESC LIMIT 100`);
      res.json({ items: rows.results });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal memuat riwayat aktivitas.' });
    }
  });

  // Template Cloudflare D1 (hanya file statis yang diizinkan secara eksplisit)
  app.get('/api/d1/templates', requireAdmin, (_req, res) => {
    try {
      const baseDir = path.resolve(process.cwd());
      const readSafe = (relPath: string): string => {
        const resolved = path.resolve(baseDir, relPath);
        if (!resolved.startsWith(baseDir + path.sep)) return '';
        return fs.existsSync(resolved) ? fs.readFileSync(resolved, 'utf8') : '';
      };

      res.json({
        storageMode: db.getMode(),
        envConfigured: {
          accountId: Boolean(process.env.CLOUDFLARE_ACCOUNT_ID?.trim()),
          databaseId: Boolean(process.env.CLOUDFLARE_D1_DATABASE_ID?.trim()),
          apiToken: Boolean(process.env.CLOUDFLARE_API_TOKEN?.trim()),
        },
        schemaSql: readSafe('schema.sql'),
        wranglerToml: readSafe('wrangler.toml'),
        workerTs: readSafe(path.join('worker', 'index.ts')),
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal membaca template Cloudflare D1.' });
    }
  });

  // Uji koneksi live ke Cloudflare D1 REST API (khusus Admin)
  app.post('/api/d1/test', requireAdmin, async (_req, res) => {
    try {
      const result = await db.testD1Connection();
      res.json(result);
    } catch (err) {
      console.error(err);
      res.status(500).json({ ok: false, configured: false, missing: [], error: 'Gagal menguji koneksi D1.' });
    }
  });

  // Ekspor dump SQL lengkap (schema + seluruh data saat ini) untuk diimpor ke Cloudflare D1
  app.get('/api/d1/export-sql', requireAdmin, async (_req, res) => {
    try {
      const sqlVal = (val: unknown): string => {
        if (val === null || val === undefined) return 'NULL';
        if (typeof val === 'number') return Number.isFinite(val) ? String(val) : 'NULL';
        return `'${String(val).replace(/'/g, "''")}'`;
      };

      const schemaPath = path.resolve(process.cwd(), 'schema.sql');
      const schemaSql = fs.existsSync(schemaPath)
        ? fs
            .readFileSync(schemaPath, 'utf8')
            .split('\n')
            .filter((line) => !line.trim().toUpperCase().startsWith('PRAGMA'))
            .join('\n')
        : '';

      const [usersRes, staffRes, targetsRes, settingsRes, visitsRes] = await Promise.all([
        db.query<Record<string, unknown>>('SELECT id, email, name, role, nip, jabatan, password_hash, password_salt, active, created_at FROM users ORDER BY id ASC'),
        db.query<Record<string, unknown>>('SELECT id, name, nip, role_title, program_focus, village_area, phone, active, created_at FROM staff_directory ORDER BY id ASC'),
        db.query<Record<string, unknown>>('SELECT program_code, year_month, target_count, updated_at FROM program_targets ORDER BY year_month ASC, program_code ASC'),
        db.query<Record<string, unknown>>('SELECT key, value, updated_at FROM app_settings ORDER BY key ASC'),
        db.query<Record<string, unknown>>('SELECT id, visit_date, program_code, village, dusun_rt_rw, patient_name, nik, gender, age, phone, officer_name, category, findings, action_taken, status, verified, verified_by, verified_at, extra_json, created_at, updated_at FROM visits ORDER BY id ASC'),
      ]);

      const lines: string[] = [
        '-- Dump Migrasi Cloudflare D1: Kunjungan Rumah Puskesmas Kebonagung Pacitan',
        `-- Dibuat pada: ${new Date().toISOString()}`,
        '-- Jalankan: npx wrangler d1 execute kunjuganrumahpkm --remote --file=./dump-d1-pkm-kebonagung.sql',
        '',
        schemaSql.trim(),
        '',
        '-- Akun Pengguna (password sudah ter-hash scrypt + salt)',
      ];

      for (const u of usersRes.results) {
        lines.push(
          `INSERT OR IGNORE INTO users (id, email, name, role, nip, jabatan, password_hash, password_salt, active, created_at) VALUES (${sqlVal(u.id)}, ${sqlVal(u.email)}, ${sqlVal(u.name)}, ${sqlVal(u.role)}, ${sqlVal(u.nip)}, ${sqlVal(u.jabatan)}, ${sqlVal(u.password_hash)}, ${sqlVal(u.password_salt)}, ${sqlVal(u.active)}, ${sqlVal(u.created_at)});`
        );
      }

      lines.push('', '-- Direktori Petugas & Kader');
      for (const s of staffRes.results) {
        lines.push(
          `INSERT OR IGNORE INTO staff_directory (id, name, nip, role_title, program_focus, village_area, phone, active, created_at) VALUES (${sqlVal(s.id)}, ${sqlVal(s.name)}, ${sqlVal(s.nip)}, ${sqlVal(s.role_title)}, ${sqlVal(s.program_focus)}, ${sqlVal(s.village_area)}, ${sqlVal(s.phone)}, ${sqlVal(s.active)}, ${sqlVal(s.created_at)});`
        );
      }

      lines.push('', '-- Target Bulanan Program');
      for (const t of targetsRes.results) {
        lines.push(
          `INSERT OR IGNORE INTO program_targets (program_code, year_month, target_count, updated_at) VALUES (${sqlVal(t.program_code)}, ${sqlVal(t.year_month)}, ${sqlVal(t.target_count)}, ${sqlVal(t.updated_at)});`
        );
      }

      lines.push('', '-- Pengaturan Kop Laporan Puskesmas');
      for (const st of settingsRes.results) {
        lines.push(
          `INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES (${sqlVal(st.key)}, ${sqlVal(st.value)}, ${sqlVal(st.updated_at)});`
        );
      }

      lines.push('', '-- Data Kunjungan Rumah');
      for (const v of visitsRes.results) {
        lines.push(
          `INSERT OR IGNORE INTO visits (id, visit_date, program_code, village, dusun_rt_rw, patient_name, nik, gender, age, phone, officer_name, category, findings, action_taken, status, verified, verified_by, verified_at, extra_json, created_at, updated_at) VALUES (${sqlVal(v.id)}, ${sqlVal(v.visit_date)}, ${sqlVal(v.program_code)}, ${sqlVal(v.village)}, ${sqlVal(v.dusun_rt_rw)}, ${sqlVal(v.patient_name)}, ${sqlVal(v.nik)}, ${sqlVal(v.gender)}, ${sqlVal(v.age)}, ${sqlVal(v.phone)}, ${sqlVal(v.officer_name)}, ${sqlVal(v.category)}, ${sqlVal(v.findings)}, ${sqlVal(v.action_taken)}, ${sqlVal(v.status)}, ${sqlVal(v.verified)}, ${sqlVal(v.verified_by)}, ${sqlVal(v.verified_at)}, ${sqlVal(v.extra_json)}, ${sqlVal(v.created_at)}, ${sqlVal(v.updated_at)});`
        );
      }

      res.json({
        filename: 'dump-d1-pkm-kebonagung.sql',
        sql: lines.join('\n'),
        rowCounts: {
          users: usersRes.results.length,
          staff: staffRes.results.length,
          targets: targetsRes.results.length,
          settings: settingsRes.results.length,
          visits: visitsRes.results.length,
        },
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal membuat file dump SQL Cloudflare D1.' });
    }
  });

  // Vite middleware (dev) / static dist (prod)
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Server Kunjungan Rumah Puskesmas Kebonagung berjalan di http://localhost:${PORT} (mode DB: ${db.getMode()})`
    );
  });
}

startServer().catch((err) => {
  console.error('Gagal memulai server:', err);
  process.exit(1);
});
