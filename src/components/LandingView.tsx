import {
  Activity,
  ArrowRight,
  Baby,
  Brain,
  ClipboardCheck,
  Droplets,
  HeartHandshake,
  HeartPulse,
  Home,
  Lock,
  Radar,
  ShieldAlert,
  ShieldCheck,
  Syringe,
  UserRound,
  Users,
  Wind,
} from 'lucide-react';
import { PROGRAMS, VILLAGES, type ProgramCode } from '../shared/constants';
import { PuskesmasMark } from './PuskesmasMark';
import type { LoginPortalMode } from './AuthModal';

interface LandingViewProps {
  needsSetup: boolean;
  puskesmasName: string;
  alamat: string;
  onOpenLogin: (mode: LoginPortalMode) => void;
}

const PROGRAM_ICON: Record<ProgramCode, typeof Baby> = {
  kia: Baby,
  imunisasi: Syringe,
  ilp: Home,
  lansia: Users,
  tb: Wind,
  p2: ShieldAlert,
  ptm: Activity,
  jiwa: Brain,
  kesling: Droplets,
  surveylens: Radar,
};

export function LandingView({
  needsSetup,
  puskesmasName,
  alamat,
  onOpenLogin,
}: LandingViewProps) {
  return (
    <div className="min-h-screen bg-[#F3F6F5] text-[#13201E] flex flex-col">
      {/* Top Bar: strict 3-zone contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-[#DDE4E0]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#beranda"
            className="flex items-center gap-2.5 font-display text-base font-semibold tracking-tight text-[#13201E] whitespace-nowrap shrink-0"
          >
            <PuskesmasMark className="w-8 h-8 shrink-0" />
            <span>PKM Kebonagung</span>
          </a>

          <nav
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#43534F]"
            aria-label="Navigasi utama"
          >
            <a
              href="#beranda"
              className="hover:text-[#0F766E] transition-colors whitespace-nowrap shrink-0"
            >
              Beranda
            </a>
            <a
              href="#program"
              className="hover:text-[#0F766E] transition-colors whitespace-nowrap shrink-0"
            >
              Program
            </a>
            <a
              href="#wilayah"
              className="hover:text-[#0F766E] transition-colors whitespace-nowrap shrink-0"
            >
              Wilayah
            </a>
            <a
              href="#alur"
              className="hover:text-[#0F766E] transition-colors whitespace-nowrap shrink-0"
            >
              Alur Kerja
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => onOpenLogin(needsSetup ? 'admin' : 'karyawan')}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0B5D57] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {needsSetup ? 'Aktifkan Admin' : 'Masuk'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Split */}
        <section
          id="beranda"
          className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-8 sm:pt-12 pb-8"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center py-2">
              <p className="text-xs font-medium text-[#0F766E] mb-3">
                {puskesmasName} · Kabupaten Pacitan
              </p>
              <h1
                className="font-display font-bold text-[#13201E] tracking-tight leading-[1.1] text-balance"
                style={{ fontSize: 'clamp(2.1rem, 4.2vw, 3.4rem)' }}
              >
                Pelaporan Kunjungan Rumah Terpadu
              </h1>
              <p className="mt-4 text-sm sm:text-base text-[#43534F] leading-relaxed max-w-xl">
                Portal internal pencatatan dan pemantauan 10 program kunjungan rumah di 12 desa
                wilayah kerja Puskesmas Kebonagung. Seluruh data pasien, statistik kunjungan, dan
                formulir entri hanya dapat diakses setelah login.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                {needsSetup ? (
                  <button
                    type="button"
                    onClick={() => onOpenLogin('admin')}
                    className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0B5D57] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    Aktifkan Akun Admin
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => onOpenLogin('karyawan')}
                      className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0B5D57] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <UserRound className="w-4 h-4" />
                      Login Karyawan
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenLogin('kader')}
                      className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-[#0F766E] bg-[#E6F4F1] hover:bg-[#D3ECE7] border border-[#99D5C9] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <HeartHandshake className="w-4 h-4" />
                      Login Kader
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenLogin('admin')}
                      className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-[#13201E] bg-white hover:bg-[#EFF3F1] border border-[#CBD5D0] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4 text-[#0F766E]" />
                      Login Admin
                    </button>
                  </>
                )}
              </div>

              <div className="mt-5 flex items-center gap-2 text-xs text-[#657570]">
                <Lock className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                <span>
                  Akses statistik, data kunjungan, direktori petugas, dan entri terkunci wajib login.
                </span>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="relative w-full h-[300px] sm:h-[360px] lg:h-full lg:min-h-[380px] rounded-2xl overflow-hidden bg-[#0D2926] border border-[#DDE4E0]">
                <img
                  src="/src/assets/images/puskesmas_kebonagung_exterior_1798466516675.jpg"
                  alt="Gedung UPT Puskesmas Kebonagung Kabupaten Pacitan"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover object-center"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#08211E]/90 via-[#08211E]/35 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6 text-white">
                  <p className="text-xs font-medium text-[#99F6E4]">
                    Portal Internal Petugas Kesehatan
                  </p>
                  <p className="mt-1 font-display text-lg font-semibold leading-snug">
                    10 Program · 12 Desa Binaan
                  </p>
                  <p className="mt-1 text-xs text-white/80">
                    Masuk sebagai Karyawan, Kader, atau Admin untuk mengakses sistem.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 4-column Portal Summary Strip (tanpa angka/data internal sensitif) */}
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#DDE4E0] rounded-2xl p-5">
              <p className="text-xs font-medium text-[#657570]">Program Layanan</p>
              <p className="mt-2 font-display text-3xl font-bold text-[#13201E] tabular-nums tracking-tight">
                10
              </p>
              <p className="mt-2 text-xs text-[#657570]">
                KIA, Imunisasi, ILP, Lansia, TB, P2, PTM, Jiwa, Kesling, Surveylens
              </p>
            </div>

            <div className="bg-white border border-[#DDE4E0] rounded-2xl p-5">
              <p className="text-xs font-medium text-[#657570]">Wilayah Kerja</p>
              <p className="mt-2 font-display text-3xl font-bold text-[#13201E] tabular-nums tracking-tight">
                {VILLAGES.length}
              </p>
              <p className="mt-2 text-xs text-[#657570]">
                Seluruh desa binaan Kecamatan Kebonagung, Pacitan
              </p>
            </div>

            <div className="bg-white border border-[#DDE4E0] rounded-2xl p-5">
              <p className="text-xs font-medium text-[#657570]">Portal Akses</p>
              <p className="mt-2 font-display text-3xl font-bold text-[#13201E] tabular-nums tracking-tight">
                3
              </p>
              <p className="mt-2 text-xs text-[#657570]">
                Akses terpisah untuk Karyawan, Kader Kunjungan Rumah, dan Administrator
              </p>
            </div>

            <div className="bg-white border border-[#DDE4E0] rounded-2xl p-5">
              <p className="text-xs font-medium text-[#657570]">Keamanan Data</p>
              <p className="mt-2 font-display text-xl font-bold text-[#0F766E] tracking-tight pt-1.5">
                Wajib Login
              </p>
              <p className="mt-2 text-xs text-[#657570]">
                Data kunjungan & statistik hanya dibuka setelah autentikasi berhasil
              </p>
            </div>
          </div>
        </section>

        {/* 10 Program Section (katalog layanan tanpa data operasional) */}
        <section id="program" className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
            <div>
              <p className="text-xs font-medium text-[#0F766E]">Katalog Layanan</p>
              <h2 className="mt-1 font-display text-2xl sm:text-3xl font-semibold text-[#13201E] tracking-tight">
                10 Program Kunjungan Rumah
              </h2>
              <p className="mt-1.5 text-sm text-[#657570] max-w-xl">
                Pilih program untuk membuka halaman Login Karyawan sebelum mengisi laporan atau
                melihat capaian program.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenLogin('karyawan')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Masuk untuk Mengakses Data
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
            {PROGRAMS.map((prog) => {
              const Icon = PROGRAM_ICON[prog.code] ?? HeartPulse;
              return (
                <button
                  key={prog.code}
                  type="button"
                  onClick={() => onOpenLogin('karyawan')}
                  className="group text-left bg-white border border-[#DDE4E0] hover:border-[#0F766E]/60 rounded-2xl p-4 transition-colors flex flex-col justify-between cursor-pointer"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div
                        className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: `${prog.chartColor}14`,
                          color: prog.chartColor,
                        }}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <Lock className="w-3.5 h-3.5 text-[#9AA8A3] group-hover:text-[#0F766E] transition-colors mt-1 shrink-0" />
                    </div>
                    <h3 className="mt-3 font-display text-sm font-semibold text-[#13201E] group-hover:text-[#0F766E] transition-colors">
                      {prog.shortName}
                    </h3>
                    <p className="mt-1 text-xs text-[#657570] leading-relaxed">
                      {prog.cluster}
                    </p>
                  </div>

                  <p className="mt-4 pt-3 border-t border-[#EFF3F1] text-[11px] font-medium text-[#657570] group-hover:text-[#0F766E] transition-colors">
                    Login untuk entri & capaian
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Wilayah & Dokumentasi Lapangan (daftar nama desa statis, tanpa angka internal) */}
        <section id="wilayah" className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-6 bg-white border border-[#DDE4E0] rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
              <div>
                <p className="text-xs font-medium text-[#0F766E]">Wilayah Kerja</p>
                <h2 className="mt-1 font-display text-2xl font-semibold text-[#13201E] tracking-tight">
                  12 Desa Wilayah Kerja Puskesmas Kebonagung
                </h2>
                <p className="mt-2 text-sm text-[#657570] leading-relaxed">
                  Seluruh pelaporan kunjungan rumah mencakup desa binaan berikut. Rincian capaian,
                  data pasien, dan riwayat kunjungan hanya ditampilkan setelah login.
                </p>

                <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5 text-xs text-[#43534F]">
                  {VILLAGES.map((village) => (
                    <div key={village} className="truncate py-1 border-b border-[#EFF3F1]">
                      {village}
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-6 pt-5 border-t border-[#EFF3F1] flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-[#657570]">
                  Statistik per desa terkunci untuk keamanan data internal.
                </p>
                <button
                  type="button"
                  onClick={() => onOpenLogin('karyawan')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Login Karyawan
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative w-full h-[320px] sm:h-[380px] lg:h-full rounded-2xl overflow-hidden bg-[#0D2926] border border-[#DDE4E0]">
                <img
                  src="/src/assets/images/kunjungan_rumah_pacitan_1798513894717.jpg"
                  alt="Petugas kesehatan Puskesmas melakukan kunjungan rumah warga di Kebonagung Pacitan"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover object-center"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#08211E]/85 via-[#08211E]/25 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-6 text-white">
                  <p className="text-xs font-medium text-[#99F6E4]">Pelayanan Dekat Masyarakat</p>
                  <p className="mt-1 font-display text-lg font-semibold leading-snug">
                    Pencatatan terpadu dari lapangan hingga rekap bulanan siap cetak
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Alur Kerja */}
        <section id="alur" className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
          <div className="mb-6">
            <p className="text-xs font-medium text-[#0F766E]">Cara Menggunakan</p>
            <h2 className="mt-1 font-display text-2xl sm:text-3xl font-semibold text-[#13201E] tracking-tight">
              Tiga Langkah Pelaporan Harian
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white border border-[#DDE4E0] rounded-2xl p-6">
              <p className="font-mono text-xs font-semibold text-[#0F766E]">01</p>
              <h3 className="mt-3 font-display text-base font-semibold text-[#13201E]">
                Login Sesuai Peran
              </h3>
              <p className="mt-2 text-sm text-[#657570] leading-relaxed">
                Pemegang program masuk melalui Login Karyawan, kader langsung ke form entri lewat
                Login Kader, dan pengelola melalui Login Admin.
              </p>
            </div>

            <div className="bg-white border border-[#DDE4E0] rounded-2xl p-6">
              <p className="font-mono text-xs font-semibold text-[#0F766E]">02</p>
              <h3 className="mt-3 font-display text-base font-semibold text-[#13201E]">
                Entri Kunjungan Rumah
              </h3>
              <p className="mt-2 text-sm text-[#657570] leading-relaxed">
                Isi tanggal, desa, identitas sasaran, temuan lapangan, dan status tindak lanjut.
                Kolom khusus otomatis menyesuaikan program yang dipilih.
              </p>
            </div>

            <div className="bg-white border border-[#DDE4E0] rounded-2xl p-6">
              <p className="font-mono text-xs font-semibold text-[#0F766E]">03</p>
              <h3 className="mt-3 font-display text-base font-semibold text-[#13201E]">
                Verifikasi & Ekspor Excel
              </h3>
              <p className="mt-2 text-sm text-[#657570] leading-relaxed">
                Admin memverifikasi laporan masuk, mengatur target bulanan tiap program, lalu
                mengunduh rekap resmi dalam format Excel (.xlsx).
              </p>
            </div>
          </div>
        </section>

        {/* Bottom CTA Banner */}
        <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-14">
          <div className="rounded-2xl bg-[#0D2926] text-white px-6 py-8 sm:px-10 sm:py-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="max-w-xl">
              <div className="flex items-center gap-2 text-xs font-medium text-[#99F6E4]">
                <ClipboardCheck className="w-4 h-4" />
                <span>Siap Mencatat Kunjungan Hari Ini?</span>
              </div>
              <h2 className="mt-2 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-balance">
                Login terlebih dahulu untuk membuka dashboard dan formulir entri
              </h2>
              <p className="mt-2 text-sm text-[#B4D0CA] leading-relaxed">
                Pilih portal sesuai akun Anda untuk melihat statistik, menginput laporan, atau
                mengelola verifikasi Puskesmas Kebonagung.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onOpenLogin('karyawan')}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-[#0D2926] bg-[#99F6E4] hover:bg-[#5EEAD4] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UserRound className="w-4 h-4" />
                Login Karyawan
              </button>
              <button
                type="button"
                onClick={() => onOpenLogin('kader')}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-white bg-white/12 hover:bg-white/20 border border-[#5EEAD4]/40 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <HeartHandshake className="w-4 h-4 text-[#5EEAD4]" />
                Login Kader
              </button>
              <button
                type="button"
                onClick={() => onOpenLogin('admin')}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-white bg-white/10 hover:bg-white/15 border border-white/20 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-[#5EEAD4]" />
                Login Admin
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#DDE4E0] bg-white">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-[#657570]">
          <div>
            <p className="font-medium text-[#13201E]">{puskesmasName}</p>
            <p className="mt-0.5">{alamat}</p>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <a href="#program" className="hover:text-[#0F766E] transition-colors">
              Program
            </a>
            <a href="#wilayah" className="hover:text-[#0F766E] transition-colors">
              Wilayah
            </a>
            <button
              type="button"
              onClick={() => onOpenLogin('karyawan')}
              className="hover:text-[#0F766E] transition-colors cursor-pointer"
            >
              Login Karyawan
            </button>
            <button
              type="button"
              onClick={() => onOpenLogin('kader')}
              className="hover:text-[#0F766E] transition-colors cursor-pointer"
            >
              Login Kader
            </button>
            <button
              type="button"
              onClick={() => onOpenLogin('admin')}
              className="hover:text-[#0F766E] transition-colors cursor-pointer"
            >
              Login Admin
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
