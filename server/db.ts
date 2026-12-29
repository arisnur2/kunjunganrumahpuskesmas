import fs from 'fs';
import path from 'path';
import initSqlJs, { type Database as SqlJsDatabase } from 'sql.js';
import {
  PROGRAMS,
  VILLAGES,
  combineDusunRtRw,
  splitLegacyDusunRtRw,
  type ProgramCode,
  type VisitStatus,
} from '../src/shared/constants.ts';
import { getEnvAdminEmail, getEnvKaderUsername, getEnvPjUsername, hashPassword } from './auth.ts';

export type StorageMode = 'cloudflare-d1' | 'local-sqlite';

export interface QueryResult<T = Record<string, unknown>> {
  results: T[];
  meta?: {
    changes?: number;
    last_row_id?: number;
  };
}

interface CloudflareD1Response<T = Record<string, unknown>> {
  success: boolean;
  errors?: Array<{ code: number; message: string }>;
  result?: Array<{
    success: boolean;
    results: T[];
    meta?: {
      changes?: number;
      last_row_id?: number;
    };
  }>;
}

class DatabaseClient {
  private mode: StorageMode = 'local-sqlite';
  private sqlDb: SqlJsDatabase | null = null;
  private dbFilePath = path.resolve(process.cwd(), 'data', 'pkm_kebonagung.sqlite');
  private initPromise: Promise<void> | null = null;

  private get d1Config() {
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
    const databaseId = process.env.CLOUDFLARE_D1_DATABASE_ID?.trim();
    const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim();
    if (accountId && databaseId && apiToken) {
      return { accountId, databaseId, apiToken };
    }
    return null;
  }

  public getMode(): StorageMode {
    return this.d1Config ? 'cloudflare-d1' : 'local-sqlite';
  }

  public async init(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = this._initialize();
    return this.initPromise;
  }

  private async _initialize(): Promise<void> {
    if (this.d1Config) {
      this.mode = 'cloudflare-d1';
      await this.ensureSchemaD1();
      await this.seedIfEmpty();
      return;
    }

    this.mode = 'local-sqlite';
    const SQL = await initSqlJs();
    const dataDir = path.dirname(this.dbFilePath);
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }

    if (fs.existsSync(this.dbFilePath)) {
      const fileBuffer = fs.readFileSync(this.dbFilePath);
      this.sqlDb = new SQL.Database(fileBuffer);
    } else {
      this.sqlDb = new SQL.Database();
    }

    const schemaPath = path.resolve(process.cwd(), 'schema.sql');
    if (fs.existsSync(schemaPath)) {
      const schemaSql = fs.readFileSync(schemaPath, 'utf8');
      this.sqlDb.exec(schemaSql);
      this.persistLocal();
    }

