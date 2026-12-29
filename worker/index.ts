/**
 * Cloudflare Worker + D1 SQL + Static Assets (SPA)
 * Aplikasi: Kunjungan Rumah Puskesmas Kebonagung Pacitan
 *
 * File ini melayani seluruh endpoint /api/* langsung menggunakan binding D1 (env.DB)
 * dan menyajikan frontend hasil build Vite dari env.ASSETS (folder ./dist).
 */

import crypto from 'node:crypto';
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
} from '../src/shared/constants.ts';
import {
  decodeBase64ToBytes,
  isInlineSafeMime,
  validateAttachmentUpload,
} from '../src/shared/attachmentValidation.ts';

const CONFIG_KEY_PROGRAMS = '_custom_programs';
const CONFIG_KEY_MENUS = '_custom_menus';
const CONFIG_KEY_CRITERIA = '_custom_criteria';

async function readWorkerConfigJson(db: D1Database, key: string): Promise<string> {
  const row = await db.prepare(`SELECT value FROM app_settings WHERE key = ?`).bind(key).first<{ value: string }>();
  return row?.value ?? '';
}

async function writeWorkerConfigJson(db: D1Database, key: string, value: unknown): Promise<void> {
  await db.prepare(
    `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  ).bind(key, JSON.stringify(value)).run();
}

async function getWorkerRawPrograms(db: D1Database): Promise<ProgramDef[]> {
  return safeParseJsonArray<ProgramDef>(await readWorkerConfigJson(db, CONFIG_KEY_PROGRAMS));
}

async function getWorkerEffectivePrograms(db: D1Database): Promise<ProgramDef[]> {
  return mergePrograms(await getWorkerRawPrograms(db));
}

async function getWorkerCustomMenus(db: D1Database): Promise<CustomMenuItem[]> {
  const list = safeParseJsonArray<CustomMenuItem>(await readWorkerConfigJson(db, CONFIG_KEY_MENUS));
  return list.slice().sort((a, b) => (a.sort_order ?? 50) - (b.sort_order ?? 50));
}

async function getWorkerCustomCriteria(db: D1Database): Promise<CustomCriteriaGroup[]> {
  return safeParseJsonArray<CustomCriteriaGroup>(await readWorkerConfigJson(db, CONFIG_KEY_CRITERIA));
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{ success: boolean; meta: { changes: number; last_row_id: number } }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch?<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<Array<{ results: T[] }>>;
}

interface Fetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

interface WorkerEnv {
  DB: D1Database;
  ASSETS: Fetcher;
  APP_NAME?: string;
  ADMIN_EMAIL?: string;
  ADMIN_PASSWORD?: string;
  PJPROGRAM_USER?: string;
  PJPROGRAM_PASSWORD?: string;
  KADER_USER?: string;
  KADER_PASSWORD?: string;
  SESSION_SECRET?: string;
}

type UserRole = 'admin' | 'petugas' | 'kader';

interface SessionPayload {
  userId: number;
  email: string;
  name: string;
  role: UserRole;
  exp: number;
}

const DEFAULT_ADMIN_SEED = {
  hash: 'pbkdf2$50000$7e37e31e6abb8d5cc00ac4c9fde07ab4c1f909f8348eed303307fc468f791e6c',
  salt: '8e34ccb59f017ea7fb56efa804148ac2',
};

const DEFAULT_PJ_SEED = {
  hash: 'pbkdf2$50000$88214a4cc6820186f330b52a1552a31536d133c8152261ca49c1a2be1dc40839',
  salt: '2150b97f7e59cd209ddc2fbdbbfa9e4f',
};

const DEFAULT_KADER_SEED = {
  hash: 'pbkdf2$50000$61bbb108cf88a07c628a81650b6d50f1c6222a57bbd19f309b0cf4cfea2632ab',
  salt: '89a48b443f5493565acc231441b8f996',
};

const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'petugas', 'kader')) DEFAULT 'petugas',
    nip TEXT DEFAULT '',
    jabatan TEXT DEFAULT '',
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS staff_directory (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    nip TEXT DEFAULT '',
    role_title TEXT NOT NULL,
    program_focus TEXT NOT NULL DEFAULT 'semua',
    village_area TEXT NOT NULL DEFAULT 'Semua Desa',
    phone TEXT DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS program_targets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    program_code TEXT NOT NULL,
    year_month TEXT NOT NULL,
    target_count INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(program_code, year_month)
  )`,
  `CREATE TABLE IF NOT EXISTS visits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    visit_date TEXT NOT NULL,
    program_code TEXT NOT NULL,
    village TEXT NOT NULL,
    dusun TEXT DEFAULT '',
    rt_rw TEXT DEFAULT '',
    dusun_rt_rw TEXT DEFAULT '',
    patient_name TEXT NOT NULL,
    nik TEXT DEFAULT '',
    gender TEXT NOT NULL CHECK (gender IN ('L', 'P')) DEFAULT 'P',
    age INTEGER,
    phone TEXT DEFAULT '',
    officer_name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT '',
    findings TEXT NOT NULL DEFAULT '',
    action_taken TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL CHECK (status IN ('selesai', 'tindak_lanjut', 'rujukan')) DEFAULT 'selesai',
    verified INTEGER NOT NULL DEFAULT 0,
    verified_by TEXT DEFAULT '',
    verified_at TEXT,
    extra_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_email TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT DEFAULT '',
    summary TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS visit_attachments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    visit_id INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('foto', 'dokumen')) DEFAULT 'foto',
    original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    data_base64 TEXT NOT NULL,
    uploaded_by TEXT DEFAULT '',
    uploaded_role TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_visits_date ON visits(visit_date)`,
  `CREATE INDEX IF NOT EXISTS idx_visits_program ON visits(program_code)`,
  `CREATE INDEX IF NOT EXISTS idx_visits_village ON visits(village)`,
  `CREATE INDEX IF NOT EXISTS idx_visits_status ON visits(status)`,
  `CREATE INDEX IF NOT EXISTS idx_visits_prog_date ON visits(program_code, visit_date)`,
  `CREATE INDEX IF NOT EXISTS idx_targets_month ON program_targets(year_month)`,
  `CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_attachments_visit ON visit_attachments(visit_id)`,
];

let schemaInitPromise: Promise<void> | null = null;
let cachedDbSessionSecret: string | null = null;

async function ensureSchemaAndSeed(env: WorkerEnv): Promise<void> {
  if (!schemaInitPromise) {
    schemaInitPromise = (async () => {
      const db = env.DB;
      if (typeof db.batch === 'function') {
        await db.batch(SCHEMA_STATEMENTS.map((sql) => db.prepare(sql)));
      } else {
        for (const sql of SCHEMA_STATEMENTS) {
          await db.prepare(sql).run();
        }
      }

      // Seed akun default & pengaturan instansi dalam satu batch agar hemat waktu & CPU Worker
      const adminEmail = (env.ADMIN_EMAIL?.trim() || 'kebonagung.tu@gmail.com').toLowerCase();
      const adminHash = env.ADMIN_PASSWORD?.trim()
        ? await hashPassword(env.ADMIN_PASSWORD.trim())
        : DEFAULT_ADMIN_SEED;
      const pjUser = (env.PJPROGRAM_USER?.trim() || 'pjprogram').toLowerCase();
      const pjHash = env.PJPROGRAM_PASSWORD?.trim()
        ? await hashPassword(env.PJPROGRAM_PASSWORD.trim())
        : DEFAULT_PJ_SEED;
      const kaderUser = (env.KADER_USER?.trim() || 'kaderpkm').toLowerCase();
      const kaderHash = env.KADER_PASSWORD?.trim()
        ? await hashPassword(env.KADER_PASSWORD.trim())
        : DEFAULT_KADER_SEED;

      const coreSeeds: D1PreparedStatement[] = [
        db
          .prepare(
            `INSERT OR IGNORE INTO users (email, name, role, jabatan, password_hash, password_salt)
             VALUES (?, 'Admin Puskesmas Kebonagung', 'admin', 'Admin Tata Usaha Puskesmas', ?, ?)`
          )
          .bind(adminEmail, adminHash.hash, adminHash.salt),
        db
          .prepare(
            `INSERT OR IGNORE INTO users (email, name, role, jabatan, password_hash, password_salt)
             VALUES (?, 'Pemegang Program', 'petugas', 'Pemegang Program', ?, ?)`
          )
          .bind(pjUser, pjHash.hash, pjHash.salt),
        db.prepare(`INSERT OR IGNORE INTO app_settings (key, value) VALUES ('puskesmas_name', 'UPT Puskesmas Kebonagung')`),
        db.prepare(`INSERT OR IGNORE INTO app_settings (key, value) VALUES ('kepala_puskesmas', 'dr. H. Slamet Widodo')`),
        db.prepare(`INSERT OR IGNORE INTO app_settings (key, value) VALUES ('nip_kepala', '19760512 200501 1 009')`),
        db.prepare(
          `INSERT OR IGNORE INTO app_settings (key, value) VALUES ('alamat', 'Jl. Raya Pacitan–Lorok Km. 12, Kebonagung, Pacitan, Jawa Timur 63561')`
        ),
      ];
      if (typeof db.batch === 'function') {
        await db.batch(coreSeeds);
      } else {
        for (const s of coreSeeds) await s.run();
      }

      // Seed akun kaderpkm (periksa skema tabel users terlebih dahulu karena SQLite INSERT OR IGNORE diam-diam melewati CHECK constraint!)
      const tableMeta = await db
        .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'`)
        .first<{ sql: string }>();
      const usersSql = String(tableMeta?.sql ?? '');
      if (usersSql && !usersSql.toLowerCase().includes("'kader'")) {
        const migrateStmts = [
          db.prepare(`DROP TABLE IF EXISTS users_new`),
          db.prepare(`CREATE TABLE users_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            email TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            role TEXT NOT NULL CHECK (role IN ('admin', 'petugas', 'kader')) DEFAULT 'petugas',
            nip TEXT DEFAULT '',
            jabatan TEXT DEFAULT '',
            password_hash TEXT NOT NULL,
            password_salt TEXT NOT NULL,
            active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          )`),
          db.prepare(
            `INSERT INTO users_new (id, email, name, role, nip, jabatan, password_hash, password_salt, active, created_at)
             SELECT id, email, name, role, nip, jabatan, password_hash, password_salt, active, created_at FROM users`
          ),
          db.prepare(`DROP TABLE users`),
          db.prepare(`ALTER TABLE users_new RENAME TO users`),
        ];
        if (typeof db.batch === 'function') {
          await db.batch(migrateStmts);
        } else {
          for (const ms of migrateStmts) await ms.run();
        }
      }
      await db
        .prepare(
          `INSERT OR IGNORE INTO users (email, name, role, jabatan, password_hash, password_salt)
           VALUES (?, 'Kader Puskesmas Kebonagung', 'kader', 'Kader Kunjungan Rumah', ?, ?)`
        )
        .bind(kaderUser, kaderHash.hash, kaderHash.salt)
        .run();

      // Migrasi otomatis kolom dusun & rt_rw pada tabel visits lama di Cloudflare D1
      try {
        const colInfo = await db.prepare(`PRAGMA table_info(visits)`).all<{ name: string }>();
        const colNames = new Set((colInfo.results || []).map((c) => String(c.name)));
        if (colNames.size > 0) {
          if (!colNames.has('dusun')) {
            await db.prepare(`ALTER TABLE visits ADD COLUMN dusun TEXT DEFAULT ''`).run();
          }
          if (!colNames.has('rt_rw')) {
            await db.prepare(`ALTER TABLE visits ADD COLUMN rt_rw TEXT DEFAULT ''`).run();
          }
        }
      } catch (migErr) {
        console.error('Visits migration warning:', migErr instanceof Error ? migErr.message : String(migErr));
      }

      // Seed direktori petugas & target default secara aman (tidak menghalangi login jika terjadi error)
      try {
        const staffCount = await db.prepare(`SELECT COUNT(*) as cnt FROM staff_directory`).first<{ cnt: number }>();
        if (Number(staffCount?.cnt ?? 0) === 0) {
          const initialStaff = [
            ['Bd. Siti Rahmawati, S.Tr.Keb', '19860412 201001 2 014', 'Bidan Koordinator', 'kia', 'Kebonagung, Banjarjo, Gawang', '0812-3450-1001'],
            ['Ns. Hendra Wijaya, S.Kep', '19890821 201503 1 008', 'Perawat Perkesmas & ILP', 'ilp', 'Ketepung, Klesem, Mantren', '0812-3450-1002'],
            ['dr. Anisa Kusumawati', '19910305 201902 2 003', 'Dokter Penanggung Jawab PTM', 'ptm', 'Semua Desa', '0812-3450-1003'],
            ['Agus Prasetyo, A.Md.Kep', '19841117 200902 1 005', 'Koordinator TB & P2P', 'tb', 'Kalipelus, Karanganyar, Plumbungan', '0812-3450-1004'],
            ['Rina Marlina, A.Md.KL', '19900628 201403 2 011', 'Sanitarian / Kesling', 'kesling', 'Purwoasri, Punjung, Sanggrahan', '0812-3450-1005'],
            ['Dwi Santoso, S.KM', '19870214 201101 1 006', 'Epidemiolog / Surveylens', 'surveylens', 'Sidomulyo, Wonogondo, Worawari', '0812-3450-1006'],
            ['Bd. Endah Purnamasari, A.Md.Keb', '19920910 201704 2 009', 'Pengelola Imunisasi', 'imunisasi', 'Gembuk, Karangnongko, Katipugal', '0812-3450-1007'],
            ['Ns. Bambang Sutrisno, S.Kep', '19850519 201001 1 012', 'Pengelola Lansia & Keswa', 'jiwa', 'Ketrowonojoyo, Kebonagung', '0812-3450-1008'],
          ];
          const staffStmts = initialStaff.map((s) =>
            db
              .prepare(
                `INSERT INTO staff_directory (name, nip, role_title, program_focus, village_area, phone)
                 VALUES (?, ?, ?, ?, ?, ?)`
              )
              .bind(...s)
          );
          if (typeof db.batch === 'function') {
            await db.batch(staffStmts);
          } else {
            for (const st of staffStmts) await st.run();
          }
        }

        const now = new Date();
        const curYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        const targetCount = await db
          .prepare(`SELECT COUNT(*) as cnt FROM program_targets WHERE year_month = ?`)
          .bind(curYm)
          .first<{ cnt: number }>();
        if (Number(targetCount?.cnt ?? 0) === 0) {
          const targetStmts = PROGRAMS.map((prog) =>
            db
              .prepare(`INSERT OR IGNORE INTO program_targets (program_code, year_month, target_count) VALUES (?, ?, ?)`)
              .bind(prog.code, curYm, prog.defaultTarget)
          );
          if (typeof db.batch === 'function') {
            await db.batch(targetStmts);
          } else {
            for (const st of targetStmts) await st.run();
          }
        }
      } catch (seedErr) {
        console.error('Optional seed warning:', seedErr instanceof Error ? seedErr.message : String(seedErr));
      }
    })().catch((err) => {
      schemaInitPromise = null;
      throw err;
    });
  }
  await schemaInitPromise;
}

async function getSessionSecret(env: WorkerEnv): Promise<string> {
  const s = env.SESSION_SECRET?.trim();
  if (s && s.length >= 16) return s;
  if (cachedDbSessionSecret) return cachedDbSessionSecret;

  const existing = await env.DB.prepare(`SELECT value FROM app_settings WHERE key = '_session_secret'`).first<{
    value: string;
  }>();
  if (existing?.value && existing.value.length >= 32) {
    cachedDbSessionSecret = existing.value;
    return existing.value;
  }

  const generated = crypto.randomBytes(32).toString('hex');
  await env.DB.prepare(`INSERT OR IGNORE INTO app_settings (key, value) VALUES ('_session_secret', ?)`)
    .bind(generated)
    .run();
  const saved = await env.DB.prepare(`SELECT value FROM app_settings WHERE key = '_session_secret'`).first<{
    value: string;
  }>();
  cachedDbSessionSecret = saved?.value || generated;
  return cachedDbSessionSecret;
}

async function hashPassword(password: string, existingSalt?: string): Promise<{ hash: string; salt: string }> {
  const salt = existingSalt ?? crypto.randomBytes(16).toString('hex');
  const iters = 50000;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: enc.encode(salt), iterations: iters, hash: 'SHA-256' },
    key,
    256
  );
  const hex = Array.from(new Uint8Array(bits))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return { hash: `pbkdf2$${iters}$${hex}`, salt };
}

function timingSafeBytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function verifyPasswordHash(password: string, expectedHash: string, salt: string): Promise<boolean> {
  if (!password || !expectedHash || !salt) return false;
  if (expectedHash.startsWith('pbkdf2$')) {
    const parts = expectedHash.split('$');
    const iters = Math.min(Math.max(Number(parts[1] || 50000), 1000), 100000);
    const hex = parts[2] || '';
    if (!hex || hex.length % 2 !== 0) return false;
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: enc.encode(salt), iterations: iters, hash: 'SHA-256' },
      key,
      hex.length * 4
    );
    const derived = new Uint8Array(bits);
    const expected = new Uint8Array(hex.length / 2);
    for (let i = 0; i < expected.length; i++) {
      expected[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    }
    return timingSafeBytesEqual(derived, expected);
  }

  // Fallback kompatibilitas hash scrypt lama (hasil ekspor dari server lokal Node.js)
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch (err) {
    console.error('Legacy scrypt verify error:', err instanceof Error ? err.message : String(err));
    return false;
  }
}

function verifyPlainSecret(input: string, envSecret: string | undefined): boolean {
  const target = envSecret?.trim();
  if (!target || !input) return false;
  const a = Buffer.from(input, 'utf8');
  const b = Buffer.from(target, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function createToken(payload: Omit<SessionPayload, 'exp'>, env: WorkerEnv): Promise<string> {
  const full: SessionPayload = { ...payload, exp: Date.now() + 1000 * 60 * 60 * 12 };
  const body = Buffer.from(JSON.stringify(full)).toString('base64url');
  const secret = await getSessionSecret(env);
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

async function verifyToken(authHeader: string | null, env: WorkerEnv): Promise<SessionPayload | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const secret = await getSessionSecret(env);
  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed || parsed.exp < Date.now()) return null;
    if (parsed.role !== 'admin' && parsed.role !== 'petugas' && parsed.role !== 'kader') return null;
    return parsed;
  } catch {
    return null;
  }
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function maskPhone(phone: string | undefined | null): string {
  if (!phone) return '-';
  const clean = phone.replace(/\s+/g, '');
  if (clean.length < 7) return clean;
  return `${clean.slice(0, 4)}••••${clean.slice(-3)}`;
}

async function logAudit(
  db: D1Database,
  actor: SessionPayload,
  action: string,
  entityType: string,
  entityId: string | number,
  summary: string
): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO audit_logs (actor_email, actor_role, action, entity_type, entity_id, summary) VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind(actor.email, actor.role, action, entityType, String(entityId), summary.slice(0, 300))
      .run();
  } catch {
    // Abaikan jika tabel audit_logs belum tersedia
  }
}

