export type BuiltinProgramCode =
  | 'kia'
  | 'imunisasi'
  | 'ilp'
  | 'lansia'
  | 'tb'
  | 'p2'
  | 'ptm'
  | 'jiwa'
  | 'kesling'
  | 'surveylens';

export type ProgramCode = string;

export type VisitStatus = 'selesai' | 'tindak_lanjut' | 'rujukan';
export type Gender = 'L' | 'P';

export interface ProgramExtraField {
  key: string;
  label: string;
  type: 'text' | 'select' | 'number';
  options?: string[];
  placeholder?: string;
}

export interface ProgramDef {
  code: ProgramCode;
  name: string;
  shortName: string;
  cluster: string;
  description: string;
  chartColor: string;
  defaultTarget: number;
  categories: string[];
  extraFields: ProgramExtraField[];
  isCustom?: boolean;
  active?: boolean;
}

export type CustomMenuType = 'halaman' | 'tautan' | 'program_filter';
export type CustomMenuIconKey =
  | 'file'
  | 'book'
  | 'megaphone'
  | 'link'
  | 'clipboard'
  | 'folder'
  | 'activity'
  | 'map';

export interface CustomMenuItem {
  id: string;
  label: string;
  icon: CustomMenuIconKey;
  menu_type: CustomMenuType;
  target: string; // URL https://..., atau program_code untuk program_filter
  content: string; // Konten halaman panduan/informasi untuk menu_type === 'halaman'
  allowed_roles: string; // 'admin,petugas' | 'admin,petugas,kader' | 'admin'
  sort_order: number;
  active: boolean;
}

export interface CustomCriteriaGroup {
  key: string;
  label: string;
  scope: string; // 'semua' atau kode program tertentu
  options: string[];
  required?: boolean;
  active: boolean;
}

export interface AppConfigPayload {
  programs: ProgramDef[];
  customMenus: CustomMenuItem[];
  customCriteria: CustomCriteriaGroup[];
  settings: Record<string, string>;
}

export const TB_SCREENING_FIELDS: ProgramExtraField[] = [
  {
    key: 'skrining_tb',
    label: 'Skrining TB',
    type: 'select',
    options: [
      'Tidak Dilakukan',
      'Dilakukan — Negatif / Tidak Bergejala',
      'Dilakukan — Terduga TB',
    ],
  },
  {
    key: 'sampel_tcm',
    label: 'Sampel TCM',
    type: 'select',
    options: [
      'Tidak Diambil',
      'Diambil / Dikirim TCM',
      'Menunggu Hasil',
      'Hasil Negatif (MTB Not Detected)',
      'Hasil Positif (MTB Detected)',
    ],
  },
];

export const TTV_FIELDS: Array<{
  key: string;
  label: string;
  unit: string;
  placeholder: string;
  inputMode?: 'text' | 'numeric' | 'decimal';
}> = [
  { key: 'ttv_tensi', label: 'Tensi', unit: 'mmHg', placeholder: 'Contoh: 120/80', inputMode: 'text' },
  { key: 'ttv_nadi', label: 'Nadi', unit: 'x/mnt', placeholder: 'Contoh: 80', inputMode: 'numeric' },
  { key: 'ttv_suhu', label: 'Suhu', unit: '°C', placeholder: 'Contoh: 36.5', inputMode: 'decimal' },
  { key: 'ttv_tb', label: 'TB (Tinggi Badan)', unit: 'cm', placeholder: 'Contoh: 160', inputMode: 'decimal' },
  { key: 'ttv_bb', label: 'BB (Berat Badan)', unit: 'kg', placeholder: 'Contoh: 60', inputMode: 'decimal' },
  { key: 'ttv_lp', label: 'LP (Lingkar Perut)', unit: 'cm', placeholder: 'Contoh: 82', inputMode: 'decimal' },
];