    await this.migrateVisitsColumns();
    await this.seedIfEmpty();
  }

  private async migrateVisitsColumns(): Promise<void> {
    try {
      const info = await this.queryInternal<{ name: string }>(`PRAGMA table_info(visits)`);
      const cols = new Set(info.results.map((r) => String(r.name)));
      if (cols.size === 0) return;

      let altered = false;
      if (!cols.has('dusun')) {
        await this.executeInternal(`ALTER TABLE visits ADD COLUMN dusun TEXT DEFAULT ''`);
        altered = true;
      }
      if (!cols.has('rt_rw')) {
        await this.executeInternal(`ALTER TABLE visits ADD COLUMN rt_rw TEXT DEFAULT ''`);
        altered = true;
      }

      if (altered || cols.has('dusun_rt_rw')) {
        const legacy = await this.queryInternal<{ id: number; dusun_rt_rw: string }>(
          `SELECT id, dusun_rt_rw FROM visits WHERE (dusun IS NULL OR dusun = '') AND (rt_rw IS NULL OR rt_rw = '') AND dusun_rt_rw IS NOT NULL AND dusun_rt_rw != ''`
        );
        for (const row of legacy.results) {
          const parsed = splitLegacyDusunRtRw(row.dusun_rt_rw);
          if (parsed.dusun || parsed.rt_rw) {
            await this.executeInternal(
              `UPDATE visits SET dusun = ?, rt_rw = ? WHERE id = ?`,
              [parsed.dusun, parsed.rt_rw, row.id]
            );
          }
        }
      }
      await this.executeInternal(`CREATE TABLE IF NOT EXISTS visit_attachments (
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
      )`);
      await this.executeInternal(`CREATE INDEX IF NOT EXISTS idx_attachments_visit ON visit_attachments(visit_id)`);
    } catch (err) {
      console.error('Visits column migration warning:', err instanceof Error ? err.message : String(err));
    }
  }

  private persistLocal(): void {
    if (!this.sqlDb) return;
    const data = this.sqlDb.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(this.dbFilePath, buffer);
  }

  private async ensureSchemaD1(): Promise<void> {
    const schemaPath = path.resolve(process.cwd(), 'schema.sql');
    if (!fs.existsSync(schemaPath)) return;
    const raw = fs.readFileSync(schemaPath, 'utf8');
    // Execute statements individually to stay compatible with D1 REST API
    const statements = raw
      .split(';')
      .map((s) =>
        s
          .split('\n')
          .filter((line) => !line.trim().startsWith('--'))
          .join('\n')
          .trim()
      )
      .filter((s) => s.length > 0 && !s.toUpperCase().startsWith('PRAGMA'));

    for (const stmt of statements) {
      await this.runD1(stmt, []);
    }
  }

  private async runD1<T = Record<string, unknown>>(
    sql: string,
    params: unknown[]
  ): Promise<QueryResult<T>> {
    const cfg = this.d1Config;
    if (!cfg) {
      throw new Error('Konfigurasi Cloudflare D1 tidak ditemukan.');
    }

    const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfg.accountId)}/d1/database/${encodeURIComponent(cfg.databaseId)}/query`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sql,
        params: params.map((p) => (p === undefined ? null : p)),
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`Cloudflare D1 HTTP ${response.status}: ${errText.slice(0, 200)}`);
    }

    const payload = (await response.json()) as CloudflareD1Response<T>;
    if (!payload.success || !payload.result?.[0]?.success) {
      const msg = payload.errors?.[0]?.message || 'Query Cloudflare D1 gagal';
      throw new Error(msg);
    }

    return {
      results: payload.result[0].results ?? [],
      meta: payload.result[0].meta,
    };
  }

  public async testD1Connection(): Promise<{
    configured: boolean;
    missing: string[];
    ok: boolean;
    latencyMs?: number;
    visitsCount?: number;
    error?: string;
  }> {
    const missing: string[] = [];
    if (!process.env.CLOUDFLARE_ACCOUNT_ID?.trim()) missing.push('CLOUDFLARE_ACCOUNT_ID');
    if (!process.env.CLOUDFLARE_D1_DATABASE_ID?.trim()) missing.push('CLOUDFLARE_D1_DATABASE_ID');
    if (!process.env.CLOUDFLARE_API_TOKEN?.trim()) missing.push('CLOUDFLARE_API_TOKEN');

    if (missing.length > 0) {
      return {
        configured: false,
        missing,
        ok: false,
        error: `Variabel server belum lengkap: ${missing.join(', ')}`,
      };
    }

    const start = Date.now();
    try {
      await this.runD1('SELECT 1 as ok', []);
      let visitsCount = 0;
      try {
        const res = await this.runD1<{ cnt: number }>('SELECT COUNT(*) as cnt FROM visits', []);
        visitsCount = Number(res.results[0]?.cnt ?? 0);
      } catch {
        // Tabel visits mungkin belum dibuat di D1
      }
      return {
        configured: true,
        missing: [],
        ok: true,
        latencyMs: Date.now() - start,
        visitsCount,
      };
    } catch (err) {
      return {
        configured: true,
        missing: [],
        ok: false,
        latencyMs: Date.now() - start,
        error: err instanceof Error ? err.message : 'Gagal terhubung ke Cloudflare D1.',
      };
    }
  }

  public async query<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<QueryResult<T>> {
    await this.init();
    return this.queryInternal<T>(sql, params);
  }

  private async queryInternal<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<QueryResult<T>> {
    if (this.mode === 'cloudflare-d1') {
      return this.runD1<T>(sql, params);
    }

    if (!this.sqlDb) {
      throw new Error('Database SQLite lokal belum siap.');
    }

    const stmt = this.sqlDb.prepare(sql);
    const bindParams = params.map((p) => (p === undefined ? null : p)) as (string | number | null | Uint8Array)[];
    stmt.bind(bindParams);

    const results: T[] = [];
    while (stmt.step()) {
      results.push(stmt.getAsObject() as T);
    }
    stmt.free();

    return { results };
  }

  public async execute(sql: string, params: unknown[] = []): Promise<QueryResult> {
    await this.init();
    return this.executeInternal(sql, params);
  }

  private async executeInternal(sql: string, params: unknown[] = []): Promise<QueryResult> {
    if (this.mode === 'cloudflare-d1') {
      return this.runD1(sql, params);
    }

    if (!this.sqlDb) {
      throw new Error('Database SQLite lokal belum siap.');
    }

    const bindParams = params.map((p) => (p === undefined ? null : p)) as (string | number | null | Uint8Array)[];
    this.sqlDb.run(sql, bindParams);
    const changes = this.sqlDb.getRowsModified();

    let lastRowId = 0;
    const idRes = this.sqlDb.exec('SELECT last_insert_rowid() as id');
    if (idRes[0]?.values?.[0]?.[0] !== undefined) {
      lastRowId = Number(idRes[0].values[0][0]);
    }

    this.persistLocal();
    return {
      results: [],
      meta: {
        changes,
        last_row_id: lastRowId,
      },
    };
  }

  private async seedIfEmpty(): Promise<void> {
    // Pastikan akun Admin & Pemegang Program tersedia (password disimpan ter-hash scrypt + salt acak)
    const adminEmail = getEnvAdminEmail().toLowerCase();
    const adminExists = await this.queryInternal<{ id: number }>(
      'SELECT id FROM users WHERE email = ?',
      [adminEmail]
    );
    if (!adminExists.results[0]) {
      const initialAdminPass = process.env.ADMIN_PASSWORD?.trim() || 'pkmkba1234';
      const { hash, salt } = hashPassword(initialAdminPass);
      await this.executeInternal(
        `INSERT INTO users (email, name, role, jabatan, password_hash, password_salt)
         VALUES (?, ?, 'admin', 'Admin Tata Usaha Puskesmas', ?, ?)`,
        [adminEmail, 'Admin Puskesmas Kebonagung', hash, salt]
      );
    }

    const pjUser = getEnvPjUsername();
    const pjExists = await this.queryInternal<{ id: number }>(
      'SELECT id FROM users WHERE email = ?',
      [pjUser]
    );
    if (!pjExists.results[0]) {
      const initialPjPass = process.env.PJPROGRAM_PASSWORD?.trim() || 'pkmkba1234';
      const { hash, salt } = hashPassword(initialPjPass);
      await this.executeInternal(
        `INSERT INTO users (email, name, role, jabatan, password_hash, password_salt)
         VALUES (?, ?, 'petugas', 'Pemegang Program', ?, ?)`,
        [pjUser, 'Pemegang Program', hash, salt]
      );
    }

    const kaderUser = getEnvKaderUsername();
    const kaderExists = await this.queryInternal<{ id: number }>(
      'SELECT id FROM users WHERE email = ?',
      [kaderUser]
    );
    if (!kaderExists.results[0]) {
      const initialKaderPass = process.env.KADER_PASSWORD?.trim() || 'kader1234';
      const { hash, salt } = hashPassword(initialKaderPass);
      try {
        await this.executeInternal(
          `INSERT INTO users (email, name, role, jabatan, password_hash, password_salt)
           VALUES (?, ?, 'kader', 'Kader Kunjungan Rumah', ?, ?)`,
          [kaderUser, 'Kader Puskesmas Kebonagung', hash, salt]
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/CHECK constraint/i.test(msg)) {
          await this.executeInternal(
            `CREATE TABLE users_new (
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
            )`
          );
          await this.executeInternal(
            `INSERT INTO users_new (id, email, name, role, nip, jabatan, password_hash, password_salt, active, created_at)
             SELECT id, email, name, role, nip, jabatan, password_hash, password_salt, active, created_at FROM users`
          );
          await this.executeInternal(`DROP TABLE users`);
          await this.executeInternal(`ALTER TABLE users_new RENAME TO users`);
          await this.executeInternal(
            `INSERT OR IGNORE INTO users (email, name, role, jabatan, password_hash, password_salt)
             VALUES (?, ?, 'kader', 'Kader Kunjungan Rumah', ?, ?)`,
            [kaderUser, 'Kader Puskesmas Kebonagung', hash, salt]
          );
        } else {
          throw err;
        }
      }
    }

    const countRes = await this.queryInternal<{ cnt: number }>('SELECT COUNT(*) as cnt FROM visits');
    const existingVisits = Number(countRes.results[0]?.cnt ?? 0);

    const staffRes = await this.queryInternal<{ cnt: number }>('SELECT COUNT(*) as cnt FROM staff_directory');
    const existingStaff = Number(staffRes.results[0]?.cnt ?? 0);

    if (existingStaff === 0) {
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

      for (const s of initialStaff) {
        await this.executeInternal(
          `INSERT INTO staff_directory (name, nip, role_title, program_focus, village_area, phone)
           VALUES (?, ?, ?, ?, ?, ?)`,
          s
        );
      }
    }

    // Seed target bulanan bulan berjalan & bulan sebelumnya
    const now = new Date();
    const curYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevYm = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;

    const targetRes = await this.queryInternal<{ cnt: number }>(
      'SELECT COUNT(*) as cnt FROM program_targets WHERE year_month = ?',
      [curYm]
    );
    if (Number(targetRes.results[0]?.cnt ?? 0) === 0) {
      for (const prog of PROGRAMS) {
        await this.executeInternal(
          `INSERT OR IGNORE INTO program_targets (program_code, year_month, target_count) VALUES (?, ?, ?)`,
          [prog.code, curYm, prog.defaultTarget]
        );
        await this.executeInternal(
          `INSERT OR IGNORE INTO program_targets (program_code, year_month, target_count) VALUES (?, ?, ?)`,
          [prog.code, prevYm, prog.defaultTarget]
        );
      }
    }

    if (existingVisits > 0) return;

    // Seed contoh kunjungan yang realistis untuk Puskesmas Kebonagung Pacitan (bulan lalu & bulan berjalan)
    const maleNames = ['Slamet Riyadi', 'Suyanto', 'Bambang Hermawan', 'Suparman', 'Tugino', 'Wahyudi', 'Darmawan', 'Puryanto', 'Sugeng Hartono', 'Mulyono', 'Jumadi', 'Suroso', 'Rudi Hartanto', 'Karsono', 'Eko Prasetyo'];
    const femaleNames = ['Sri Wahyuni', 'Sumarni', 'Partini', 'Wijayanti', 'Sulastri', 'Ningsih Rahayu', 'Siti Aminah', 'Purwati', 'Tri Handayani', 'Dewi Lestari', 'Kustiningsih', 'Yuniarti', 'Endang Susilowati', 'Ngatinem', 'Rina Puspita'];
    const officerList = [
      'Bd. Siti Rahmawati, S.Tr.Keb',
      'Ns. Hendra Wijaya, S.Kep',
      'dr. Anisa Kusumawati',
      'Agus Prasetyo, A.Md.Kep',
      'Rina Marlina, A.Md.KL',
      'Dwi Santoso, S.KM',
      'Bd. Endah Purnamasari, A.Md.Keb',
      'Ns. Bambang Sutrisno, S.Kep',
    ];

    const findingsByProgram: Record<ProgramCode, string[]> = {
      kia: [
        'Tekanan darah 110/70 mmHg, Hb 11,4 g/dL, kondisi ibu & janin baik.',
        'LILA 22,5 cm (KEK ringan), diberikan PMT pemulihan dan konseling gizi.',
        'Tali pusat neonatus kering dan bersih, refleks isap ASI aktif.',
        'Ibu nifas KF2 kondisi baik, luka perineum sembuh, edukasi tanda bahaya.',
      ],
      imunisasi: [
        'Bayi telah menerima jadwal kejar DPT-HB-Hib lanjutan di Posyandu terdekat.',
        'Orang tua setuju hadir pada jadwal sweeping imunisasi berikutnya.',
        'Tidak ditemukan demam tinggi atau bengkak berat pasca vaksinasi MR.',
        'Verifikasi buku KIA selesai, status imunisasi dasar lengkap diperbarui.',
      ],
      ilp: [
        'Seluruh anggota keluarga sudah diskrining siklus hidup, KIS/BPJS aktif.',
        'Ditemukan 1 anggota keluarga perokok aktif, diberikan edukasi bahaya asap rokok.',
        'Keluarga telah memahami pola makan isi piringku dan aktivitas fisik rutin.',
        'Pemantauan pasca layanan rawat jalan, keluarga mematuhi anjuran dokter.',
      ],
      lansia: [
        'Lansia mandiri dalam aktivitas harian, tensi 135/85 mmHg, obat tersedia.',
        'Keterbatasan mobilitas sedang, keluarga dilatih pendampingan harian di rumah.',
        'Keluhan nyeri sendi ringan, dijadwalkan kontrol rutin ke Poli Lansia.',
        'Nafsu makan baik, edukasi hidrasi dan pencegahan jatuh di kamar mandi.',
      ],
      tb: [
        'Kontak erat serumah 3 orang, tidak ada batuk >2 minggu, tetap dipantau.',
        'Pasien rutin minum obat OAT minggu ke-6 melalui PMO keluarga.',
        'Ditemukan 1 suspek batuk berdahak 3 minggu, disiapkan pot sputum.',
        'Ventilasi kamar kurang memadai, edukasi membuka jendela tiap pagi.',
      ],
      p2: [
        'Pemeriksaan kontainer air bak mandi dan vas bunga bebas jentik nyamuk.',
        'Ditemukan jentik di tandon hujan belakang rumah, langsung dilakukan abatisasi.',
        'Kasus diare membaik, oralit dikonsumsi rutin, edukasi cuci tangan pakai sabun.',
        'Penyelidikan epidemiologi 20 rumah sekitar pasien DBD selesai dilaksanakan.',
      ],
      ptm: [
        'Tensi 150/90 mmHg, pasien diingatkan rutin minum amlodipine pagi hari.',
        'Gula darah sewaktu 162 mg/dL, kepatuhan diet rendah gula cukup baik.',
        'Pasca stroke dalam fase latihan gerak ringan bersama keluarga di rumah.',
        'Konseling berhenti merokok dan pemantauan lingkar perut dilakukan.',
      ],
      jiwa: [
        'Kondisi tenang dan kooperatif, minum obat jiwa teratur dibantu adik kandung.',
        'Tidak ada indikasi pemasungan, pasien sudah mulai berinteraksi dengan tetangga.',
        'Obat hampir habis, dijadwalkan pengambilan resep ulang di Puskesmas.',
        'Keluarga aktif mendukung kegiatan harian pasien di pekarangan rumah.',
      ],
      kesling: [
        'Jamban leher angsa berfungsi baik, sumber air dari Pamsimas terlindung.',
        'Saluran pembuangan air limbah rumah tangga masih terbuka, perlu perbaikan.',
        'Tempat sampah organik dan anorganik sudah terpilah di halaman rumah.',
        'Pencahayaan alami dan ventilasi ruang tidur memenuhi standar rumah sehat.',
      ],
      surveylens: [
        'Verifikasi laporan demam ruam dari kader, hasil tidak mengarah ke klaster KLB.',
        'Pelacakan kasus gigitan hewan penular rabies, koordinasi lintas sektor desa.',
        'Pencatatan kronologi gejala dan pengambilan data kontak erat selesai.',
        'Sinyal SKDR terverifikasi aman, pemantauan lanjutan dilakukan 7 hari.',
      ],
    };

    const actionsByProgram: Record<ProgramCode, string[]> = {
      kia: ['Edukasi gizi seimbang & tablet tambah darah', 'Pemantauan ulang 1 minggu ke depan', 'Rujukan konsultasi dokter SpOG / Puskesmas'],
      imunisasi: ['Penjadwalan ulang ke Posyandu / Puskesmas', 'Pemberian edukasi manfaat imunisasi lengkap', 'Observasi suhu tubuh 2x24 jam'],
      ilp: ['Pendataan lengkap ke buku register ILP', 'Konseling PHBS dan aktivasi JKN', 'Kunjungan lanjutan bulan depan'],
      lansia: ['Pemantauan tensi & edukasi diet rendah garam', 'Koordinasi kader lansia desa', 'Rujuk evaluasi obat ke Poli Lansia'],
      tb: ['Pemberian pot dahak & edukasi etika batuk', 'Penguatan komitmen PMO keluarga', 'Koordinasi uji TCM di Puskesmas'],
      p2: ['Abatisasi & PSN 3M Plus bersama warga', 'Distribusi oralit & zink untuk rumah tangga', 'Laporan hasil PE ke koordinator P2P'],
      ptm: ['Pengukuran tensi/GDS & edukasi diet', 'Penyesuaian jadwal ambil obat PRB', 'Rujukan pemeriksaan EKG / laboratorium'],
      jiwa: ['Penguatan dukungan keluarga & jadwal obat', 'Pencatatan perkembangan klinis keswa', 'Rujukan kontrol psikiatri / rawat jalan'],
      kesling: ['Edukasi sanitasi dasar & SPAL tertutup', 'Usulan stimulan jamban sehat ke desa', 'Pemasangan stiker rumah sehat STBM'],
      surveylens: ['Pelaporan verifikasi sinyal pada SKDR', 'Koordinasi perangkat desa & bidan desa', 'Pengambilan spesimen laboratorium sesuai SOP'],
    };

    const makeExtra = (prog: ProgramCode, seed: number): string => {
      const def = PROGRAMS.find((p) => p.code === prog);
      if (!def) return '{}';
      const extra: Record<string, string> = {};
      def.extraFields.forEach((f, idx) => {
        if (f.type === 'select' && f.options?.length) {
          extra[f.key] = f.options[(seed + idx) % f.options.length];
        } else if (f.type === 'number') {
          extra[f.key] = String(2 + ((seed + idx) % 5));
        } else if (f.key.includes('tensi')) {
          extra[f.key] = `${115 + (seed % 45)}/${72 + (seed % 20)}`;
        } else if (f.key.includes('gula')) {
          extra[f.key] = String(105 + (seed % 110));
        } else {
          extra[f.key] = '-';
        }
      });
      return JSON.stringify(extra);
    };

    // Deterministic pseudo-random generator
    let rng = 20260417;
    const rand = () => {
      rng = (rng * 1664525 + 1013904223) % 4294967296;
      return rng / 4294967296;
    };

    const insertVisit = async (
      visitDate: string,
      progIdx: number,
      villageIdx: number,
      seed: number
    ) => {
      const prog = PROGRAMS[progIdx];
      const village = VILLAGES[villageIdx];
      const isFemale = prog.code === 'kia' ? true : rand() > 0.45;
      const patientName = isFemale
        ? femaleNames[Math.floor(rand() * femaleNames.length)]
        : maleNames[Math.floor(rand() * maleNames.length)];
      const gender = isFemale ? 'P' : 'L';
      const age =
        prog.code === 'imunisasi'
          ? 1 + Math.floor(rand() * 5)
          : prog.code === 'lansia'
            ? 60 + Math.floor(rand() * 24)
            : prog.code === 'kia'
              ? 21 + Math.floor(rand() * 17)
              : 18 + Math.floor(rand() * 50);

      const dusunNo = 1 + Math.floor(rand() * 4);
      const rt = String(1 + Math.floor(rand() * 6)).padStart(2, '0');
      const rw = String(1 + Math.floor(rand() * 3)).padStart(2, '0');
      const nikTail = String(1000 + Math.floor(rand() * 8999));
      const nik = `350105${String(10 + (seed % 18))}${String(1 + (seed % 12)).padStart(2, '0')}${String(65 + (seed % 30))}${nikTail}`;
      const phone = `08${12 + (seed % 7)}${String(10000000 + Math.floor(rand() * 89999999)).slice(0, 8)}`;

      const statusRoll = rand();
      const status: VisitStatus =
        statusRoll < 0.72 ? 'selesai' : statusRoll < 0.91 ? 'tindak_lanjut' : 'rujukan';
      const verified = rand() < 0.65 ? 1 : 0;

      const catList = prog.categories;
      const category = catList[Math.floor(rand() * catList.length)];
      const findings = findingsByProgram[prog.code][Math.floor(rand() * findingsByProgram[prog.code].length)];
      const actionTaken = actionsByProgram[prog.code][status === 'rujukan' ? 2 : status === 'tindak_lanjut' ? 1 : 0];
      const officerName = officerList[(progIdx + villageIdx) % officerList.length];

      const dusunVal = `Dusun ${dusunNo}`;
      const rtRwVal = `RT ${rt}/RW ${rw}`;
      await this.executeInternal(
        `INSERT INTO visits (
          visit_date, program_code, village, dusun, rt_rw, dusun_rt_rw, patient_name, nik, gender, age, phone,
          officer_name, category, findings, action_taken, status, verified, verified_by, verified_at, extra_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          visitDate,
          prog.code,
          village,
          dusunVal,
          rtRwVal,
          combineDusunRtRw(dusunVal, rtRwVal),
          patientName,
          nik,
          gender,
          age,
          phone,
          officerName,
          category,
          findings,
          actionTaken,
          status,
          verified,
          verified ? 'Admin Puskesmas Kebonagung' : '',
          verified ? `${visitDate} 15:30:00` : null,
          makeExtra(prog.code, seed),
        ]
      );
    };

    const todayDay = Math.max(now.getDate(), 1);
    const prevDaysCount = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
    let seq = 1;

    // Seed bulan sebelumnya (~125 kunjungan)
    for (let d = 1; d <= prevDaysCount; d++) {
      const dateStr = `${prevYm}-${String(d).padStart(2, '0')}`;
      const visitsToday = 2 + Math.floor(rand() * 5);
      for (let i = 0; i < visitsToday; i++) {
        await insertVisit(
          dateStr,
          Math.floor(rand() * PROGRAMS.length),
          Math.floor(rand() * VILLAGES.length),
          seq++
        );
      }
    }

    // Seed bulan berjalan hingga hari ini (~140+ kunjungan agar grafik tren harian sangat informatif)
    for (let d = 1; d <= todayDay; d++) {
      const dateStr = `${curYm}-${String(d).padStart(2, '0')}`;
      const baseCount = d % 7 === 0 ? 2 : 4 + Math.floor(rand() * 6);
      for (let i = 0; i < baseCount; i++) {
        const progIdx = Math.floor(rand() * PROGRAMS.length);
        const villageIdx = Math.floor(rand() * VILLAGES.length);
        await insertVisit(dateStr, progIdx, villageIdx, seq++);
      }
    }

    await this.executeInternal(
      `INSERT OR IGNORE INTO app_settings (key, value) VALUES ('puskesmas_name', 'UPT Puskesmas Kebonagung')`
    );
    await this.executeInternal(
      `INSERT OR IGNORE INTO app_settings (key, value) VALUES ('kepala_puskesmas', 'dr. H. Slamet Widodo')`
    );
    await this.executeInternal(
      `INSERT OR IGNORE INTO app_settings (key, value) VALUES ('nip_kepala', '19760512 200501 1 009')`
    );
    await this.executeInternal(
      `INSERT OR IGNORE INTO app_settings (key, value) VALUES ('alamat', 'Jl. Raya Pacitan–Lorok Km. 12, Kebonagung, Pacitan, Jawa Timur 63561')`
    );
  }
}

export const db = new DatabaseClient();
