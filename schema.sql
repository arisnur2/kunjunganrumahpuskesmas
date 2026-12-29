-- Skema Database Cloudflare D1 (SQLite)
-- Aplikasi: Kunjungan Rumah Puskesmas Kebonagung Pacitan
-- Jalankan di Cloudflare D1:
--   npx wrangler d1 execute kunjuganrumahpkm --remote --file=./schema.sql

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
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
);

CREATE TABLE IF NOT EXISTS staff_directory (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  nip TEXT DEFAULT '',
  role_title TEXT NOT NULL,
  program_focus TEXT NOT NULL DEFAULT 'semua',
  village_area TEXT NOT NULL DEFAULT 'Semua Desa',
  phone TEXT DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS program_targets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  program_code TEXT NOT NULL,
  year_month TEXT NOT NULL, -- Format: YYYY-MM
  target_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(program_code, year_month)
);

CREATE TABLE IF NOT EXISTS visits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  visit_date TEXT NOT NULL,         -- Format: YYYY-MM-DD
  program_code TEXT NOT NULL,       -- kia, imunisasi, ilp, lansia, tb, p2, ptm, jiwa, kesling, surveylens
  village TEXT NOT NULL,            -- 12 desa wilayah kerja Puskesmas Kebonagung, Pacitan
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
  extra_json TEXT NOT NULL DEFAULT '{}', -- Kolom spesifik tiap program dalam format JSON
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_email TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT DEFAULT '',
  summary TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS visit_attachments (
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
);

CREATE INDEX IF NOT EXISTS idx_visits_date ON visits(visit_date);
CREATE INDEX IF NOT EXISTS idx_visits_program ON visits(program_code);
CREATE INDEX IF NOT EXISTS idx_visits_village ON visits(village);
CREATE INDEX IF NOT EXISTS idx_visits_status ON visits(status);
CREATE INDEX IF NOT EXISTS idx_visits_prog_date ON visits(program_code, visit_date);
CREATE INDEX IF NOT EXISTS idx_targets_month ON program_targets(year_month);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_attachments_visit ON visit_attachments(visit_id);