export function calculateBmi(
  tbCmRaw: string | undefined,
  bbKgRaw: string | undefined
): { value: number; category: string } | null {
  const tb = Number(String(tbCmRaw ?? '').replace(',', '.').trim());
  const bb = Number(String(bbKgRaw ?? '').replace(',', '.').trim());
  if (!Number.isFinite(tb) || !Number.isFinite(bb) || tb < 30 || tb > 250 || bb < 1 || bb > 300) {
    return null;
  }
  const m = tb / 100;
  const bmi = bb / (m * m);
  if (!Number.isFinite(bmi)) return null;
  const rounded = Math.round(bmi * 10) / 10;
  const category =
    rounded < 18.5
      ? 'Kurus'
      : rounded < 25
        ? 'Normal'
        : rounded < 27
          ? 'Gemuk Ringan'
          : 'Obesitas';
  return { value: rounded, category };
}

export const PROGRAMS: ProgramDef[] = [
  {
    code: 'kia',
    name: 'Kunjungan KIA',
    shortName: 'KIA',
    cluster: 'Klaster 2 · Ibu & Anak',
    description: 'Pemantauan ibu hamil risiko tinggi, ibu nifas, neonatus, balita, dan pemanfaatan buku KIA.',
    chartColor: '#0F766E',
    defaultTarget: 45,
    categories: ['Ibu Hamil', 'Ibu Hamil Resti', 'Ibu Nifas', 'Neonatus (0-28 hr)', 'Balita / Gizi', 'KF / KN'],
    extraFields: [
      { key: 'sasaran_kia', label: 'Status Sasaran', type: 'select', options: ['Trimester I', 'Trimester II', 'Trimester III', 'Nifas (KF)', 'Neonatus (KN)', 'Balita'] },
      { key: 'buku_kia', label: 'Buku KIA', type: 'select', options: ['Ada & Terisi', 'Ada Belum Terisi', 'Tidak Ada'] },
      { key: 'tanda_bahaya', label: 'Tanda Bahaya', type: 'select', options: ['Tidak Ada', 'Anemia / LILA Rendah', 'Hipertensi / Preeklampsia', 'Perdarahan', 'BBLR / Kuning', 'Lainnya'] },
    ],
  },
  {
    code: 'imunisasi',
    name: 'Kunjungan Imunisasi',
    shortName: 'Imunisasi',
    cluster: 'Klaster 2 · Pencegahan',
    description: 'Sweeping drop-out imunisasi dasar lengkap, kejar antigen, serta pemantauan pasca imunisasi (KIPI).',
    chartColor: '#0284C7',
    defaultTarget: 35,
    categories: ['Sweeping DO', 'Imunisasi Kejar', 'Pemantauan KIPI', 'Edukasi Imunisasi', 'Validasi Data'],
    extraFields: [
      { key: 'antigen', label: 'Jenis Antigen', type: 'select', options: ['HB0 / BCG', 'DPT-HB-Hib', 'Polio / IPV', 'Campak-Rubella (MR)', 'PCV / Rotavirus', 'BIAS / Lainnya'] },
      { key: 'status_idl', label: 'Status IDL', type: 'select', options: ['Lengkap', 'Belum Lengkap', 'Drop Out', 'Menolak'] },
      { key: 'keluhan_kipi', label: 'Keluhan KIPI', type: 'select', options: ['Tidak Ada', 'Demam Ringan', 'Bengkak Lokal', 'Perlu Observasi'] },
    ],
  },
  {
    code: 'ilp',
    name: 'Kunjungan ILP',
    shortName: 'ILP',
    cluster: 'Lintas Klaster · Siklus Hidup',
    description: 'Kunjungan rumah Integrasi Layanan Primer oleh kader dan nakes mencakup seluruh anggota keluarga.',
    chartColor: '#0D9488',
    defaultTarget: 55,
    categories: ['Pendataan Siklus Hidup', 'Kepatuhan Kontrol', 'Edukasi PHBS', 'Kunjungan Pasca Layanan', 'Pemantauan Ibu & Anak'],
    extraFields: [
      { key: 'jumlah_art', label: 'Jumlah Anggota Keluarga', type: 'number', placeholder: 'Contoh: 4' },
      { key: 'kepesertaan_jkn', label: 'Kepesertaan JKN/BPJS', type: 'select', options: ['Semua Aktif', 'Sebagian Aktif', 'Tidak Ada / Nonaktif'] },
      { key: 'kelengkapan_kk', label: 'Kelengkapan Skrining Keluarga', type: 'select', options: ['Lengkap', 'Belum Lengkap', 'Dijadwalkan Ulang'] },
    ],
  },
  {
    code: 'lansia',
    name: 'Kunjungan Lansia',
    shortName: 'Lansia',
    cluster: 'Klaster 3 · Dewasa & Lansia',
    description: 'Pemantauan lansia risiko tinggi, penilaian kemandirian (AKS), serta kepatuhan pengobatan penyakit kronis.',
    chartColor: '#4F46E5',
    defaultTarget: 40,
    categories: ['Lansia Resti', 'Lansia Terlantar / Homecare', 'Evaluasi AKS', 'Kontrol Kronis', 'Edukasi Gizi Lansia'],
    extraFields: [
      { key: 'tingkat_kemandirian', label: 'Tingkat Kemandirian (AKS)', type: 'select', options: ['Mandiri (A)', 'Ketergantungan Ringan (B)', 'Ketergantungan Sedang (C)', 'Ketergantungan Berat (D)'] },
      { key: 'tensi', label: 'Tekanan Darah (mmHg)', type: 'text', placeholder: 'Contoh: 130/80' },
      { key: 'pendamping_keluarga', label: 'Pendamping Keluarga', type: 'select', options: ['Ada & Aktif', 'Kurang Aktif', 'Tinggal Sendiri'] },
    ],
  },
  {
    code: 'tb',
    name: 'Kunjungan TB',
    shortName: 'TB',
    cluster: 'Klaster 4 · Penyakit Menular',
    description: 'Investigasi kontak erat pasien TBC, pemantauan minum obat (PMO), skrining TB, serta pengambilan sampel dahak/TCM.',
    chartColor: '#DC2626',
    defaultTarget: 28,
    categories: ['Investigasi Kontak', 'Pemantauan Minum Obat (PMO)', 'Suspek / Terduga TB', 'Skrining TB', 'Sampel TCM', 'Mangkrak / LTFU', 'Edukasi Etika Batuk'],
    extraFields: [
      { key: 'status_pengobatan', label: 'Status Pasien TB', type: 'select', options: ['Kontak Erat', 'Terduga / Suspek', 'Pengobatan Tahap Awal', 'Pengobatan Lanjutan', 'Sembuh / Lengkap'] },
      { key: 'jumlah_kontak', label: 'Jumlah Kontak Diperiksa', type: 'number', placeholder: 'Contoh: 3' },
      { key: 'status_pmo', label: 'Peran PMO', type: 'select', options: ['Aktif Memantau', 'Perlu Pembinaan', 'Tidak Ada PMO'] },
      ...TB_SCREENING_FIELDS,
    ],
  },
  {
    code: 'p2',
    name: 'Kunjungan P2',
    shortName: 'P2',
    cluster: 'Klaster 4 · P2P',
    description: 'Penyelidikan epidemiologi penyakit menular (DBD, Diare, Kusta, Rabies, Malaria, Leptospirosis, TB, Pneumonia, Campak) dan pemberantasan sarang nyamuk.',
    chartColor: '#EA580C',
    defaultTarget: 32,
    categories: ['PE DBD / Chikungunya', 'PSN 3M Plus', 'Kasus Diare / Tifoid', 'Pemantauan Kusta', 'Kasus GHPR / Rabies', 'PE Leptospirosis', 'TB', 'Pneumonia', 'Pneumonia Balita', 'Campak'],
    extraFields: [
      { key: 'jenis_penyakit', label: 'Jenis Kasus P2', type: 'select', options: ['DBD', 'Chikungunya', 'Diare', 'Kusta', 'Rabies / GHPR', 'Leptospirosis', 'TB', 'Pneumonia', 'Pneumonia Balita', 'Campak', 'Lainnya'] },
      { key: 'status_jentik', label: 'Pemeriksaan Jentik', type: 'select', options: ['Bebas Jentik', 'Ada Jentik (ABJ <95%)', 'Tidak Diperiksa'] },
      { key: 'tindakan_lingkungan', label: 'Tindakan Lingkungan', type: 'select', options: ['Abatisasi / Larvasida', 'PSN Serentak', 'Edukasi Oralit/CTPS', 'Usulan Fogging', 'Observasi Hewan'] },
    ],
  },
  {
    code: 'ptm',
    name: 'Kunjungan PTM',
    shortName: 'PTM',
    cluster: 'Klaster 3 · Penyakit Tidak Menular',
    description: 'Kontrol hipertensi, diabetes melitus, faktor risiko merokok, obesitas, dan kepatuhan konsumsi obat rutin.',
    chartColor: '#7C3AED',
    defaultTarget: 42,
    categories: ['Hipertensi', 'Diabetes Melitus', 'Pasca Stroke / Jantung', 'Skrining Obesitas', 'Konseling Berhenti Merokok'],
    extraFields: [
      { key: 'tensi_ptm', label: 'Tekanan Darah (mmHg)', type: 'text', placeholder: 'Contoh: 145/90' },
      { key: 'gula_darah', label: 'Gula Darah Sewaktu (mg/dL)', type: 'text', placeholder: 'Contoh: 168' },
      { key: 'kepatuhan_obat', label: 'Kepatuhan Obat Rutin', type: 'select', options: ['Rutin', 'Kadang Lupa', 'Putus Obat', 'Belum Berobat'] },
    ],
  },
  {
    code: 'jiwa',
    name: 'Kunjungan Jiwa',
    shortName: 'Jiwa',
    cluster: 'Klaster 3 · Keswa',
    description: 'Pendampingan ODGJ berat, pemantauan minum obat, pencegahan pemasungan, dan dukungan psikososial keluarga.',
    chartColor: '#9333EA',
    defaultTarget: 20,
    categories: ['Kontrol ODGJ Berat', 'Pemantauan Obat Jiwa', 'Deteksi Depresi / Cemas', 'Pencegahan Pasung', 'Kunjungan Pasca Rawat'],
    extraFields: [
      { key: 'kepatuhan_obat_jiwa', label: 'Status Minum Obat', type: 'select', options: ['Teratur', 'Tidak Teratur', 'Putus Obat', 'Menolak Obat'] },
      { key: 'kondisi_pasung', label: 'Kondisi Keamanan / Pasung', type: 'select', options: ['Bebas / Aman', 'Restriksi Ringan', 'Risiko Pasung', 'Ditemukan Pasung'] },
      { key: 'dukungan_keluarga', label: 'Dukungan Keluarga', type: 'select', options: ['Sangat Mendukung', 'Cukup', 'Kurang', 'Tidak Ada'] },
    ],
  },
  {
    code: 'kesling',
    name: 'Kunjungan Kesling',
    shortName: 'Kesling',
    cluster: 'Klaster 4 · Lingkungan',
    description: 'Inspeksi sanitasi rumah sehat, akses air minum aman, jamban sehat, pengelolaan sampah, dan SPAL (STBM).',
    chartColor: '#15803D',
    defaultTarget: 35,
    categories: ['Inspeksi Rumah Sehat', 'STBM / Jamban Sehat', 'Kualitas Air Minum', 'Pengelolaan Sampah', 'Saluran SPAL'],
    extraFields: [
      { key: 'akses_jamban', label: 'Kepemilikan Jamban', type: 'select', options: ['Jamban Sehat Sendiri', 'Sharing / Numpang', 'Belum Layak', 'Tidak Ada'] },
      { key: 'sumber_air', label: 'Sumber Air Minum', type: 'select', options: ['PDAM / Pamsimas', 'Sumur Terlindung', 'Sumur Terbuka', 'Mata Air / Lainnya'] },
      { key: 'kondisi_rumah', label: 'Penilaian Rumah Sehat', type: 'select', options: ['Memenuhi Syarat', 'Perlu Perbaikan Ringan', 'Tidak Memenuhi Syarat'] },
    ],
  },
  {
    code: 'surveylens',
    name: 'Kunjungan Surveylens',
    shortName: 'Surveylens',
    cluster: 'Lintas Klaster · SKDR',
    description: 'Verifikasi rumor/sinyal SKDR, penyelidikan KLB, surveilans AFP, campak-rubella, dan PD3I lainnya.',
    chartColor: '#B45309',
    defaultTarget: 18,
    categories: ['Verifikasi Sinyal SKDR', 'Penyelidikan KLB', 'Surveilans PD3I (Campak/Difteri)', 'Pelacakan AFP', 'Pemantauan Kematian Ibu/Bayi'],
    extraFields: [
      { key: 'sumber_sinyal', label: 'Sumber Sinyal', type: 'select', options: ['Laporan SKDR', 'Laporan Desa/Kader', 'Rumah Sakit / Klinik', 'Media / Masyarakat', 'Temuan Rutin'] },
      { key: 'kategori_alert', label: 'Tingkat Kewaspadaan', type: 'select', options: ['Normal / Observasi', 'Alert SKDR', 'Berpotensi KLB', 'KLB Terkonfirmasi'] },
      { key: 'pengambilan_spesimen', label: 'Pengambilan Spesimen', type: 'select', options: ['Tidak Diperlukan', 'Sudah Diambil', 'Dijadwalkan', 'Ditolak'] },
    ],
  },
];

