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
  MAX_ATTACHMENTS_PER_KIND,
  PROGRAMS,
  PROGRAM_CODES,
  VILLAGES,
  combineDusunRtRw,
  isSafeExternalUrl,
  maskNik,
  mergePrograms,
  safeParseJsonArray,
  slugifyKey,
  splitLegacyDusunRtRw,
  type CustomCriteriaGroup,
  type CustomMenuItem,
  type ProgramCode,
  type ProgramDef,
  type VisitRecord,
  type VisitStatus,
} from './src/shared/constants.ts';
import {
  decodeBase64ToBytes,
  isInlineSafeMime,
  validateAttachmentUpload,
} from './src/shared/attachmentValidation.ts';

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
  program_code: z.string().regex(/^[a-z0-9_]{2,40}$/, 'Kode program tidak valid'),
  village: z.string().min(2).max(80),
  dusun: z.string().max(80).optional().default(''),
  rt_rw: z.string().max(40).optional().default(''),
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
      program_code: z.string().regex(/^[a-z0-9_]{2,40}$/),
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

const programExtraFieldSchema = z.object({
  key: z.string().min(1).max(40),
  label: z.string().min(1).max(80),
  type: z.enum(['text', 'select', 'number']),
  options: z.array(z.string().min(1).max(120)).max(50).optional(),
  placeholder: z.string().max(120).optional(),
});

const programSaveSchema = z.object({
  code: z.string().min(2).max(40).optional(),
  name: z.string().min(2, 'Nama program wajib diisi').max(120),
  shortName: z.string().min(1, 'Nama singkat wajib diisi').max(28),
  cluster: z.string().max(80).optional().default('Program Tambahan'),
  description: z.string().max(400).optional().default(''),
  chartColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().default('#0F766E'),
  defaultTarget: z.number().int().min(0).max(5000).optional().default(20),
  categories: z.array(z.string().min(1).max(120)).min(1, 'Minimal 1 kategori kunjungan').max(50),
  extraFields: z.array(programExtraFieldSchema).max(12).optional().default([]),
  active: z.boolean().optional().default(true),
});

const menuSaveSchema = z.object({
  id: z.string().max(50).optional(),
  label: z.string().min(2, 'Nama menu wajib diisi').max(60),
  icon: z.enum(['file', 'book', 'megaphone', 'link', 'clipboard', 'folder', 'activity', 'map']).optional().default('file'),
  menu_type: z.enum(['halaman', 'tautan', 'program_filter']).default('halaman'),
  target: z.string().max(400).optional().default(''),
  content: z.string().max(8000).optional().default(''),
  allowed_roles: z.string().max(60).optional().default('admin,petugas'),
  sort_order: z.number().int().min(0).max(999).optional().default(50),
  active: z.boolean().optional().default(true),
});

const criteriaSaveSchema = z.object({
  key: z.string().max(50).optional(),
  label: z.string().min(2, 'Nama kriteria wajib diisi').max(80),
  scope: z.string().max(40).optional().default('semua'),
  options: z.array(z.string().min(1).max(120)).min(1, 'Minimal 1 pilihan kriteria').max(60),
  required: z.boolean().optional().default(false),
  active: z.boolean().optional().default(true),
});

const CONFIG_KEY_PROGRAMS = '_custom_programs';
const CONFIG_KEY_MENUS = '_custom_menus';
const CONFIG_KEY_CRITERIA = '_custom_criteria';

async function readConfigJson(key: string): Promise<string> {
  const res = await db.query<{ value: string }>(`SELECT value FROM app_settings WHERE key = ?`, [key]);
  return res.results[0]?.value ?? '';
}

async function writeConfigJson(key: string, value: unknown): Promise<void> {
  await db.execute(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
    [key, JSON.stringify(value)]
  );
}

async function getRawCustomPrograms(): Promise<ProgramDef[]> {
  return safeParseJsonArray<ProgramDef>(await readConfigJson(CONFIG_KEY_PROGRAMS));
}

async function getEffectivePrograms(): Promise<ProgramDef[]> {
  const raw = await getRawCustomPrograms();
  return mergePrograms(raw);
}