async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const val = await request.json();
    return val && typeof val === 'object' ? (val as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function getDaysInMonth(ym: string): number {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

function getPrevMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const { pathname, searchParams } = url;
    const method = request.method.toUpperCase();

    if (!pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    if (pathname === '/api/health' && method === 'GET') {
      return json({
        ok: true,
        app: env.APP_NAME || 'Kunjungan Rumah Puskesmas Kebonagung Pacitan',
        storageMode: env.DB ? 'cloudflare-d1' : 'unconfigured',
        dbBound: Boolean(env.DB),
      });
    }

    if (!env.DB) {
      return json(
        {
          error:
            'Binding D1 (DB) belum dipasang. Buka Cloudflare Dashboard → Workers & Pages → Settings → Bindings → Add → D1 database dengan Variable name: DB.',
        },
        503
      );
    }

    try {
      await ensureSchemaAndSeed(env);
      const authUser = await verifyToken(request.headers.get('Authorization'), env);

      // Auth status
      if (pathname === '/api/auth/status' && method === 'GET') {
        const adminRow = await env.DB.prepare(`SELECT COUNT(*) as cnt FROM users WHERE role = 'admin'`).first<{ cnt: number }>();
        const hasDbAdmin = Number(adminRow?.cnt ?? 0) > 0;
        const envAdminActive = Boolean(env.ADMIN_PASSWORD?.trim());
        return json({
          needsSetup: !envAdminActive && !hasDbAdmin,
          envAdminActive,
          storageMode: 'cloudflare-d1',
          user: authUser ? { email: authUser.email, name: authUser.name, role: authUser.role } : null,
        });
      }

      // First-run setup (jika users kosong & ADMIN_PASSWORD belum diset)
      if (pathname === '/api/auth/setup' && method === 'POST') {
        if (env.ADMIN_PASSWORD?.trim()) {
          return json({ error: 'Password admin sudah dikonfigurasi di Cloudflare Secret.' }, 409);
        }
        const existing = await env.DB.prepare(`SELECT COUNT(*) as cnt FROM users WHERE role = 'admin'`).first<{ cnt: number }>();
        if (Number(existing?.cnt ?? 0) > 0) {
          return json({ error: 'Akun admin pertama sudah diaktifkan.' }, 409);
        }
        const body = await readJsonBody(request);
        const name = String(body.name || '').trim();
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');
        if (name.length < 2 || !email.includes('@') || password.length < 8) {
          return json({ error: 'Nama, email, dan password minimal 8 karakter wajib diisi.' }, 400);
        }
        const { hash, salt } = await hashPassword(password);
        const res = await env.DB.prepare(
          `INSERT INTO users (email, name, role, jabatan, password_hash, password_salt) VALUES (?, ?, 'admin', 'Administrator Puskesmas', ?, ?)`
        )
          .bind(email, name, hash, salt)
          .run();
        const sessionPayload = {
          userId: Number(res.meta?.last_row_id ?? 1),
          email,
          name,
          role: 'admin' as const,
        };
        return json({ token: await createToken(sessionPayload, env), user: { email, name, role: 'admin' } }, 201);
      }

      // Login Admin & Pemegang Program / Karyawan
      if (pathname === '/api/auth/login' && method === 'POST') {
        const body = await readJsonBody(request);
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');
        const expectedRole =
          body.expectedRole === 'admin' || body.expectedRole === 'petugas' || body.expectedRole === 'kader'
            ? (body.expectedRole as UserRole)
            : undefined;
        if (!email || !password) {
          return json({ error: 'Email/username dan password wajib diisi.' }, 400);
        }

        const wrongPortal = (actualRole: UserRole): Response | null => {
          if (!expectedRole || expectedRole === actualRole) return null;
          if (actualRole === 'kader') {
            return json(
              {
                error: 'Akun ini adalah akun Kader. Silakan masuk melalui menu Login Kader.',
              },
              403
            );
          }
          if (actualRole === 'petugas') {
            return json(
              {
                error:
                  'Akun ini adalah akun Karyawan/Pemegang Program. Silakan masuk melalui menu Login Karyawan.',
              },
              403
            );
          }
          return json(
            {
              error:
                'Akun ini adalah akun Administrator. Silakan masuk melalui menu Login Admin.',
            },
            403
          );
        };

        const envAdminEmail = (env.ADMIN_EMAIL?.trim() || 'kebonagung.tu@gmail.com').toLowerCase();
        if (env.ADMIN_PASSWORD?.trim() && email === envAdminEmail && verifyPlainSecret(password, env.ADMIN_PASSWORD)) {
          const mismatch = wrongPortal('admin');
          if (mismatch) return mismatch;
          const payload = { userId: 0, email: envAdminEmail, name: 'Admin Puskesmas Kebonagung', role: 'admin' as const };
          return json({ token: await createToken(payload, env), user: { email: payload.email, name: payload.name, role: payload.role } });
        }

        const envPj = (env.PJPROGRAM_USER?.trim() || 'pjprogram').toLowerCase();
        if (env.PJPROGRAM_PASSWORD?.trim() && email === envPj && verifyPlainSecret(password, env.PJPROGRAM_PASSWORD)) {
          const mismatch = wrongPortal('petugas');
          if (mismatch) return mismatch;
          const payload = { userId: 0, email: envPj, name: 'Pemegang Program', role: 'petugas' as const };
          return json({ token: await createToken(payload, env), user: { email: payload.email, name: payload.name, role: payload.role } });
        }

        const envKader = (env.KADER_USER?.trim() || 'kaderpkm').toLowerCase();
        if (env.KADER_PASSWORD?.trim() && email === envKader && verifyPlainSecret(password, env.KADER_PASSWORD)) {
          const mismatch = wrongPortal('kader');
          if (mismatch) return mismatch;
          const payload = { userId: 0, email: envKader, name: 'Kader Puskesmas Kebonagung', role: 'kader' as const };
          return json({ token: await createToken(payload, env), user: { email: payload.email, name: payload.name, role: payload.role } });
        }

        const user = await env.DB.prepare(
          `SELECT id, email, name, role, password_hash, password_salt, active FROM users WHERE LOWER(TRIM(email)) = ?`
        )
          .bind(email)
          .first<{
            id: number;
            email: string;
            name: string;
            role: UserRole;
            password_hash: string;
            password_salt: string;
            active: number;
          }>();

        if (!user || !user.active || !(await verifyPasswordHash(password, user.password_hash, user.password_salt))) {
          return json({ error: 'Email/username atau password tidak sesuai.' }, 401);
        }
        const mismatch = wrongPortal(user.role);
        if (mismatch) return mismatch;

        const payload = { userId: Number(user.id), email: user.email, name: user.name, role: user.role };
        await logAudit(env.DB, { ...payload, exp: Date.now() }, 'LOGIN', 'auth', user.id, `Pengguna masuk (${user.role})`);
        return json({ token: await createToken(payload, env), user: { email: user.email, name: user.name, role: user.role } });
      }

      // Summary (khusus Admin/Karyawan)
      if (pathname === '/api/summary' && method === 'GET') {
        if (!authUser) return json({ error: 'Silakan masuk terlebih dahulu.' }, 401);
        if (authUser.role === 'kader') return json({ error: 'Akses ini khusus Admin atau Karyawan.' }, 403);
        const now = new Date();
        const defaultYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        const rawMonth = searchParams.get('month') || defaultYm;
        const yearMonth = /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : defaultYm;
        const effectivePrograms = await getWorkerEffectivePrograms(env.DB);
        const activeCodes = effectivePrograms.map((p) => p.code);
        const programFilter = searchParams.get('program') || 'semua';
        const validProgram =
          programFilter !== 'semua' && activeCodes.includes(programFilter)
            ? programFilter
            : null;

        const prevYm = getPrevMonth(yearMonth);
        const daysInMonth = getDaysInMonth(yearMonth);

        const curSql = validProgram
          ? `SELECT visit_date, program_code, village, status, verified FROM visits WHERE visit_date LIKE ? AND program_code = ?`
          : `SELECT visit_date, program_code, village, status, verified FROM visits WHERE visit_date LIKE ?`;
        const curBind = validProgram ? [`${yearMonth}-%`, validProgram] : [`${yearMonth}-%`];

        const prevSql = validProgram
          ? `SELECT COUNT(*) as cnt FROM visits WHERE visit_date LIKE ? AND program_code = ?`
          : `SELECT COUNT(*) as cnt FROM visits WHERE visit_date LIKE ?`;
        const prevBind = validProgram ? [`${prevYm}-%`, validProgram] : [`${prevYm}-%`];

        const [rowsRes, prevRes, targetsRes] = await Promise.all([
          env.DB.prepare(curSql)
            .bind(...curBind)
            .all<{ visit_date: string; program_code: ProgramCode; village: string; status: VisitStatus; verified: number }>(),
          env.DB.prepare(prevSql).bind(...prevBind).first<{ cnt: number }>(),
          env.DB.prepare(`SELECT program_code, target_count FROM program_targets WHERE year_month = ?`)
            .bind(yearMonth)
            .all<{ program_code: ProgramCode; target_count: number }>(),
        ]);

        const rows = rowsRes.results ?? [];
        const previousMonthTotal = Number(prevRes?.cnt ?? 0);
        const targetMap: Record<ProgramCode, number> = {};
        for (const p of effectivePrograms) targetMap[p.code] = p.defaultTarget;
        for (const t of targetsRes.results ?? []) {
          if (activeCodes.includes(t.program_code)) targetMap[t.program_code] = Number(t.target_count);
        }

        const statusCounts = { selesai: 0, tindak_lanjut: 0, rujukan: 0 };
        let verifiedCount = 0;
        const villageSet = new Set<string>();
        const programBuckets = new Map<ProgramCode, { count: number; selesai: number; tindak_lanjut: number; rujukan: number; verified: number }>();
        for (const p of effectivePrograms) programBuckets.set(p.code, { count: 0, selesai: 0, tindak_lanjut: 0, rujukan: 0, verified: 0 });

        const dailyBuckets = new Map<number, Record<string, string | number>>();
        for (let d = 1; d <= daysInMonth; d++) {
          const obj: Record<string, string | number> = {
            day: d,
            date: `${yearMonth}-${String(d).padStart(2, '0')}`,
            total: 0,
            selesai: 0,
            tindak_lanjut: 0,
            rujukan: 0,
          };
          for (const c of activeCodes) obj[c] = 0;
          dailyBuckets.set(d, obj);
        }

        const villageBuckets = new Map<
          string,
          { village: string; total: number; selesai: number; tindak_lanjut: number; rujukan: number; byProgram: Record<ProgramCode, number> }
        >();
        for (const v of VILLAGES) {
          const byProgram: Record<ProgramCode, number> = {};
          for (const c of activeCodes) byProgram[c] = 0;
          villageBuckets.set(v, { village: v, total: 0, selesai: 0, tindak_lanjut: 0, rujukan: 0, byProgram });
        }

        for (const row of rows) {
          const st: VisitStatus = row.status === 'rujukan' ? 'rujukan' : row.status === 'tindak_lanjut' ? 'tindak_lanjut' : 'selesai';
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
            dbk.total = Number(dbk.total) + 1;
            dbk[st] = Number(dbk[st]) + 1;
            dbk[row.program_code] = Number(dbk[row.program_code] ?? 0) + 1;
          }

          if (!villageBuckets.has(row.village)) {
            const byProgram: Record<ProgramCode, number> = {};
            for (const c of activeCodes) byProgram[c] = 0;
            villageBuckets.set(row.village, { village: row.village, total: 0, selesai: 0, tindak_lanjut: 0, rujukan: 0, byProgram });
          }
          const vb = villageBuckets.get(row.village)!;
          vb.total++;
          vb[st]++;
          if (activeCodes.includes(row.program_code)) {
            vb.byProgram[row.program_code] = (vb.byProgram[row.program_code] || 0) + 1;
          }
        }

        const programSummary = effectivePrograms.map((p) => {
          const b = programBuckets.get(p.code)!;
          const target = targetMap[p.code] ?? p.defaultTarget;
          return {
            code: p.code,
            name: p.name,
            shortName: p.shortName,
            chartColor: p.chartColor,
            count: b.count,
            target,
            achievementPct: target > 0 ? Math.round((b.count / target) * 100) : 0,
            selesai: b.selesai,
            tindak_lanjut: b.tindak_lanjut,
            rujukan: b.rujukan,
            verified: b.verified,
          };
        });

        const totalTarget = validProgram ? targetMap[validProgram] ?? 0 : programSummary.reduce((s, p) => s + p.target, 0);
        const totalVisits = rows.length;
        return json({
          yearMonth,
          daysInMonth,
          storageMode: 'cloudflare-d1',
          totalVisits,
          previousMonthTotal,
          totalTarget,
          achievementPct: totalTarget > 0 ? Math.round((totalVisits / totalTarget) * 100) : 0,
          verifiedCount,
          statusCounts,
          villagesCovered: villageSet.size,
          totalVillages: VILLAGES.length,
          programSummary,
          dailyTrend: Array.from(dailyBuckets.values()),
          villageSummary: Array.from(villageBuckets.values()).sort((a, b) => b.total - a.total),
        });
      }

      // Visits list (wajib login)
      if (pathname === '/api/visits' && method === 'GET') {
        if (!authUser) return json({ error: 'Silakan masuk terlebih dahulu.' }, 401);
        const month = searchParams.get('month') || '';
        const program = searchParams.get('program') || 'semua';
        const village = searchParams.get('village') || 'semua';
        const status = searchParams.get('status') || 'semua';
        const search = (searchParams.get('search') || '').trim();
        const limit = Math.min(Math.max(Number(searchParams.get('limit') || 200), 1), 1000);
        const offset = Math.max(Number(searchParams.get('offset') || 0), 0);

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
          clauses.push('(patient_name LIKE ? OR officer_name LIKE ? OR category LIKE ? OR findings LIKE ? OR village LIKE ?)');
          const like = `%${search}%`;
          params.push(like, like, like, like, like);
        }

        if (authUser.role === 'kader') {
          clauses.push('extra_json LIKE ?');
          params.push(`%"kader_user":"${authUser.email}"%`);
        }

        const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
        const [countRes, rowsRes] = await Promise.all([
          env.DB.prepare(`SELECT COUNT(*) as cnt FROM visits ${where}`).bind(...params).first<{ cnt: number }>(),
          env.DB.prepare(`SELECT * FROM visits ${where} ORDER BY visit_date DESC, id DESC LIMIT ? OFFSET ?`)
            .bind(...params, limit, offset)
            .all<VisitRecord>(),
        ]);

        const shouldRedact = authUser.role === 'kader';
        const normalized = rowsRes.results.map((r) => {
          if (r.dusun || r.rt_rw) return r;
          const split = splitLegacyDusunRtRw(r.dusun_rt_rw);
          return { ...r, dusun: split.dusun, rt_rw: split.rt_rw };
        });
        const items = shouldRedact
          ? normalized.map((r) => ({ ...r, nik: r.nik ? maskNik(r.nik) : '', phone: r.phone ? maskPhone(r.phone) : '' }))
          : normalized;
        return json({ total: Number(countRes?.cnt ?? 0), items, redacted: shouldRedact });
      }

      // Create visit
      if (pathname === '/api/visits' && method === 'POST') {
        if (!authUser) return json({ error: 'Silakan masuk terlebih dahulu.' }, 401);
        const b = await readJsonBody(request);
        const visitDate = String(b.visit_date || '');
        const programCode = String(b.program_code || '') as ProgramCode;
        const patientName = String(b.patient_name || '').trim();
        const officerName = String(b.officer_name || '').trim();
        const effectivePrograms = await getWorkerEffectivePrograms(env.DB);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(visitDate) || !effectivePrograms.some((p) => p.code === programCode) || patientName.length < 2 || officerName.length < 2) {
          return json({ error: 'Data kunjungan tidak lengkap atau tidak valid.' }, 400);
        }
        const status: VisitStatus = b.status === 'rujukan' ? 'rujukan' : b.status === 'tindak_lanjut' ? 'tindak_lanjut' : 'selesai';
        const gender = b.gender === 'L' ? 'L' : 'P';
        const age = b.age === null || b.age === '' || b.age === undefined ? null : Number(b.age);
        const rawExtra = b.extra && typeof b.extra === 'object' ? { ...(b.extra as Record<string, unknown>) } : {};
        const isKader = authUser.role === 'kader';
        if (isKader) {
          rawExtra.sumber_entri = 'kader';
          rawExtra.kader_user = authUser.email;
        }
        const extra = JSON.stringify(rawExtra);

        const rawDusun = String(b.dusun || '').trim();
        const rawRtRw = String(b.rt_rw || '').trim();
        const legacyCombined = String(b.dusun_rt_rw || '').trim();
        const legacySplit = !rawDusun && !rawRtRw && legacyCombined ? splitLegacyDusunRtRw(legacyCombined) : null;
        const dusunVal = rawDusun || legacySplit?.dusun || '';
        const rtRwVal = rawRtRw || legacySplit?.rt_rw || '';
        const combinedVal = combineDusunRtRw(dusunVal, rtRwVal) || legacyCombined;

        const res = await env.DB.prepare(
          `INSERT INTO visits (
            visit_date, program_code, village, dusun, rt_rw, dusun_rt_rw, patient_name, nik, gender, age, phone,
            officer_name, category, findings, action_taken, status, verified, extra_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
        )
          .bind(
            visitDate,
            programCode,
            String(b.village || ''),
            dusunVal,
            rtRwVal,
            combinedVal,
            patientName,
            String(b.nik || ''),
            gender,
            Number.isFinite(age) ? age : null,
            String(b.phone || ''),
            officerName,
            String(b.category || ''),
            String(b.findings || ''),
            String(b.action_taken || ''),
            status,
            extra
          )
          .run();

        const id = Number(res.meta?.last_row_id ?? 0);
        await logAudit(
          env.DB,
          authUser,
          isKader ? 'CREATE_VISIT_KADER' : 'CREATE_VISIT',
          'visits',
          id,
          `Input ${isKader ? '[Kader] ' : ''}${programCode.toUpperCase()} - ${patientName}`
        );
        const created = await env.DB.prepare(`SELECT * FROM visits WHERE id = ?`).bind(id).first<VisitRecord>();
        return json({ item: created }, 201);
      }

      // Verify / Edit / Delete visit
      const verifyMatch = pathname.match(/^\/api\/visits\/(\d+)\/verify$/);
      if (verifyMatch && method === 'POST') {
        if (!authUser) return json({ error: 'Sesi tidak valid.' }, 401);
        if (authUser.role !== 'admin') return json({ error: 'Khusus Admin.' }, 403);
        const id = Number(verifyMatch[1]);
        const b = await readJsonBody(request);
        const verified = b.verified ? 1 : 0;
        await env.DB.prepare(`UPDATE visits SET verified = ?, verified_by = ?, verified_at = ?, updated_at = datetime('now') WHERE id = ?`)
          .bind(verified, verified ? authUser.name : '', verified ? new Date().toISOString().replace('T', ' ').slice(0, 19) : null, id)
          .run();
        await logAudit(env.DB, authUser, verified ? 'VERIFY_VISIT' : 'UNVERIFY_VISIT', 'visits', id, `Verifikasi #${id}`);
        return json({ ok: true, id, verified });
      }

      const visitIdMatch = pathname.match(/^\/api\/visits\/(\d+)$/);
      if (visitIdMatch && method === 'PUT') {
        if (!authUser) return json({ error: 'Sesi tidak valid.' }, 401);
        if (authUser.role !== 'admin') return json({ error: 'Khusus Admin.' }, 403);
        const id = Number(visitIdMatch[1]);
        const b = await readJsonBody(request);
        const status: VisitStatus = b.status === 'rujukan' ? 'rujukan' : b.status === 'tindak_lanjut' ? 'tindak_lanjut' : 'selesai';
        const gender = b.gender === 'L' ? 'L' : 'P';
        const age = b.age === null || b.age === '' || b.age === undefined ? null : Number(b.age);
        const extra = b.extra && typeof b.extra === 'object' ? JSON.stringify(b.extra) : '{}';
        const rawDusun = String(b.dusun || '').trim();
        const rawRtRw = String(b.rt_rw || '').trim();
        const legacyCombined = String(b.dusun_rt_rw || '').trim();
        const legacySplit = !rawDusun && !rawRtRw && legacyCombined ? splitLegacyDusunRtRw(legacyCombined) : null;
        const dusunVal = rawDusun || legacySplit?.dusun || '';
        const rtRwVal = rawRtRw || legacySplit?.rt_rw || '';
        const combinedVal = combineDusunRtRw(dusunVal, rtRwVal) || legacyCombined;

        await env.DB.prepare(
          `UPDATE visits SET visit_date = ?, program_code = ?, village = ?, dusun = ?, rt_rw = ?, dusun_rt_rw = ?, patient_name = ?,
            nik = ?, gender = ?, age = ?, phone = ?, officer_name = ?, category = ?,
            findings = ?, action_taken = ?, status = ?, extra_json = ?, updated_at = datetime('now')
           WHERE id = ?`
        )
          .bind(
            String(b.visit_date || ''),
            String(b.program_code || ''),
            String(b.village || ''),
            dusunVal,
            rtRwVal,
            combinedVal,
            String(b.patient_name || ''),
            String(b.nik || ''),
            gender,
            Number.isFinite(age) ? age : null,
            String(b.phone || ''),
            String(b.officer_name || ''),
            String(b.category || ''),
            String(b.findings || ''),
            String(b.action_taken || ''),
            status,
            extra,
            id
          )
          .run();
        await logAudit(env.DB, authUser, 'UPDATE_VISIT', 'visits', id, `Ubah laporan #${id}`);
        const updated = await env.DB.prepare(`SELECT * FROM visits WHERE id = ?`).bind(id).first<VisitRecord>();
        return json({ item: updated });
      }

      if (visitIdMatch && method === 'DELETE') {
        if (!authUser) return json({ error: 'Sesi tidak valid.' }, 401);
        if (authUser.role !== 'admin') return json({ error: 'Khusus Admin.' }, 403);
        const id = Number(visitIdMatch[1]);
        await env.DB.prepare(`DELETE FROM visit_attachments WHERE visit_id = ?`).bind(id).run();
        await env.DB.prepare(`DELETE FROM visits WHERE id = ?`).bind(id).run();
        await logAudit(env.DB, authUser, 'DELETE_VISIT', 'visits', id, `Hapus laporan #${id}`);
        return json({ ok: true });
      }

      const isOwnedByKader = (extraJson: string | null | undefined, email: string): boolean => {
        try {
          const parsed = JSON.parse(String(extraJson || '{}')) as Record<string, unknown>;
          return typeof parsed.kader_user === 'string' && parsed.kader_user.toLowerCase() === email.toLowerCase();
        } catch {
          return false;
        }
      };

      // Lampiran Foto & Dokumen per kunjungan
      const visitAttachMatch = pathname.match(/^\/api\/visits\/(\d+)\/attachments$/);
      if (visitAttachMatch && method === 'GET') {
        if (!authUser) return json({ error: 'Silakan masuk terlebih dahulu.' }, 401);
        const visitId = Number(visitAttachMatch[1]);
        const visit = await env.DB.prepare(`SELECT id, extra_json FROM visits WHERE id = ?`)
          .bind(visitId)
          .first<{ id: number; extra_json: string }>();
        if (!visit) return json({ error: 'Data kunjungan tidak ditemukan.' }, 404);
        if (authUser.role === 'kader' && !isOwnedByKader(visit.extra_json, authUser.email)) {
          return json({ error: 'Anda tidak memiliki akses ke lampiran kunjungan ini.' }, 403);
        }
        const rows = await env.DB.prepare(
          `SELECT id, visit_id, kind, original_name, mime_type, size_bytes, uploaded_by, uploaded_role, created_at
           FROM visit_attachments WHERE visit_id = ? ORDER BY kind ASC, id ASC`
        )
          .bind(visitId)
          .all();
        return json({ items: rows.results });
      }

      if (visitAttachMatch && method === 'POST') {
        if (!authUser) return json({ error: 'Silakan masuk terlebih dahulu.' }, 401);
        const visitId = Number(visitAttachMatch[1]);
        const visit = await env.DB.prepare(`SELECT id, extra_json FROM visits WHERE id = ?`)
          .bind(visitId)
          .first<{ id: number; extra_json: string }>();
        if (!visit) return json({ error: 'Data kunjungan tidak ditemukan.' }, 404);
        if (authUser.role === 'kader' && !isOwnedByKader(visit.extra_json, authUser.email)) {
          return json({ error: 'Anda hanya dapat mengunggah lampiran pada entri sendiri.' }, 403);
        }
        const b = await readJsonBody(request);
        const validated = validateAttachmentUpload(b);
        if (!validated.ok) return json({ error: validated.error }, 400);

        const countRow = await env.DB.prepare(
          `SELECT COUNT(*) as cnt FROM visit_attachments WHERE visit_id = ? AND kind = ?`
        )
          .bind(visitId, validated.data.kind)
          .first<{ cnt: number }>();
        if (Number(countRow?.cnt ?? 0) >= MAX_ATTACHMENTS_PER_KIND) {
          return json(
            { error: `Maksimal ${MAX_ATTACHMENTS_PER_KIND} ${validated.data.kind} per entri kunjungan.` },
            400
          );
        }

        const ins = await env.DB.prepare(
          `INSERT INTO visit_attachments (
            visit_id, kind, original_name, mime_type, size_bytes, data_base64, uploaded_by, uploaded_role
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            visitId,
            validated.data.kind,
            validated.data.original_name,
            validated.data.mime_type,
            validated.data.size_bytes,
            validated.data.data_base64,
            authUser.email,
            authUser.role
          )
          .run();
        const newId = Number(ins.meta?.last_row_id ?? 0);
        await logAudit(
          env.DB,
          authUser,
          'UPLOAD_ATTACHMENT',
          'visit_attachments',
          newId,
          `Upload ${validated.data.kind} "${validated.data.original_name}" pada kunjungan #${visitId}`
        );
        const created = await env.DB.prepare(
          `SELECT id, visit_id, kind, original_name, mime_type, size_bytes, uploaded_by, uploaded_role, created_at
           FROM visit_attachments WHERE id = ?`
        )
          .bind(newId)
          .first();
        return json({ item: created }, 201);
      }

      // Daftar semua lampiran Foto & Dokumen (khusus Admin)
      if (pathname === '/api/attachments' && method === 'GET') {
        if (!authUser) return json({ error: 'Sesi tidak valid.' }, 401);
        if (authUser.role !== 'admin') return json({ error: 'Khusus Admin.' }, 403);
        const kind = searchParams.get('kind') || 'semua';
        const program = searchParams.get('program') || 'semua';
        const village = searchParams.get('village') || 'semua';
        const search = (searchParams.get('search') || '').trim();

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
        const rows = await env.DB.prepare(
          `SELECT
            a.id, a.visit_id, a.kind, a.original_name, a.mime_type, a.size_bytes,
            a.uploaded_by, a.uploaded_role, a.created_at,
            v.visit_date, v.program_code, v.village, v.dusun, v.rt_rw, v.patient_name, v.category, v.officer_name
           FROM visit_attachments a
           LEFT JOIN visits v ON v.id = a.visit_id
           ${where}
           ORDER BY a.id DESC
           LIMIT 500`
        )
          .bind(...params)
          .all();
        return json({ items: rows.results });
      }

      const attachFileMatch = pathname.match(/^\/api\/attachments\/(\d+)\/file$/);
      if (attachFileMatch && method === 'GET') {
        if (!authUser) return json({ error: 'Sesi tidak valid.' }, 401);
        if (authUser.role !== 'admin') return json({ error: 'Khusus Admin.' }, 403);
        const id = Number(attachFileMatch[1]);
        const row = await env.DB.prepare(
          `SELECT id, original_name, mime_type, data_base64 FROM visit_attachments WHERE id = ?`
        )
          .bind(id)
          .first<{ id: number; original_name: string; mime_type: string; data_base64: string }>();
        if (!row) return json({ error: 'Lampiran tidak ditemukan.' }, 404);
        const bytes = decodeBase64ToBytes(row.data_base64);
        if (!bytes) return json({ error: 'Isi file tidak dapat dibaca.' }, 500);
        const forceDownload = searchParams.get('download') === '1';
        const dispositionType = !forceDownload && isInlineSafeMime(row.mime_type) ? 'inline' : 'attachment';
        const asciiName = row.original_name.replace(/[^\x20-\x7E]/g, '_').replace(/"/g, '_');
        const utf8Name = encodeURIComponent(row.original_name);
        return new Response(bytes as unknown as BodyInit, {
          status: 200,
          headers: {
            'Content-Type': row.mime_type,
            'X-Content-Type-Options': 'nosniff',
            'Cache-Control': 'private, no-store',
            'Content-Disposition': `${dispositionType}; filename="${asciiName}"; filename*=UTF-8''${utf8Name}`,
          },
        });
      }

      const attachIdMatch = pathname.match(/^\/api\/attachments\/(\d+)$/);
      if (attachIdMatch && method === 'DELETE') {
        if (!authUser) return json({ error: 'Sesi tidak valid.' }, 401);
        if (authUser.role !== 'admin') return json({ error: 'Khusus Admin.' }, 403);
        const id = Number(attachIdMatch[1]);
        const existing = await env.DB.prepare(
          `SELECT original_name, kind, visit_id FROM visit_attachments WHERE id = ?`
        )
          .bind(id)
          .first<{ original_name: string; kind: string; visit_id: number }>();
        if (!existing) return json({ error: 'Lampiran tidak ditemukan.' }, 404);
        await env.DB.prepare(`DELETE FROM visit_attachments WHERE id = ?`).bind(id).run();
        await logAudit(
          env.DB,
          authUser,
          'DELETE_ATTACHMENT',
          'visit_attachments',
          id,
          `Hapus ${existing.kind} "${existing.original_name}" (kunjungan #${existing.visit_id})`
        );
        return json({ ok: true });
      }

      // Targets (khusus Admin/Karyawan)
      if (pathname === '/api/targets' && method === 'GET') {
        if (!authUser) return json({ error: 'Silakan masuk terlebih dahulu.' }, 401);
        if (authUser.role === 'kader') return json({ error: 'Akses ini khusus Admin atau Karyawan.' }, 403);
        const now = new Date();
        const defaultYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        const ym = /^\d{4}-\d{2}$/.test(searchParams.get('month') || '') ? searchParams.get('month')! : defaultYm;
        const rows = await env.DB.prepare(`SELECT program_code, target_count FROM program_targets WHERE year_month = ?`)
          .bind(ym)
          .all<{ program_code: string; target_count: number }>();
        const map = new Map<string, number>();
        for (const r of rows.results ?? []) map.set(r.program_code, Number(r.target_count));
        const effectivePrograms = await getWorkerEffectivePrograms(env.DB);
        return json({
          yearMonth: ym,
          targets: effectivePrograms.map((p) => ({
            program_code: p.code,
            name: p.name,
            target_count: map.has(p.code) ? map.get(p.code)! : p.defaultTarget,
          })),
        });
      }

      if (pathname === '/api/targets' && method === 'PUT') {
        if (!authUser) return json({ error: 'Sesi tidak valid.' }, 401);
        if (authUser.role !== 'admin') return json({ error: 'Khusus Admin.' }, 403);
        const b = await readJsonBody(request);
        const ym = String(b.yearMonth || '');
        const targets = Array.isArray(b.targets) ? b.targets : [];
        if (!/^\d{4}-\d{2}$/.test(ym)) return json({ error: 'Format bulan tidak valid.' }, 400);
        const activeCodes = (await getWorkerEffectivePrograms(env.DB)).map((p) => p.code);
        for (const item of targets) {
          const code = String((item as Record<string, unknown>).program_code || '');
          const count = Math.max(0, Number((item as Record<string, unknown>).target_count) || 0);
          if (activeCodes.includes(code)) {
            await env.DB.prepare(
              `INSERT INTO program_targets (program_code, year_month, target_count, updated_at)
               VALUES (?, ?, ?, datetime('now'))
               ON CONFLICT(program_code, year_month) DO UPDATE SET target_count = excluded.target_count, updated_at = datetime('now')`
            )
              .bind(code, ym, count)
              .run();
          }
        }
        await logAudit(env.DB, authUser, 'UPDATE_TARGETS', 'program_targets', ym, `Update target ${ym}`);
        return json({ ok: true });
      }

      // Staff (khusus Admin/Karyawan)
      if (pathname === '/api/staff' && method === 'GET') {
        if (!authUser) return json({ error: 'Silakan masuk terlebih dahulu.' }, 401);
        if (authUser.role === 'kader') return json({ error: 'Akses ini khusus Admin atau Karyawan.' }, 403);
        const res = await env.DB.prepare(`SELECT * FROM staff_directory ORDER BY active DESC, name ASC`).all<Record<string, unknown>>();
        const isAdmin = authUser?.role === 'admin';
        const items = isAdmin
          ? res.results
          : res.results.map((r) => ({ ...r, nip: r.nip ? '••••••••' : '', phone: maskPhone(String(r.phone || '')) }));
        return json({ items });
      }

      if (pathname === '/api/staff' && method === 'POST') {
        if (!authUser) return json({ error: 'Sesi tidak valid.' }, 401);
        if (authUser.role !== 'admin') return json({ error: 'Khusus Admin.' }, 403);
        const s = await readJsonBody(request);
        const res = await env.DB.prepare(
          `INSERT INTO staff_directory (name, nip, role_title, program_focus, village_area, phone) VALUES (?, ?, ?, ?, ?, ?)`
        )
          .bind(
            String(s.name || ''),
            String(s.nip || ''),
            String(s.role_title || ''),
            String(s.program_focus || 'semua'),
            String(s.village_area || 'Semua Desa'),
            String(s.phone || '')
          )
          .run();
        return json({ ok: true, id: Number(res.meta?.last_row_id ?? 0) }, 201);
      }

      const staffIdMatch = pathname.match(/^\/api\/staff\/(\d+)$/);
      if (staffIdMatch && method === 'DELETE') {
        if (!authUser) return json({ error: 'Sesi tidak valid.' }, 401);
        if (authUser.role !== 'admin') return json({ error: 'Khusus Admin.' }, 403);
        await env.DB.prepare(`DELETE FROM staff_directory WHERE id = ?`).bind(Number(staffIdMatch[1])).run();
        return json({ ok: true });
      }

      // Settings (publik hanya nama & alamat instansi)
      if (pathname === '/api/settings' && method === 'GET') {
        const rows = await env.DB.prepare(
          `SELECT key, value FROM app_settings WHERE key NOT LIKE '\\_%' ESCAPE '\\'`
        ).all<{ key: string; value: string }>();
        const settings: Record<string, string> = {
          puskesmas_name: 'UPT Puskesmas Kebonagung',
          kepala_puskesmas: 'dr. H. Slamet Widodo',
          nip_kepala: '19760512 200501 1 009',
          alamat: 'Jl. Raya Pacitan–Lorok Km. 12, Kebonagung, Pacitan, Jawa Timur 63561',
        };
        for (const r of rows.results ?? []) settings[r.key] = r.value;
        if (!authUser) {
          return json({
            settings: {
              puskesmas_name: settings.puskesmas_name,
              alamat: settings.alamat,
            },
          });
        }
        return json({ settings });
      }

      if (pathname === '/api/settings' && method === 'PUT') {
        if (!authUser) return json({ error: 'Sesi tidak valid.' }, 401);
        if (authUser.role !== 'admin') return json({ error: 'Khusus Admin.' }, 403);
        const body = await readJsonBody(request);
        for (const key of ['puskesmas_name', 'kepala_puskesmas', 'nip_kepala', 'alamat']) {
          if (typeof body[key] === 'string') {
            await env.DB.prepare(
              `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
               ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
            )
              .bind(key, body[key])
              .run();
          }
        }
        return json({ ok: true });
      }

      // Dynamic config: programs, custom menus, selectable criteria
      if (pathname === '/api/config' && method === 'GET') {
        if (!authUser) return json({ error: 'Silakan masuk terlebih dahulu.' }, 401);
        const [programs, customMenus, customCriteria] = await Promise.all([
          getWorkerEffectivePrograms(env.DB),
          getWorkerCustomMenus(env.DB),
          getWorkerCustomCriteria(env.DB),
        ]);
        return json({ programs, customMenus, customCriteria });
      }

      if (pathname === '/api/programs' && method === 'POST') {
        if (!authUser) return json({ error: 'Sesi tidak valid.' }, 401);
        if (authUser.role !== 'admin') return json({ error: 'Khusus Admin.' }, 403);
        const b = await readJsonBody(request);
        const name = String(b.name || '').trim();
        const shortName = String(b.shortName || name).trim().slice(0, 28);
        const code = slugifyKey(String(b.code || shortName || name));
        const categories = Array.isArray(b.categories) ? b.categories.map((c) => String(c).trim()).filter(Boolean) : [];
        if (name.length < 2 || code.length < 2 || categories.length === 0) {
          return json({ error: 'Nama program, kode, dan minimal 1 kategori wajib diisi.' }, 400);
        }
        const list = await getWorkerRawPrograms(env.DB);
        if (PROGRAM_CODES.includes(code) || list.some((x) => x.code === code)) {
          return json({ error: `Kode program "${code}" sudah digunakan.` }, 409);
        }
        const item: ProgramDef = {
          code,
          name,
          shortName,
          cluster: String(b.cluster || 'Program Tambahan').trim(),
          description: String(b.description || '').trim(),
          chartColor: /^#[0-9a-fA-F]{6}$/.test(String(b.chartColor || '')) ? String(b.chartColor) : '#0F766E',
          defaultTarget: Math.max(0, Math.round(Number(b.defaultTarget) || 20)),
          categories,
          extraFields: Array.isArray(b.extraFields) ? (b.extraFields as ProgramDef['extraFields']) : [],
          isCustom: true,
          active: b.active !== false,
        };
        list.push(item);
        await writeWorkerConfigJson(env.DB, CONFIG_KEY_PROGRAMS, list);
        await logAudit(env.DB, authUser, 'CREATE_PROGRAM', 'program', code, `Tambah program: ${name}`);
        return json({ item, programs: mergePrograms(list) }, 201);
      }

      const progCodeMatch = pathname.match(/^\/api\/programs\/([a-z0-9_]+)$/i);
      if (progCodeMatch && method === 'PUT') {
        if (!authUser) return json({ error: 'Sesi tidak valid.' }, 401);
        if (authUser.role !== 'admin') return json({ error: 'Khusus Admin.' }, 403);
        const code = slugifyKey(progCodeMatch[1]);
        const b = await readJsonBody(request);
        const name = String(b.name || '').trim();
        const shortName = String(b.shortName || name).trim().slice(0, 28);
        const categories = Array.isArray(b.categories) ? b.categories.map((c) => String(c).trim()).filter(Boolean) : [];
        if (name.length < 2 || categories.length === 0) {
          return json({ error: 'Nama program dan minimal 1 kategori wajib diisi.' }, 400);
        }
        const list = await getWorkerRawPrograms(env.DB);
        const idx = list.findIndex((x) => x.code === code);
        const isBuiltin = PROGRAM_CODES.includes(code);
        if (!isBuiltin && idx === -1) return json({ error: 'Program tidak ditemukan.' }, 404);
        const updated: ProgramDef = {
          code,
          name,
          shortName,
          cluster: String(b.cluster || (isBuiltin ? PROGRAMS.find((p) => p.code === code)?.cluster || '' : 'Program Tambahan')).trim(),
          description: String(b.description || '').trim(),
          chartColor: /^#[0-9a-fA-F]{6}$/.test(String(b.chartColor || '')) ? String(b.chartColor) : '#0F766E',
          defaultTarget: Math.max(0, Math.round(Number(b.defaultTarget) || 20)),
          categories,
          extraFields: Array.isArray(b.extraFields) ? (b.extraFields as ProgramDef['extraFields']) : [],
          isCustom: !isBuiltin,
          active: b.active !== false,
        };
        if (idx >= 0) list[idx] = updated;
        else list.push(updated);
        await writeWorkerConfigJson(env.DB, CONFIG_KEY_PROGRAMS, list);
        await logAudit(env.DB, authUser, 'UPDATE_PROGRAM', 'program', code, `Ubah program: ${name}`);
        return json({ item: updated, programs: mergePrograms(list) });
      }

      if (progCodeMatch && method === 'DELETE') {
        if (!authUser) return json({ error: 'Sesi tidak valid.' }, 401);
        if (authUser.role !== 'admin') return json({ error: 'Khusus Admin.' }, 403);
        const code = slugifyKey(progCodeMatch[1]);
        const list = await getWorkerRawPrograms(env.DB);
        const filtered = list.filter((x) => x.code !== code);
        await writeWorkerConfigJson(env.DB, CONFIG_KEY_PROGRAMS, filtered);
        await logAudit(env.DB, authUser, PROGRAM_CODES.includes(code) ? 'RESET_PROGRAM' : 'DELETE_PROGRAM', 'program', code, `Hapus/reset program ${code}`);
        return json({ ok: true, programs: mergePrograms(filtered) });
      }

      if (pathname === '/api/menus' && method === 'POST') {
        if (!authUser) return json({ error: 'Sesi tidak valid.' }, 401);
        if (authUser.role !== 'admin') return json({ error: 'Khusus Admin.' }, 403);
        const b = await readJsonBody(request);
        const label = String(b.label || '').trim();
        const menuType = b.menu_type === 'tautan' || b.menu_type === 'program_filter' ? b.menu_type : 'halaman';
        const target = String(b.target || '').trim();
        if (label.length < 2) return json({ error: 'Nama menu wajib diisi.' }, 400);
        if (menuType === 'tautan' && !isSafeExternalUrl(target)) return json({ error: 'Tautan harus diawali https:// atau http://' }, 400);
        const list = await getWorkerCustomMenus(env.DB);
        const baseId = slugifyKey(String(b.id || label)) || `menu_${Date.now()}`;
        const id = list.some((x) => x.id === baseId) ? `${baseId}_${Date.now().toString().slice(-4)}` : baseId;
        const item: CustomMenuItem = {
          id,
          label,
          icon: (['file', 'book', 'megaphone', 'link', 'clipboard', 'folder', 'activity', 'map'].includes(String(b.icon))
            ? String(b.icon)
            : 'file') as CustomMenuItem['icon'],
          menu_type: menuType,
          target,
          content: String(b.content || '').trim(),
          allowed_roles: String(b.allowed_roles || 'admin,petugas').trim(),
          sort_order: Math.max(0, Math.round(Number(b.sort_order) || 50)),
          active: b.active !== false,
        };
        list.push(item);
        await writeWorkerConfigJson(env.DB, CONFIG_KEY_MENUS, list);
        await logAudit(env.DB, authUser, 'CREATE_MENU', 'menu', id, `Tambah menu: ${label}`);
        return json({ item, customMenus: list.sort((a, b2) => a.sort_order - b2.sort_order) }, 201);
      }

      const menuIdMatch = pathname.match(/^\/api\/menus\/([a-z0-9_-]+)$/i);
      if (menuIdMatch && method === 'PUT') {
        if (!authUser) return json({ error: 'Sesi tidak valid.' }, 401);
        if (authUser.role !== 'admin') return json({ error: 'Khusus Admin.' }, 403);
        const id = menuIdMatch[1];
        const b = await readJsonBody(request);
        const label = String(b.label || '').trim();
        const menuType = b.menu_type === 'tautan' || b.menu_type === 'program_filter' ? b.menu_type : 'halaman';
        const target = String(b.target || '').trim();
        if (label.length < 2) return json({ error: 'Nama menu wajib diisi.' }, 400);
        if (menuType === 'tautan' && !isSafeExternalUrl(target)) return json({ error: 'Tautan harus diawali https:// atau http://' }, 400);
        const list = await getWorkerCustomMenus(env.DB);
        const idx = list.findIndex((x) => x.id === id);
        if (idx === -1) return json({ error: 'Menu tidak ditemukan.' }, 404);
        const updated: CustomMenuItem = {
          id,
          label,
          icon: (['file', 'book', 'megaphone', 'link', 'clipboard', 'folder', 'activity', 'map'].includes(String(b.icon))
            ? String(b.icon)
            : 'file') as CustomMenuItem['icon'],
          menu_type: menuType,
          target,
          content: String(b.content || '').trim(),
          allowed_roles: String(b.allowed_roles || 'admin,petugas').trim(),
          sort_order: Math.max(0, Math.round(Number(b.sort_order) || 50)),
          active: b.active !== false,
        };
        list[idx] = updated;
        await writeWorkerConfigJson(env.DB, CONFIG_KEY_MENUS, list);
        await logAudit(env.DB, authUser, 'UPDATE_MENU', 'menu', id, `Ubah menu: ${label}`);
        return json({ item: updated, customMenus: list.sort((a, b2) => a.sort_order - b2.sort_order) });
      }

      if (menuIdMatch && method === 'DELETE') {
        if (!authUser) return json({ error: 'Sesi tidak valid.' }, 401);
        if (authUser.role !== 'admin') return json({ error: 'Khusus Admin.' }, 403);
        const id = menuIdMatch[1];
        const list = await getWorkerCustomMenus(env.DB);
        const filtered = list.filter((x) => x.id !== id);
        await writeWorkerConfigJson(env.DB, CONFIG_KEY_MENUS, filtered);
        await logAudit(env.DB, authUser, 'DELETE_MENU', 'menu', id, `Hapus menu: ${id}`);
        return json({ ok: true, customMenus: filtered });
      }

      if (pathname === '/api/criteria' && method === 'POST') {
        if (!authUser) return json({ error: 'Sesi tidak valid.' }, 401);
        if (authUser.role !== 'admin') return json({ error: 'Khusus Admin.' }, 403);
        const b = await readJsonBody(request);
        const label = String(b.label || '').trim();
        const key = slugifyKey(String(b.key || label));
        const options = Array.isArray(b.options)
          ? Array.from(new Set(b.options.map((o) => String(o).trim()).filter(Boolean)))
          : [];
        if (label.length < 2 || key.length < 2 || options.length === 0) {
          return json({ error: 'Nama kriteria dan minimal 1 pilihan wajib diisi.' }, 400);
        }
        const list = await getWorkerCustomCriteria(env.DB);
        if (list.some((x) => x.key === key)) return json({ error: `Kriteria "${key}" sudah ada.` }, 409);
        const item: CustomCriteriaGroup = {
          key,
          label,
          scope: String(b.scope || 'semua').trim(),
          options,
          required: b.required === true,
          active: b.active !== false,
        };
        list.push(item);
        await writeWorkerConfigJson(env.DB, CONFIG_KEY_CRITERIA, list);
        await logAudit(env.DB, authUser, 'CREATE_CRITERIA', 'criteria', key, `Tambah kriteria: ${label}`);
        return json({ item, customCriteria: list }, 201);
      }

      const critKeyMatch = pathname.match(/^\/api\/criteria\/([a-z0-9_]+)$/i);
      if (critKeyMatch && method === 'PUT') {
        if (!authUser) return json({ error: 'Sesi tidak valid.' }, 401);
        if (authUser.role !== 'admin') return json({ error: 'Khusus Admin.' }, 403);
        const key = slugifyKey(critKeyMatch[1]);
        const b = await readJsonBody(request);
        const label = String(b.label || '').trim();
        const options = Array.isArray(b.options)
          ? Array.from(new Set(b.options.map((o) => String(o).trim()).filter(Boolean)))
          : [];
        if (label.length < 2 || options.length === 0) {
          return json({ error: 'Nama kriteria dan minimal 1 pilihan wajib diisi.' }, 400);
        }
        const list = await getWorkerCustomCriteria(env.DB);
        const idx = list.findIndex((x) => x.key === key);
        if (idx === -1) return json({ error: 'Kriteria tidak ditemukan.' }, 404);
        const updated: CustomCriteriaGroup = {
          key,
          label,
          scope: String(b.scope || 'semua').trim(),
          options,
          required: b.required === true,
          active: b.active !== false,
        };
        list[idx] = updated;
        await writeWorkerConfigJson(env.DB, CONFIG_KEY_CRITERIA, list);
        await logAudit(env.DB, authUser, 'UPDATE_CRITERIA', 'criteria', key, `Ubah kriteria: ${label}`);
        return json({ item: updated, customCriteria: list });
      }

      if (critKeyMatch && method === 'DELETE') {
        if (!authUser) return json({ error: 'Sesi tidak valid.' }, 401);
        if (authUser.role !== 'admin') return json({ error: 'Khusus Admin.' }, 403);
        const key = slugifyKey(critKeyMatch[1]);
        const list = await getWorkerCustomCriteria(env.DB);
        const filtered = list.filter((x) => x.key !== key);
        await writeWorkerConfigJson(env.DB, CONFIG_KEY_CRITERIA, filtered);
        await logAudit(env.DB, authUser, 'DELETE_CRITERIA', 'criteria', key, `Hapus kriteria: ${key}`);
        return json({ ok: true, customCriteria: filtered });
      }

      // Audit logs
      if (pathname === '/api/audit-logs' && method === 'GET') {
        if (!authUser) return json({ error: 'Sesi tidak valid.' }, 401);
        if (authUser.role !== 'admin') return json({ error: 'Khusus Admin.' }, 403);
        const rows = await env.DB.prepare(`SELECT * FROM audit_logs ORDER BY id DESC LIMIT 100`).all();
        return json({ items: rows.results });
      }

      // D1 status / test / export di dalam Worker
      if (pathname === '/api/d1/test' && method === 'POST') {
        if (!authUser || authUser.role !== 'admin') return json({ error: 'Khusus Admin.' }, 403);
        const start = Date.now();
        const cnt = await env.DB.prepare(`SELECT COUNT(*) as cnt FROM visits`).first<{ cnt: number }>();
        return json({
          configured: true,
          missing: [],
          ok: true,
          latencyMs: Date.now() - start,
          visitsCount: Number(cnt?.cnt ?? 0),
        });
      }

      if (pathname === '/api/d1/templates' && method === 'GET') {
        if (!authUser || authUser.role !== 'admin') return json({ error: 'Khusus Admin.' }, 403);
        return json({
          storageMode: 'cloudflare-d1',
          envConfigured: { accountId: true, databaseId: true, apiToken: true },
          schemaSql: '-- Sudah aktif langsung pada binding env.DB Cloudflare D1.',
          wranglerToml: '-- Sudah terdeploy melalui wrangler.toml.',
          workerTs: '-- Sudah berjalan langsung di Cloudflare Workers.',
        });
      }

      return json({ error: 'Endpoint API tidak ditemukan.' }, 404);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Worker API error:', msg);
      if (/no such table/i.test(msg)) {
        return json(
          {
            error:
              'Tabel database Cloudflare D1 belum siap. Pastikan binding DB mengarah ke database kunjuganrumahpkm lalu deploy ulang Worker.',
          },
          500
        );
      }
      return json({ error: 'Terjadi kesalahan pada server Cloudflare Worker.' }, 500);
    }
  },
};