export const PROGRAM_MAP: Record<ProgramCode, ProgramDef> = PROGRAMS.reduce(
  (acc, item) => {
    acc[item.code] = item;
    return acc;
  },
  {} as Record<ProgramCode, ProgramDef>
);

export const PROGRAM_CODES: ProgramCode[] = PROGRAMS.map((p) => p.code);

// 12 Desa wilayah kerja UPT Puskesmas Kebonagung, Kecamatan Kebonagung, Kabupaten Pacitan, Jawa Timur
export const VILLAGES: string[] = [
  'Plumbungan',
  'Karangnongko',
  'Karanganyar',
  'Kalipelus',
  'Katipugal',
  'Klesem',
  'Sidomulyo',
  'Mantren',
  'Gawang',
  'Kebonagung',
  'Banjarjo',
  'Purwoasri',
];

export interface GeoPoint {
  lat: number;
  lng: number;
}

export const PUSKESMAS_CENTER = {
  name: 'UPT Puskesmas Kebonagung',
  address: 'Jl. Raya Kebonagung No. 5, Dsn. Krajan / Bolo, Kebonagung, Pacitan 63561',
  lat: -8.220974,
  lng: 111.1581,
};

// Koordinat wilayah 12 desa binaan Puskesmas Kebonagung (sumber: OSM / Kemendikdasmen / Wikipedia / Maptons)
export const VILLAGE_COORDS: Record<string, GeoPoint> = {
  Plumbungan: { lat: -8.236507, lng: 111.127607 },
  Karangnongko: { lat: -8.236531, lng: 111.138915 },
  Karanganyar: { lat: -8.22978, lng: 111.1633 },
  Kalipelus: { lat: -8.247928, lng: 111.149211 },
  Katipugal: { lat: -8.245795, lng: 111.157809 },
  Klesem: { lat: -8.2476, lng: 111.1745 },
  Sidomulyo: { lat: -8.2519, lng: 111.19407 },
  Mantren: { lat: -8.229, lng: 111.195 },
  Gawang: { lat: -8.191583, lng: 111.183389 },
  Kebonagung: { lat: -8.22047, lng: 111.157938 },
  Banjarjo: { lat: -8.2123, lng: 111.156 },
  Purwoasri: { lat: -8.214309, lng: 111.14976 },
};

