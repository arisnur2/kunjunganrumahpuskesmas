import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  HeartHandshake,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import {
  PROGRAMS,
  PROGRAM_MAP,
  VILLAGES,
  formatDateId,
  getTodayIso,
  type Gender,
  type ProgramCode,
  type VisitRecord,
  type VisitStatus,
} from '../shared/constants';
import { api, type AuthUser, type VisitPayload } from '../lib/api';
import { PuskesmasMark } from './PuskesmasMark';

interface KaderVisitViewProps {
  currentUser: AuthUser;
  puskesmasName: string;
  onLogout: () => void;
  onNotify: (text: string, type?: 'ok' | 'err') => void;
}

const STATUS_LABEL: Record<VisitStatus, string> = {
  selesai: 'Selesai',
  tindak_lanjut: 'Perlu Tindak Lanjut',
  rujukan: 'Rujukan ke Puskesmas',
};

export function KaderVisitView({
  currentUser,
  puskesmasName,
  onLogout,
  onNotify,
}: KaderVisitViewProps) {
  const [programCode, setProgramCode] = useState<ProgramCode>('ilp');
  const [visitDate, setVisitDate] = useState(getTodayIso());
  const [village, setVillage] = useState(VILLAGES[0]);
  const [dusunRtRw, setDusunRtRw] = useState('');
  const [patientName, setPatientName] = useState('');
  const [nik, setNik] = useState('');
  const [gender, setGender] = useState<Gender>('P');
  const [age, setAge] = useState('');
  const [phone, setPhone] = useState('');
  const [officerName, setOfficerName] = useState(currentUser.name || 'Kader Puskesmas');
  const [category, setCategory] = useState(PROGRAM_MAP.ilp.categories[0]);
  const [findings, setFindings] = useState('');
  const [actionTaken, setActionTaken] = useState('');
  const [status, setStatus] = useState<VisitStatus>('selesai');
  const [extra, setExtra] = useState<Record<string, string>>({});

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [myVisits, setMyVisits] = useState<VisitRecord[]>([]);
  const [myTotal, setMyTotal] = useState(0);
  const [loadingList, setLoadingList] = useState(true);

  const loadMyVisits = useCallback(async () => {
    setLoadingList(true);
    try {
      const data = await api.getVisits({ limit: 50 });
      setMyVisits(data.items);
      setMyTotal(data.total);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat riwayat entri kader.', 'err');
    } finally {
      setLoadingList(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadMyVisits();
  }, [loadMyVisits]);

  const activeDef = PROGRAM_MAP[programCode];

  const handleProgramSwitch = (code: ProgramCode) => {
    setProgramCode(code);
    setCategory(PROGRAM_MAP[code].categories[0]);
    setExtra({});
    setError('');
    setSuccessMsg('');
  };

  const resetFormAfterSave = () => {
    setPatientName('');
    setNik('');
    setAge('');
    setPhone('');
    setFindings('');
    setActionTaken('');
    setStatus('selesai');
    setExtra({});
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const payload: VisitPayload = {
      visit_date: visitDate,
      program_code: programCode,
      village,
      dusun_rt_rw: dusunRtRw.trim(),
      patient_name: patientName.trim(),
      nik: nik.trim(),
      gender,
      age: age.trim() === '' ? null : Number(age),
      phone: phone.trim(),
      officer_name: officerName.trim() || currentUser.name || 'Kader Puskesmas',
      category,
      findings: findings.trim(),
      action_taken: actionTaken.trim(),
      status,
      extra,
    };

    setSubmitting(true);
    try {
      await api.createVisit(payload);
      const msg = `Laporan kunjungan rumah ${activeDef.shortName} berhasil dikirim.`;
      setSuccessMsg(msg);
      onNotify(msg, 'ok');
      resetFormAfterSave();
      await loadMyVisits();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan laporan kunjungan.';
      setError(msg);
      onNotify(msg, 'err');
    } finally {
      setSubmitting(false);
    }
  };

  const todayIso = getTodayIso();
  const todayCount = myVisits.filter((v) => v.visit_date === todayIso).length;
  const waitingCount = myVisits.filter((v) => !v.verified).length;

  return (
    <div className="min-h-screen bg-[#F3F6F5] text-[#13201E] flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-[#DDE4E0]">
        <div className="max-w-[1080px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <PuskesmasMark className="w-8 h-8 shrink-0" />
            <div className="min-w-0">
              <p className="font-display text-sm sm:text-[15px] font-semibold text-[#13201E] leading-tight truncate">
                PKM Kebonagung
              </p>
              <p className="text-[11px] text-[#0F766E] font-medium leading-tight truncate">
                Portal Kader · Kunjungan Rumah
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:block text-right">
              <p className="text-xs font-medium text-[#13201E] leading-tight">{currentUser.name}</p>
              <p className="text-[11px] text-[#657570] leading-tight">{currentUser.email}</p>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#43534F] bg-[#F3F6F5] hover:bg-[#E7EEEC] border border-[#DDE4E0] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Keluar
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1080px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Welcome Header & Personal Stats */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-6 bg-[#0D2926] text-white rounded-2xl p-6 flex flex-col justify-between">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-medium text-[#99F6E4]">
                <HeartHandshake className="w-4 h-4" />
                <span>Formulir Khusus Kader</span>
              </div>
              <h1 className="mt-2 font-display text-2xl font-semibold leading-snug">
                Entri Kunjungan Rumah Kader
              </h1>
              <p className="mt-2 text-xs sm:text-sm text-[#B4D0CA] leading-relaxed">
                Catat hasil kunjungan rumah warga di wilayah {puskesmasName}. Data yang Anda kirim
                otomatis masuk ke antrean verifikasi Admin.
              </p>
            </div>
            <p className="mt-4 pt-3 border-t border-white/10 text-[11px] text-[#9BC4BC]">
              Akun aktif: <span className="font-mono text-white">{currentUser.email}</span>
            </p>
          </div>

          <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-[#DDE4E0] rounded-2xl p-5 flex flex-col justify-between">
              <p className="text-xs font-medium text-[#657570]">Entri Hari Ini</p>
              <p className="mt-3 font-display text-3xl font-bold text-[#0F766E] tabular-nums">
                {todayCount}
              </p>
              <p className="mt-1 text-[11px] text-[#657570]">{formatDateId(todayIso)}</p>
            </div>

            <div className="bg-white border border-[#DDE4E0] rounded-2xl p-5 flex flex-col justify-between">
              <p className="text-xs font-medium text-[#657570]">Total Laporan Saya</p>
              <p className="mt-3 font-display text-3xl font-bold text-[#13201E] tabular-nums">
                {myTotal}
              </p>
              <p className="mt-1 text-[11px] text-[#657570]">Tersimpan aman</p>
            </div>

            <div className="bg-white border border-[#DDE4E0] rounded-2xl p-5 flex flex-col justify-between">
              <p className="text-xs font-medium text-[#657570]">Menunggu Verifikasi</p>
              <p className="mt-3 font-display text-3xl font-bold text-[#B45309] tabular-nums">
                {waitingCount}
              </p>
              <p className="mt-1 text-[11px] text-[#657570]">Dicek Admin</p>
            </div>
          </div>
        </section>

        {/* Home Visit Entry Form */}
        <section className="bg-white border border-[#DDE4E0] rounded-2xl p-5 sm:p-7">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-5 border-b border-[#EFF3F1]">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#13201E]">
                Input Data Kunjungan Rumah
              </h2>
              <p className="text-xs text-[#657570] mt-0.5">
                Pilih program layanan terlebih dahulu, lalu lengkapi identitas sasaran dan hasil kunjungan.
              </p>
            </div>
            <p className="text-xs font-medium text-[#0F766E]">{activeDef.cluster}</p>
          </div>

          {/* Program Selector */}
          <div className="mt-5">
            <label className="block text-xs font-medium text-[#43534F] mb-2">
              Program Kunjungan
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {PROGRAMS.map((prog) => {
                const selected = prog.code === programCode;
                return (
                  <button
                    key={prog.code}
                    type="button"
                    onClick={() => handleProgramSwitch(prog.code)}
                    className={`px-3 py-2.5 rounded-xl text-xs font-medium border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#0F766E] text-white border-[#0F766E]'
                        : 'bg-[#F8FAF9] text-[#43534F] border-[#DDE4E0] hover:border-[#0F766E]/50 hover:text-[#0F766E]'
                    }`}
                  >
                    <span className="block truncate font-semibold">{prog.shortName}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <div className="mt-5 flex items-start gap-2.5 px-4 py-3 rounded-lg bg-[#FDEEEF] border border-[#F5C2C7] text-[#BE123C] text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="mt-5 flex items-start gap-2.5 px-4 py-3 rounded-lg bg-[#E6F4F1] border border-[#99D5C9] text-[#0F766E] text-xs font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-6">
            {/* Row 1: Tanggal, Desa, Dusun/RT/RW, Nama Kader */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                  Tanggal Kunjungan *
                </label>
                <input
                  type="date"
                  required
                  value={visitDate}
                  onChange={(e) => setVisitDate(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                  Desa Binaan *
                </label>
                <select
                  required
                  value={village}
                  onChange={(e) => setVillage(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                >
                  {VILLAGES.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                  Dusun / RT / RW
                </label>
                <input
                  type="text"
                  value={dusunRtRw}
                  onChange={(e) => setDusunRtRw(e.target.value)}
                  placeholder="Contoh: Krajan RT 02 / RW 01"
                  className="w-full px-3 py-2.5 text-sm bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                  Nama Kader Pelapor *
                </label>
                <input
                  type="text"
                  required
                  value={officerName}
                  onChange={(e) => setOfficerName(e.target.value)}
                  placeholder="Nama lengkap kader"
                  className="w-full px-3 py-2.5 text-sm bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                />
              </div>
            </div>

            {/* Row 2: Identitas Sasaran */}
            <div className="pt-4 border-t border-[#EFF3F1]">
              <p className="text-xs font-semibold text-[#13201E] mb-3">Identitas Warga / Sasaran</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-4">
                  <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                    Nama Lengkap Warga *
                  </label>
                  <input
                    type="text"
                    required
                    value={patientName}
                    onChange={(e) => setPatientName(e.target.value)}
                    placeholder="Contoh: Ny. Sulastri"
                    className="w-full px-3 py-2.5 text-sm bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                  />
                </div>

                <div className="lg:col-span-3">
                  <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                    NIK (Opsional)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={16}
                    value={nik}
                    onChange={(e) => setNik(e.target.value.replace(/\D/g, ''))}
                    placeholder="16 digit NIK"
                    className="w-full px-3 py-2.5 text-sm font-mono bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                    Jenis Kelamin *
                  </label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value as Gender)}
                    className="w-full px-3 py-2.5 text-sm bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                  >
                    <option value="P">Perempuan</option>
                    <option value="L">Laki-laki</option>
                  </select>
                </div>

                <div className="lg:col-span-1">
                  <label className="block text-xs font-medium text-[#43534F] mb-1.5">Usia</label>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    placeholder="Thn"
                    className="w-full px-3 py-2.5 text-sm tabular-nums bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                    No. HP / WA
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="08xxxxxxxxxx"
                    className="w-full px-3 py-2.5 text-sm font-mono bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                  />
                </div>
              </div>
            </div>

            {/* Row 3: Kategori & Detail Khusus Program */}
            <div className="pt-4 border-t border-[#EFF3F1]">
              <p className="text-xs font-semibold text-[#13201E] mb-3">
                Rincian Program {activeDef.name}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                    Kategori Kunjungan *
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                  >
                    {activeDef.categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                {activeDef.extraFields.map((field) => (
                  <div key={field.key}>
                    <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                      {field.label}
                    </label>
                    {field.type === 'select' && field.options ? (
                      <select
                        value={extra[field.key] ?? ''}
                        onChange={(e) =>
                          setExtra((prev) => ({ ...prev, [field.key]: e.target.value }))
                        }
                        className="w-full px-3 py-2.5 text-sm bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                      >
                        <option value="">-- Pilih --</option>
                        {field.options.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={field.type === 'number' ? 'number' : 'text'}
                        value={extra[field.key] ?? ''}
                        onChange={(e) =>
                          setExtra((prev) => ({ ...prev, [field.key]: e.target.value }))
                        }
                        placeholder={field.placeholder || ''}
                        className="w-full px-3 py-2.5 text-sm bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Row 4: Temuan, Tindakan, Status */}
            <div className="pt-4 border-t border-[#EFF3F1] grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                  Temuan / Kondisi di Rumah
                </label>
                <textarea
                  rows={3}
                  value={findings}
                  onChange={(e) => setFindings(e.target.value)}
                  placeholder="Tuliskan hasil pengamatan saat kunjungan rumah..."
                  className="w-full px-3 py-2.5 text-sm bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                  Edukasi / Tindak Lanjut Kader
                </label>
                <textarea
                  rows={3}
                  value={actionTaken}
                  onChange={(e) => setActionTaken(e.target.value)}
                  placeholder="Contoh: Edukasi PHBS, anjurkan kontrol ke Puskesmas..."
                  className="w-full px-3 py-2.5 text-sm bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-2">
              <div className="w-full sm:w-64">
                <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                  Status Kunjungan *
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as VisitStatus)}
                  className="w-full px-3 py-2.5 text-sm bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                >
                  <option value="selesai">Selesai</option>
                  <option value="tindak_lanjut">Perlu Tindak Lanjut</option>
                  <option value="rujukan">Rujukan ke Puskesmas</option>
                </select>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0B5D57] disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ClipboardCheck className="w-4 h-4" />
                {submitting ? 'Menyimpan...' : 'Kirim Laporan Kader'}
              </button>
            </div>
          </form>
        </section>

        {/* Own Submission History */}
        <section className="bg-white border border-[#DDE4E0] rounded-2xl overflow-hidden">
          <div className="px-5 sm:px-6 py-4 border-b border-[#EFF3F1] flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-[#13201E]">
                Riwayat Entri Saya
              </h2>
              <p className="text-xs text-[#657570]">
                Menampilkan laporan kunjungan rumah yang dikirim melalui akun kader ini.
              </p>
            </div>
            <button
              type="button"
              onClick={loadMyVisits}
              disabled={loadingList}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#43534F] bg-[#F3F6F5] hover:bg-[#E7EEEC] border border-[#DDE4E0] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
              Muat Ulang
            </button>
          </div>

          {loadingList ? (
            <div className="p-8 text-center text-xs text-[#657570]">Memuat riwayat entri...</div>
          ) : myVisits.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-[#13201E]">Belum ada laporan terkirim</p>
              <p className="text-xs text-[#657570] mt-1">
                Silakan isi formulir di atas untuk mencatat kunjungan rumah pertama Anda.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8FAF9] border-b border-[#DDE4E0] text-[11px] font-semibold text-[#657570]">
                    <th className="py-3 px-5 whitespace-nowrap">Tanggal</th>
                    <th className="py-3 px-4 whitespace-nowrap">Program</th>
                    <th className="py-3 px-4 whitespace-nowrap">Desa</th>
                    <th className="py-3 px-4 whitespace-nowrap">Nama Warga</th>
                    <th className="py-3 px-4 whitespace-nowrap">Status</th>
                    <th className="py-3 px-5 whitespace-nowrap text-right">Verifikasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFF3F1] text-xs">
                  {myVisits.map((visit) => {
                    const prog = PROGRAM_MAP[visit.program_code];
                    return (
                      <tr key={visit.id} className="hover:bg-[#F8FAF9] transition-colors">
                        <td className="py-3 px-5 font-mono text-[#43534F] whitespace-nowrap">
                          {formatDateId(visit.visit_date)}
                        </td>
                        <td className="py-3 px-4 font-medium text-[#13201E] whitespace-nowrap">
                          {prog?.shortName ?? visit.program_code}
                        </td>
                        <td className="py-3 px-4 text-[#43534F] whitespace-nowrap">
                          {visit.village}
                        </td>
                        <td className="py-3 px-4 font-medium text-[#13201E] whitespace-nowrap">
                          {visit.patient_name}
                        </td>
                        <td className="py-3 px-4 text-[#43534F] whitespace-nowrap">
                          {STATUS_LABEL[visit.status] ?? visit.status}
                        </td>
                        <td className="py-3 px-5 whitespace-nowrap text-right">
                          {visit.verified ? (
                            <span className="inline-flex items-center gap-1 text-[#0F766E] font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Terverifikasi
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[#B45309] font-medium">
                              <Clock3 className="w-3.5 h-3.5" />
                              Menunggu
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