async function getCustomMenus(): Promise<CustomMenuItem[]> {
  const list = safeParseJsonArray<CustomMenuItem>(await readConfigJson(CONFIG_KEY_MENUS));
  return list.slice().sort((a, b) => (a.sort_order ?? 50) - (b.sort_order ?? 50));
}

async function getCustomCriteria(): Promise<CustomCriteriaGroup[]> {
  return safeParseJsonArray<CustomCriteriaGroup>(await readConfigJson(CONFIG_KEY_CRITERIA));
}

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
  app.use(express.json({ limit: '4mb' }));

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
      const effectivePrograms = await getEffectivePrograms();
      const activeCodes = effectivePrograms.map((p) => p.code);
      const programFilter = String(req.query.program || 'semua');
      const validProgram =
        programFilter !== 'semua' && activeCodes.includes(programFilter)
          ? programFilter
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

      const targetMap: Record<ProgramCode, number> = {};
      for (const prog of effectivePrograms) {
        targetMap[prog.code] = prog.defaultTarget;
      }
      for (const t of targetsRes.results) {
        if (activeCodes.includes(t.program_code)) {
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
      for (const prog of effectivePrograms) {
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
        for (const code of activeCodes) {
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
        const byProgram: Record<ProgramCode, number> = {};
        for (const code of activeCodes) byProgram[code] = 0;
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
          const byProgram: Record<ProgramCode, number> = {};
          for (const code of activeCodes) byProgram[code] = 0;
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
        if (activeCodes.includes(row.program_code)) {
          vb.byProgram[row.program_code] = (vb.byProgram[row.program_code] || 0) + 1;
        }
      }

      const programSummary = effectivePrograms.map((prog) => {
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
      if (program && program !== 'semua' && /^[a-z0-9_]{2,40}$/.test(program)) {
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
      const normalized = rowsRes.results.map((r) => {
        if (r.dusun || r.rt_rw) return r;
        const split = splitLegacyDusunRtRw(r.dusun_rt_rw);
        return { ...r, dusun: split.dusun, rt_rw: split.rt_rw };
      });
      const items = shouldRedact
        ? normalized.map(redactVisitForPublic)
        : normalized;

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
      const effectivePrograms = await getEffectivePrograms();
      if (!effectivePrograms.some((p) => p.code === v.program_code)) {
        res.status(400).json({ error: 'Jenis program tidak ditemukan.' });
        return;
      }
      const isKader = req.authUser?.role === 'kader';
      const extraPayload: Record<string, string> = { ...(v.extra ?? {}) };
      if (isKader && req.authUser) {
        extraPayload.sumber_entri = 'kader';
        extraPayload.kader_user = req.authUser.email;
      }
      const legacySplit = !v.dusun && !v.rt_rw && v.dusun_rt_rw ? splitLegacyDusunRtRw(v.dusun_rt_rw) : null;
      const dusunVal = (v.dusun || legacySplit?.dusun || '').trim();
      const rtRwVal = (v.rt_rw || legacySplit?.rt_rw || '').trim();
      const combined = combineDusunRtRw(dusunVal, rtRwVal) || v.dusun_rt_rw;

      const result = await db.execute(
        `INSERT INTO visits (
          visit_date, program_code, village, dusun, rt_rw, dusun_rt_rw, patient_name, nik, gender, age, phone,
          officer_name, category, findings, action_taken, status, verified, extra_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
        [
          v.visit_date,
          v.program_code,
          v.village,
          dusunVal,
          rtRwVal,
          combined,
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
      const legacySplit = !v.dusun && !v.rt_rw && v.dusun_rt_rw ? splitLegacyDusunRtRw(v.dusun_rt_rw) : null;
      const dusunVal = (v.dusun || legacySplit?.dusun || '').trim();
      const rtRwVal = (v.rt_rw || legacySplit?.rt_rw || '').trim();
      const combined = combineDusunRtRw(dusunVal, rtRwVal) || v.dusun_rt_rw;

      const result = await db.execute(
        `UPDATE visits SET
          visit_date = ?, program_code = ?, village = ?, dusun = ?, rt_rw = ?, dusun_rt_rw = ?, patient_name = ?,
          nik = ?, gender = ?, age = ?, phone = ?, officer_name = ?, category = ?,
          findings = ?, action_taken = ?, status = ?, extra_json = ?, updated_at = datetime('now')
         WHERE id = ?`,
        [
          v.visit_date,
          v.program_code,
          v.village,
          dusunVal,
          rtRwVal,
          combined,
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

      await db.execute(`DELETE FROM visit_attachments WHERE visit_id = ?`, [id]);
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

  const isOwnedByKader = (extraJson: string | null | undefined, email: string): boolean => {
    try {
      const parsed = JSON.parse(String(extraJson || '{}')) as Record<string, unknown>;
      return typeof parsed.kader_user === 'string' && parsed.kader_user.toLowerCase() === email.toLowerCase();
    } catch {
      return false;
    }
  };

  // Lampiran Foto & Dokumen per kunjungan
  app.get('/api/visits/:id/attachments', requireAuth, async (req, res) => {
    try {
      const visitId = Number(req.params.id);
      if (!Number.isInteger(visitId) || visitId <= 0) {
        res.status(400).json({ error: 'ID kunjungan tidak valid.' });
        return;
      }
      const visitRes = await db.query<{ id: number; extra_json: string }>(
        `SELECT id, extra_json FROM visits WHERE id = ?`,
        [visitId]
      );
      const visit = visitRes.results[0];
      if (!visit) {
        res.status(404).json({ error: 'Data kunjungan tidak ditemukan.' });
        return;
      }
      if (req.authUser?.role === 'kader' && !isOwnedByKader(visit.extra_json, req.authUser.email)) {
        res.status(403).json({ error: 'Anda tidak memiliki akses ke lampiran kunjungan ini.' });
        return;
      }
      const rows = await db.query(
        `SELECT id, visit_id, kind, original_name, mime_type, size_bytes, uploaded_by, uploaded_role, created_at
         FROM visit_attachments WHERE visit_id = ? ORDER BY kind ASC, id ASC`,
        [visitId]
      );
      res.json({ items: rows.results });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal memuat lampiran kunjungan.' });
    }
  });

  app.post('/api/visits/:id/attachments', requireAuth, async (req, res) => {
    try {
      const visitId = Number(req.params.id);
      if (!Number.isInteger(visitId) || visitId <= 0) {
        res.status(400).json({ error: 'ID kunjungan tidak valid.' });
        return;
      }
      const visitRes = await db.query<{ id: number; extra_json: string; patient_name: string }>(
        `SELECT id, extra_json, patient_name FROM visits WHERE id = ?`,
        [visitId]
      );
      const visit = visitRes.results[0];
      if (!visit) {
        res.status(404).json({ error: 'Data kunjungan tidak ditemukan.' });
        return;
      }
      if (req.authUser?.role === 'kader' && !isOwnedByKader(visit.extra_json, req.authUser.email)) {
        res.status(403).json({ error: 'Anda hanya dapat mengunggah lampiran pada entri sendiri.' });
        return;
      }

      const validated = validateAttachmentUpload(req.body ?? {});
      if (!validated.ok) {
        res.status(400).json({ error: validated.error });
        return;
      }

      const countRes = await db.query<{ cnt: number }>(
        `SELECT COUNT(*) as cnt FROM visit_attachments WHERE visit_id = ? AND kind = ?`,
        [visitId, validated.data.kind]
      );
      if (Number(countRes.results[0]?.cnt ?? 0) >= MAX_ATTACHMENTS_PER_KIND) {
        res.status(400).json({
          error: `Maksimal ${MAX_ATTACHMENTS_PER_KIND} ${validated.data.kind} per entri kunjungan.`,
        });
        return;
      }

      const insertRes = await db.execute(
        `INSERT INTO visit_attachments (
          visit_id, kind, original_name, mime_type, size_bytes, data_base64, uploaded_by, uploaded_role
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          visitId,
          validated.data.kind,
          validated.data.original_name,
          validated.data.mime_type,
          validated.data.size_bytes,
          validated.data.data_base64,
          req.authUser!.email,
          req.authUser!.role,
        ]
      );
      const newId = Number(insertRes.meta?.last_row_id ?? 0);
      await logAudit(
        req.authUser!,
        'UPLOAD_ATTACHMENT',
        'visit_attachments',
        newId,
        `Upload ${validated.data.kind} "${validated.data.original_name}" pada kunjungan #${visitId}`
      );
      const created = await db.query(
        `SELECT id, visit_id, kind, original_name, mime_type, size_bytes, uploaded_by, uploaded_role, created_at
         FROM visit_attachments WHERE id = ?`,
        [newId]
      );
      res.status(201).json({ item: created.results[0] ?? null });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal mengunggah lampiran.' });
    }
  });

  // Daftar seluruh lampiran Foto & Dokumen (khusus Admin)
  app.get('/api/attachments', requireAdmin, async (req, res) => {
    try {
      const kind = String(req.query.kind || 'semua');
      const program = String(req.query.program || 'semua');
      const village = String(req.query.village || 'semua');
      const search = String(req.query.search || '').trim();

      const clauses: string[] = [];
      const params: unknown[] = [];

      if (kind === 'foto' || kind === 'dokumen') {
        clauses.push('a.kind = ?');
        params.push(kind);
      }
      if (program && program !== 'semua' && /^[a-z0-9_]{2,40}$/.test(program)) {
        clauses.push('v.program_code = ?');
        params.push(program);
      }
      if (village && village !== 'semua') {
        clauses.push('v.village = ?');
        params.push(village);
      }
      if (search) {
        const like = `%${search}%`;
        clauses.push('(a.original_name LIKE ? OR v.patient_name LIKE ? OR v.officer_name LIKE ? OR v.village LIKE ?)');
        params.push(like, like, like, like);
      }

      const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
      const rows = await db.query(
        `SELECT
          a.id, a.visit_id, a.kind, a.original_name, a.mime_type, a.size_bytes,
          a.uploaded_by, a.uploaded_role, a.created_at,
          v.visit_date, v.program_code, v.village, v.dusun, v.rt_rw, v.patient_name, v.category, v.officer_name
         FROM visit_attachments a
         LEFT JOIN visits v ON v.id = a.visit_id
         ${where}
         ORDER BY a.id DESC
         LIMIT 500`,
        params
      );
      res.json({ items: rows.results });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal memuat daftar foto dan dokumen.' });
    }
  });

  // Unduh / Pratinjau file lampiran (khusus Admin)
  app.get('/api/attachments/:id/file', requireAdmin, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'ID lampiran tidak valid.' });
        return;
      }
      const rowRes = await db.query<{
        id: number;
        original_name: string;
        mime_type: string;
        data_base64: string;
      }>(`SELECT id, original_name, mime_type, data_base64 FROM visit_attachments WHERE id = ?`, [id]);
      const row = rowRes.results[0];
      if (!row) {
        res.status(404).json({ error: 'Lampiran tidak ditemukan.' });
        return;
      }

      const bytes = decodeBase64ToBytes(row.data_base64);
      if (!bytes) {
        res.status(500).json({ error: 'Isi file tidak dapat dibaca.' });
        return;
      }

      const forceDownload = req.query.download === '1';
      const dispositionType = !forceDownload && isInlineSafeMime(row.mime_type) ? 'inline' : 'attachment';
      const asciiName = row.original_name.replace(/[^\x20-\x7E]/g, '_').replace(/"/g, '_');
      const utf8Name = encodeURIComponent(row.original_name);

      res.setHeader('Content-Type', row.mime_type);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader(
        'Content-Disposition',
        `${dispositionType}; filename="${asciiName}"; filename*=UTF-8''${utf8Name}`
      );
      res.send(Buffer.from(bytes));
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal mengambil file lampiran.' });
    }
  });

  // Hapus lampiran (khusus Admin)
  app.delete('/api/attachments/:id', requireAdmin, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'ID lampiran tidak valid.' });
        return;
      }
      const existing = await db.query<{ original_name: string; kind: string; visit_id: number }>(
        `SELECT original_name, kind, visit_id FROM visit_attachments WHERE id = ?`,
        [id]
      );
      if (!existing.results[0]) {
        res.status(404).json({ error: 'Lampiran tidak ditemukan.' });
        return;
      }
      await db.execute(`DELETE FROM visit_attachments WHERE id = ?`, [id]);
      await logAudit(
        req.authUser!,
        'DELETE_ATTACHMENT',
        'visit_attachments',
        id,
        `Hapus ${existing.results[0].kind} "${existing.results[0].original_name}" (kunjungan #${existing.results[0].visit_id})`
      );
      res.json({ ok: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal menghapus lampiran.' });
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

      const effectivePrograms = await getEffectivePrograms();
      res.json({
        yearMonth: ym,
        targets: effectivePrograms.map((p) => ({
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

  // Konfigurasi dinamis aplikasi: Program, Menu Lain, Kriteria Pilihan
  app.get('/api/config', requireAuth, async (_req, res) => {
    try {
      const [programs, customMenus, customCriteria] = await Promise.all([
        getEffectivePrograms(),
        getCustomMenus(),
        getCustomCriteria(),
      ]);
      res.json({ programs, customMenus, customCriteria });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal memuat konfigurasi aplikasi.' });
    }
  });

  app.post('/api/programs', requireAdmin, async (req, res) => {
    try {
      const parsed = programSaveSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data program tidak valid.' });
        return;
      }
      const p = parsed.data;
      const code = slugifyKey(p.code || p.shortName || p.name);
      if (code.length < 2) {
        res.status(400).json({ error: 'Kode program minimal 2 huruf/angka.' });
        return;
      }
      const list = await getRawCustomPrograms();
      if (PROGRAM_CODES.includes(code) || list.some((x) => x.code === code)) {
        res.status(409).json({ error: `Kode program "${code}" sudah digunakan.` });
        return;
      }
      const newItem: ProgramDef = {
        code,
        name: p.name.trim(),
        shortName: p.shortName.trim(),
        cluster: p.cluster.trim() || 'Program Tambahan',
        description: p.description.trim(),
        chartColor: p.chartColor,
        defaultTarget: p.defaultTarget,
        categories: p.categories.map((c) => c.trim()).filter(Boolean),
        extraFields: p.extraFields,
        isCustom: true,
        active: p.active !== false,
      };
      list.push(newItem);
      await writeConfigJson(CONFIG_KEY_PROGRAMS, list);
      await logAudit(req.authUser!, 'CREATE_PROGRAM', 'program', code, `Tambah program baru: ${newItem.name}`);
      res.status(201).json({ item: newItem, programs: mergePrograms(list) });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal menambahkan program.' });
    }
  });

  app.put('/api/programs/:code', requireAdmin, async (req, res) => {
    try {
      const code = slugifyKey(String(req.params.code || ''));
      const parsed = programSaveSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data program tidak valid.' });
        return;
      }
      const p = parsed.data;
      const list = await getRawCustomPrograms();
      const idx = list.findIndex((x) => x.code === code);
      const isBuiltin = PROGRAM_CODES.includes(code);
      if (!isBuiltin && idx === -1) {
        res.status(404).json({ error: 'Program tidak ditemukan.' });
        return;
      }
      const updated: ProgramDef = {
        code,
        name: p.name.trim(),
        shortName: p.shortName.trim(),
        cluster: p.cluster.trim() || (isBuiltin ? PROGRAMS.find((b) => b.code === code)?.cluster || '' : 'Program Tambahan'),
        description: p.description.trim(),
        chartColor: p.chartColor,
        defaultTarget: p.defaultTarget,
        categories: p.categories.map((c) => c.trim()).filter(Boolean),
        extraFields: p.extraFields,
        isCustom: !isBuiltin,
        active: p.active !== false,
      };
      if (idx >= 0) list[idx] = updated;
      else list.push(updated);
      await writeConfigJson(CONFIG_KEY_PROGRAMS, list);
      await logAudit(req.authUser!, 'UPDATE_PROGRAM', 'program', code, `Ubah program: ${updated.name}`);
      res.json({ item: updated, programs: mergePrograms(list) });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal memperbarui program.' });
    }
  });

  app.delete('/api/programs/:code', requireAdmin, async (req, res) => {
    try {
      const code = slugifyKey(String(req.params.code || ''));
      const list = await getRawCustomPrograms();
      if (PROGRAM_CODES.includes(code)) {
        const filtered = list.filter((x) => x.code !== code);
        await writeConfigJson(CONFIG_KEY_PROGRAMS, filtered);
        await logAudit(req.authUser!, 'RESET_PROGRAM', 'program', code, `Kembalikan program bawaan ${code} ke default`);
        res.json({ ok: true, programs: mergePrograms(filtered) });
        return;
      }
      const filtered = list.filter((x) => x.code !== code);
      if (filtered.length === list.length) {
        res.status(404).json({ error: 'Program tambahan tidak ditemukan.' });
        return;
      }
      await writeConfigJson(CONFIG_KEY_PROGRAMS, filtered);
      await logAudit(req.authUser!, 'DELETE_PROGRAM', 'program', code, `Hapus program tambahan: ${code}`);
      res.json({ ok: true, programs: mergePrograms(filtered) });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal menghapus program.' });
    }
  });

  app.post('/api/menus', requireAdmin, async (req, res) => {
    try {
      const parsed = menuSaveSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data menu tidak valid.' });
        return;
      }
      const m = parsed.data;
      if (m.menu_type === 'tautan' && !isSafeExternalUrl(m.target)) {
        res.status(400).json({ error: 'Tautan menu harus dimulai dengan https:// atau http://' });
        return;
      }
      const list = await getCustomMenus();
      const baseId = slugifyKey(m.id || m.label) || `menu_${Date.now()}`;
      const id = list.some((x) => x.id === baseId) ? `${baseId}_${Date.now().toString().slice(-4)}` : baseId;
      const item: CustomMenuItem = {
        id,
        label: m.label.trim(),
        icon: m.icon,
        menu_type: m.menu_type,
        target: m.target.trim(),
        content: m.content.trim(),
        allowed_roles: m.allowed_roles.trim() || 'admin,petugas',
        sort_order: m.sort_order,
        active: m.active !== false,
      };
      list.push(item);
      await writeConfigJson(CONFIG_KEY_MENUS, list);
      await logAudit(req.authUser!, 'CREATE_MENU', 'menu', id, `Tambah menu baru: ${item.label}`);
      res.status(201).json({ item, customMenus: list.sort((a, b) => a.sort_order - b.sort_order) });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal menambahkan menu.' });
    }
  });

  app.put('/api/menus/:id', requireAdmin, async (req, res) => {
    try {
      const id = String(req.params.id || '').trim();
      const parsed = menuSaveSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data menu tidak valid.' });
        return;
      }
      const m = parsed.data;
      if (m.menu_type === 'tautan' && !isSafeExternalUrl(m.target)) {
        res.status(400).json({ error: 'Tautan menu harus dimulai dengan https:// atau http://' });
        return;
      }
      const list = await getCustomMenus();
      const idx = list.findIndex((x) => x.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'Menu tidak ditemukan.' });
        return;
      }
      const updated: CustomMenuItem = {
        id,
        label: m.label.trim(),
        icon: m.icon,
        menu_type: m.menu_type,
        target: m.target.trim(),
        content: m.content.trim(),
        allowed_roles: m.allowed_roles.trim() || 'admin,petugas',
        sort_order: m.sort_order,
        active: m.active !== false,
      };
      list[idx] = updated;
      await writeConfigJson(CONFIG_KEY_MENUS, list);
      await logAudit(req.authUser!, 'UPDATE_MENU', 'menu', id, `Ubah menu: ${updated.label}`);
      res.json({ item: updated, customMenus: list.sort((a, b) => a.sort_order - b.sort_order) });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal memperbarui menu.' });
    }
  });

  app.delete('/api/menus/:id', requireAdmin, async (req, res) => {
    try {
      const id = String(req.params.id || '').trim();
      const list = await getCustomMenus();
      const filtered = list.filter((x) => x.id !== id);
      if (filtered.length === list.length) {
        res.status(404).json({ error: 'Menu tidak ditemukan.' });
        return;
      }
      await writeConfigJson(CONFIG_KEY_MENUS, filtered);
      await logAudit(req.authUser!, 'DELETE_MENU', 'menu', id, `Hapus menu: ${id}`);
      res.json({ ok: true, customMenus: filtered });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal menghapus menu.' });
    }
  });

  app.post('/api/criteria', requireAdmin, async (req, res) => {
    try {
      const parsed = criteriaSaveSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data kriteria tidak valid.' });
        return;
      }
      const c = parsed.data;
      const key = slugifyKey(c.key || c.label);
      if (key.length < 2) {
        res.status(400).json({ error: 'Nama kriteria minimal 2 karakter.' });
        return;
      }
      const list = await getCustomCriteria();
      if (list.some((x) => x.key === key)) {
        res.status(409).json({ error: `Kriteria "${key}" sudah ada.` });
        return;
      }
      const item: CustomCriteriaGroup = {
        key,
        label: c.label.trim(),
        scope: c.scope.trim() || 'semua',
        options: Array.from(new Set(c.options.map((o) => o.trim()).filter(Boolean))),
        required: c.required === true,
        active: c.active !== false,
      };
      list.push(item);
      await writeConfigJson(CONFIG_KEY_CRITERIA, list);
      await logAudit(req.authUser!, 'CREATE_CRITERIA', 'criteria', key, `Tambah kriteria pilihan: ${item.label}`);
      res.status(201).json({ item, customCriteria: list });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal menambahkan kriteria pilihan.' });
    }
  });

  app.put('/api/criteria/:key', requireAdmin, async (req, res) => {
    try {
      const key = slugifyKey(String(req.params.key || ''));
      const parsed = criteriaSaveSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data kriteria tidak valid.' });
        return;
      }
      const c = parsed.data;
      const list = await getCustomCriteria();
      const idx = list.findIndex((x) => x.key === key);
      if (idx === -1) {
        res.status(404).json({ error: 'Kriteria tidak ditemukan.' });
        return;
      }
      const updated: CustomCriteriaGroup = {
        key,
        label: c.label.trim(),
        scope: c.scope.trim() || 'semua',
        options: Array.from(new Set(c.options.map((o) => o.trim()).filter(Boolean))),
        required: c.required === true,
        active: c.active !== false,
      };
      list[idx] = updated;
      await writeConfigJson(CONFIG_KEY_CRITERIA, list);
      await logAudit(req.authUser!, 'UPDATE_CRITERIA', 'criteria', key, `Ubah kriteria pilihan: ${updated.label}`);
      res.json({ item: updated, customCriteria: list });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal memperbarui kriteria pilihan.' });
    }
  });

  app.delete('/api/criteria/:key', requireAdmin, async (req, res) => {
    try {
      const key = slugifyKey(String(req.params.key || ''));
      const list = await getCustomCriteria();
      const filtered = list.filter((x) => x.key !== key);
      if (filtered.length === list.length) {
        res.status(404).json({ error: 'Kriteria tidak ditemukan.' });
        return;
      }
      await writeConfigJson(CONFIG_KEY_CRITERIA, filtered);
      await logAudit(req.authUser!, 'DELETE_CRITERIA', 'criteria', key, `Hapus kriteria pilihan: ${key}`);
      res.json({ ok: true, customCriteria: filtered });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Gagal menghapus kriteria pilihan.' });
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
        db.query<Record<string, unknown>>('SELECT id, visit_date, program_code, village, dusun, rt_rw, dusun_rt_rw, patient_name, nik, gender, age, phone, officer_name, category, findings, action_taken, status, verified, verified_by, verified_at, extra_json, created_at, updated_at FROM visits ORDER BY id ASC'),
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
          `INSERT OR IGNORE INTO visits (id, visit_date, program_code, village, dusun, rt_rw, dusun_rt_rw, patient_name, nik, gender, age, phone, officer_name, category, findings, action_taken, status, verified, verified_by, verified_at, extra_json, created_at, updated_at) VALUES (${sqlVal(v.id)}, ${sqlVal(v.visit_date)}, ${sqlVal(v.program_code)}, ${sqlVal(v.village)}, ${sqlVal(v.dusun ?? '')}, ${sqlVal(v.rt_rw ?? '')}, ${sqlVal(v.dusun_rt_rw)}, ${sqlVal(v.patient_name)}, ${sqlVal(v.nik)}, ${sqlVal(v.gender)}, ${sqlVal(v.age)}, ${sqlVal(v.phone)}, ${sqlVal(v.officer_name)}, ${sqlVal(v.category)}, ${sqlVal(v.findings)}, ${sqlVal(v.action_taken)}, ${sqlVal(v.status)}, ${sqlVal(v.verified)}, ${sqlVal(v.verified_by)}, ${sqlVal(v.verified_at)}, ${sqlVal(v.extra_json)}, ${sqlVal(v.created_at)}, ${sqlVal(v.updated_at)});`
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