export const STATUS_META: Record<VisitStatus, { label: string; color: string; bg: string }> = {
  selesai: { label: 'Selesai', color: '#15803D', bg: '#ECF7F0' },
  tindak_lanjut: { label: 'Perlu Tindak Lanjut', color: '#B45309', bg: '#FEF6E7' },
  rujukan: { label: 'Rujukan Puskesmas', color: '#BE123C', bg: '#FDEEEF' },
};

export interface VisitRecord {
  id: number;
  visit_date: string;
  program_code: ProgramCode;
  village: string;
  dusun: string;
  rt_rw: string;
  dusun_rt_rw: string;
  patient_name: string;
  nik: string;
  gender: Gender;
  age: number | null;
  phone: string;
  officer_name: string;
  category: string;
  findings: string;
  action_taken: string;
  status: VisitStatus;
  verified: number;
  verified_by: string;
  verified_at: string | null;
  extra_json: string;
  created_at: string;
  updated_at: string;
}

export interface StaffMember {
  id: number;
  name: string;
  nip: string;
  role_title: string;
  program_focus: string;
  village_area: string;
  phone: string;
  active: number;
  created_at: string;
}

export interface AuditLogEntry {
  id: number;
  actor_email: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  summary: string;
  created_at: string;
}

export interface MonthlySummaryResponse {
  yearMonth: string;
  daysInMonth: number;
  storageMode: 'cloudflare-d1' | 'local-sqlite';
  totalVisits: number;
  previousMonthTotal: number;
  totalTarget: number;
  achievementPct: number;
  verifiedCount: number;
  statusCounts: {
    selesai: number;
    tindak_lanjut: number;
    rujukan: number;
  };
  villagesCovered: number;
  totalVillages: number;
  programSummary: Array<{
    code: ProgramCode;
    name: string;
    shortName: string;
    chartColor: string;
    count: number;
    target: number;
    achievementPct: number;
    selesai: number;
    tindak_lanjut: number;
    rujukan: number;
    verified: number;
  }>;
  dailyTrend: Array<{
    day: number;
    date: string;
    total: number;
    selesai: number;
    tindak_lanjut: number;
    rujukan: number;
    [programCode: string]: string | number;
  }>;
  villageSummary: Array<{
    village: string;
    total: number;
    selesai: number;
    tindak_lanjut: number;
    rujukan: number;
    byProgram: Record<ProgramCode, number>;
  }>;
}

