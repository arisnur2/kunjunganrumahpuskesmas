export type ProgramCode =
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
    description: 'Investigasi kontak erat pasien TBC, pemantauan minum obat (PMO), serta pengambilan sampel dahak/sputum.',
    chartColor: '#DC2626',
    defaultTarget: 28,
    categories: ['Investigasi Kontak', 'Pemantauan Minum Obat (PMO)', 'Suspek / Terduga TB', 'Mangkrak / LTFU', 'Edukasi Etika Batuk'],
    extraFields: [
      { key: 'status_pengobatan', label: 'Status Pasien TB', type: 'select', options: ['Kontak Erat', 'Terduga / Suspek', 'Pengobatan Tahap Awal', 'Pengobatan Lanjutan', 'Sembuh / Lengkap'] },
      { key: 'jumlah_kontak', label: 'Jumlah Kontak Diperiksa', type: 'number', placeholder: 'Contoh: 3' },
      { key: 'status_pmo', label: 'Peran PMO', type: 'select', options: ['Aktif Memantau', 'Perlu Pembinaan', 'Tidak Ada PMO'] },
    ],
  },
  {
    code: 'p2',
    name: 'Kunjungan P2',
    shortName: 'P2',
    cluster: 'Klaster 4 · P2P',
    description: 'Penyelidikan epidemiologi penyakit menular (DBD, Diare, Kusta, Rabies, Malaria) dan pemberantasan sarang nyamuk.',
    chartColor: '#EA580C',
    defaultTarget: 32,
    categories: ['PE DBD / Chikungunya', 'PSN 3M Plus', 'Kasus Diare / Tifoid', 'Pemantauan Kusta', 'Kasus GHPR / Rabies'],
    extraFields: [
      { key: 'jenis_penyakit', label: 'Jenis Kasus P2', type: 'select', options: ['DBD', 'Chikungunya', 'Diare', 'Kusta', 'Rabies / GHPR', 'ISPA / Pneumonia', 'Lainnya'] },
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

// 19 Desa di wilayah kerja Kecamatan Kebonagung, Kabupaten Pacitan, Jawa Timur
export const VILLAGES: string[] = [
  'Banjarjo',
  'Gawang',
  'Gembuk',
  'Kalipelus',
  'Karanganyar',
  'Karangnongko',
  'Katipugal',
  'Kebonagung',
  'Ketepung',
  'Ketrowonojoyo',
  'Klesem',
  'Mantren',
  'Plumbungan',
  'Punjung',
  'Purwoasri',
  'Sanggrahan',
  'Sidomulyo',
  'Wonogondo',
  'Worawari',
];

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