export const MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function formatYearMonthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return ym;
  return `${MONTHS_ID[m - 1]} ${y}`;
}

export function formatDateId(dateStr: string): string {
  if (!dateStr) return '-';
  const parts = dateStr.split('T')[0].split('-').map(Number);
  if (parts.length !== 3) return dateStr;
  const [y, m, d] = parts;
  if (!y || !m || !d) return dateStr;
  return `${d} ${MONTHS_ID[m - 1]?.slice(0, 3) ?? m} ${y}`;
}

export function getCurrentYearMonth(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function safeParseExtra(raw: string | undefined | null): Record<string, string> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed)) {
        out[String(k)] = v == null ? '' : String(v);
      }
      return out;
    }
    return {};
  } catch {
    return {};
  }
}

export function maskNik(nik: string | undefined | null): string {
  if (!nik) return '-';
  const clean = nik.replace(/\D/g, '');
  if (clean.length < 8) return clean || '-';
  return `${clean.slice(0, 4)}••••••••${clean.slice(-4)}`;
}

export function sanitizeExcelCell(val: unknown): string | number {
  if (typeof val === 'number') return val;
  const str = String(val ?? '');
  if (str.length > 0 && ['=', '+', '-', '@', '\t', '\r'].includes(str[0])) {
    return `'${str}`;
  }
  return str;
}

export function splitLegacyDusunRtRw(raw: string | undefined | null): { dusun: string; rt_rw: string } {
  const clean = String(raw ?? '').trim();
  if (!clean) return { dusun: '', rt_rw: '' };

  // Format seperti "Dusun 2 · RT 03/RW 01" atau "Dusun Krajan · RT 02 / RW 01"
  const sepMatch = clean.split(/\s*[·|,;]\s*/);
  if (sepMatch.length >= 2) {
    return {
      dusun: sepMatch[0].trim(),
      rt_rw: sepMatch.slice(1).join(' ').trim(),
    };
  }

  // Format seperti "Krajan RT 02 / RW 01" atau "Bolo RT 01/RW 02"
  const rtIdx = clean.search(/\bRT\b/i);
  if (rtIdx > 0) {
    return {
      dusun: clean.slice(0, rtIdx).trim(),
      rt_rw: clean.slice(rtIdx).trim(),
    };
  }
  if (rtIdx === 0) {
    return { dusun: '', rt_rw: clean };
  }
  return { dusun: clean, rt_rw: '' };
}

export function combineDusunRtRw(dusun: string | undefined | null, rtRw: string | undefined | null): string {
  const d = String(dusun ?? '').trim();
  const r = String(rtRw ?? '').trim();
  if (d && r) return `${d} · ${r}`;
  return d || r || '';
}

export function slugifyKey(raw: string): string {
  return String(raw ?? '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

export function isSafeExternalUrl(raw: string | undefined | null): boolean {
  const s = String(raw ?? '').trim();
  if (!s) return false;
  try {
    const parsed = new URL(s);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function safeParseJsonArray<T>(raw: string | undefined | null): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export function mergePrograms(customOrOverrides: ProgramDef[] | undefined | null): ProgramDef[] {
  const list = Array.isArray(customOrOverrides) ? customOrOverrides : [];
  const byCode = new Map<string, ProgramDef>();
  for (const item of list) {
    if (item && typeof item.code === 'string' && item.code.trim()) {
      byCode.set(item.code.trim().toLowerCase(), item);
    }
  }

  const builtinCodes = new Set(PROGRAMS.map((p) => p.code));
  const merged: ProgramDef[] = PROGRAMS.map((base) => {
    const ov = byCode.get(base.code);
    if (!ov) return { ...base, isCustom: false, active: true };
    const categories =
      Array.isArray(ov.categories) && ov.categories.length > 0
        ? ov.categories.map((c) => String(c).trim()).filter(Boolean)
        : base.categories;
    const extraFields =
      Array.isArray(ov.extraFields) && ov.extraFields.length > 0
        ? ov.extraFields
        : base.extraFields;
    return {
      ...base,
      name: String(ov.name || base.name).trim(),
      shortName: String(ov.shortName || base.shortName).trim(),
      cluster: String(ov.cluster || base.cluster).trim(),
      description: String(ov.description || base.description).trim(),
      chartColor: String(ov.chartColor || base.chartColor).trim() || base.chartColor,
      defaultTarget:
        Number.isFinite(Number(ov.defaultTarget)) && Number(ov.defaultTarget) >= 0
          ? Math.round(Number(ov.defaultTarget))
          : base.defaultTarget,
      categories,
      extraFields,
      isCustom: false,
      active: ov.active !== false,
    };
  });

  for (const item of list) {
    const code = String(item?.code || '').trim().toLowerCase();
    if (!code || builtinCodes.has(code)) continue;
    const categories = Array.isArray(item.categories)
      ? item.categories.map((c) => String(c).trim()).filter(Boolean)
      : [];
    merged.push({
      code,
      name: String(item.name || code).trim(),
      shortName: String(item.shortName || item.name || code).trim().slice(0, 24),
      cluster: String(item.cluster || 'Program Tambahan').trim(),
      description: String(item.description || '').trim(),
      chartColor: /^#[0-9a-fA-F]{6}$/.test(String(item.chartColor || ''))
        ? String(item.chartColor)
        : '#0F766E',
      defaultTarget:
        Number.isFinite(Number(item.defaultTarget)) && Number(item.defaultTarget) >= 0
          ? Math.round(Number(item.defaultTarget))
          : 20,
      categories: categories.length > 0 ? categories : ['Kunjungan Rutin'],
      extraFields: Array.isArray(item.extraFields) ? item.extraFields : [],
      isCustom: true,
      active: item.active !== false,
    });
  }

  return merged;
}

export function buildProgramMap(programs: ProgramDef[]): Record<string, ProgramDef> {
  return programs.reduce(
    (acc, item) => {
      acc[item.code] = item;
      return acc;
    },
    {} as Record<string, ProgramDef>
  );
}

export function menuAllowedForRole(menu: CustomMenuItem, role: string | undefined | null): boolean {
  if (!menu.active || !role) return false;
  if (role === 'admin') return true;
  const roles = String(menu.allowed_roles || '')
    .split(',')
    .map((r) => r.trim().toLowerCase())
    .filter(Boolean);
  return roles.includes(role.toLowerCase()) || roles.includes('semua');
}

export function getCriteriaForProgram(
  criteria: CustomCriteriaGroup[] | undefined | null,
  programCode: string
): CustomCriteriaGroup[] {
  if (!Array.isArray(criteria)) return [];
  return criteria.filter(
    (g) =>
      g &&
      g.active !== false &&
      Array.isArray(g.options) &&
      g.options.length > 0 &&
      (g.scope === 'semua' || !g.scope || g.scope === programCode)
  );
}

export type StbmPillarKey = 'sbs' | 'ctps' | 'pamm_rt' | 'ps_rt' | 'plc_rt';

export interface StbmPillarDef {
  key: StbmPillarKey;
  number: number;
  shortLabel: string;
  label: string;
  description: string;
  color: string;
}

export const STBM_PILLARS: StbmPillarDef[] = [
  {
    key: 'sbs',
    number: 1,
    shortLabel: 'SBS',
    label: 'Stop buang air besar sembarangan (SBS)',
    description: 'Rumah tangga memiliki dan menggunakan jamban sehat serta tidak BABS.',
    color: '#0F766E',
  },
  {
    key: 'ctps',
    number: 2,
    shortLabel: 'CTPS',
    label: 'Cuci tangan pakai sabun (CTPS)',
    description: 'Tersedia sarana cuci tangan dengan air mengalir dan sabun di waktu penting.',
    color: '#0284C7',
  },
  {
    key: 'pamm_rt',
    number: 3,
    shortLabel: 'PAMM-RT',
    label: 'Pengelolaan air minum dan makanan rumah tangga',
    description: 'Air minum diolah/terlindung dan makanan disimpan higienis serta tertutup.',
    color: '#4F46E5',
  },
  {
    key: 'ps_rt',
    number: 4,
    shortLabel: 'PS-RT',
    label: 'Pengelolaan sampah rumah tangga',
    description: 'Sampah dipilah/ditampung tertutup dan tidak dibuang atau dibakar sembarangan.',
    color: '#B45309',
  },
  {
    key: 'plc_rt',
    number: 5,
    shortLabel: 'PLC-RT',
    label: 'Pengelolaan limbah cair rumah tangga',
    description: 'Saluran pembuangan air limbah (SPAL) tertutup/resapan tanpa genangan.',
    color: '#15803D',
  },
];

const STBM_VALID_KEYS = new Set<StbmPillarKey>(STBM_PILLARS.map((p) => p.key));

export function parseStbmPillars(extra: Record<string, string> | undefined | null): StbmPillarKey[] {
  if (!extra) return [];
  const raw = String(extra.stbm_pillars || '').trim();
  if (!raw) return [];
  return Array.from(
    new Set(
      raw
        .split(/[,;|]/)
        .map((s) => s.trim().toLowerCase() as StbmPillarKey)
        .filter((k) => STBM_VALID_KEYS.has(k))
    )
  );
}

export function buildStbmExtraFields(keys: StbmPillarKey[]): Record<string, string> {
  const unique = STBM_PILLARS.filter((p) => keys.includes(p.key)).map((p) => p.key);
  if (unique.length === 0) {
    return {
      stbm_pillars: '',
      stbm_kriteria: '',
      stbm_jumlah: '',
    };
  }
  const shortText = STBM_PILLARS.filter((p) => unique.includes(p.key))
    .map((p) => p.shortLabel)
    .join(', ');
  return {
    stbm_pillars: unique.join(','),
    stbm_kriteria: unique.length === STBM_PILLARS.length ? `Semua 5 Pilar (${shortText})` : shortText,
    stbm_jumlah: `${unique.length}/${STBM_PILLARS.length}`,
  };
}

export function isStbmVisit(visit: { program_code: string; category?: string; extra_json?: string }): boolean {
  if (String(visit.category || '').toLowerCase().includes('stbm')) return true;
  if (String(visit.extra_json || '').includes('stbm_pillars')) {
    const extra = safeParseExtra(visit.extra_json);
    if (parseStbmPillars(extra).length > 0) return true;
  }
  return false;
}

export type AttachmentKind = 'foto' | 'dokumen';

export interface VisitAttachmentMeta {
  id: number;
  visit_id: number;
  kind: AttachmentKind;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by: string;
  uploaded_role: string;
  created_at: string;
  visit_date?: string;
  program_code?: string;
  village?: string;
  dusun?: string;
  rt_rw?: string;
  patient_name?: string;
  category?: string;
  officer_name?: string;
}

export const MAX_ATTACHMENT_BYTES = 1_200_000; // 1.2 MB per file (aman untuk batas baris Cloudflare D1)
export const MAX_ATTACHMENTS_PER_KIND = 5;

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function isPreviewableImageMime(mime: string): boolean {
  return mime === 'image/jpeg' || mime === 'image/png' || mime === 'image/webp';
}

export function isPreviewablePdfMime(mime: string): boolean {
  return mime === 'application/pdf';
}
