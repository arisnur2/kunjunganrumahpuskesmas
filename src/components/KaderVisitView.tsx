import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  Droplets,
  HeartHandshake,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import {
  PROGRAMS,
  TB_SCREENING_FIELDS,
  TTV_FIELDS,
  VILLAGES,
  buildProgramMap,
  buildStbmExtraFields,
  calculateBmi,
  combineDusunRtRw,
  formatDateId,
  getCriteriaForProgram,
  getTodayIso,
  parseStbmPillars,
  safeParseExtra,
  type CustomCriteriaGroup,
  type Gender,
  type ProgramCode,
  type ProgramDef,
  type StbmPillarKey,
  type VisitRecord,
  type VisitStatus,
} from '../shared/constants';
import { api, type AuthUser, type VisitPayload } from '../lib/api';
import { PuskesmasMark } from './PuskesmasMark';
import { StbmPillarsSelector } from './StbmPillarsSelector';
import {
  AttachmentUploadField,
  uploadPendingAttachments,
  type PendingAttachment,
} from './AttachmentUploadField';

interface KaderVisitViewProps {
  currentUser: AuthUser;
  puskesmasName: string;
  programs?: ProgramDef[];
  customCriteria?: CustomCriteriaGroup[];
  onLogout: () => void;
  onNotify: (text: string, type?: 'ok' | 'err') => void;
}

const STATUS_LABEL: Record<VisitStatus, string> = {
  selesai: 'Selesai',
  tindak_lanjut: 'Perlu Tindak Lanjut',
  rujukan: 'Rujukan ke Puskesmas',
};

type KaderTab = 'visit' | 'stbm';

export function KaderVisitView({
  currentUser,
  puskesmasName,
  programs = PROGRAMS,
  customCriteria = [],
  onLogout,
  onNotify,
}: KaderVisitViewProps) {
  const activePrograms = programs.filter((p) => p.active !== false);
  const programMap = buildProgramMap(programs);
  const defaultProg = programMap.ilp ?? activePrograms[0] ?? PROGRAMS[0];
  const [activeTab, setActiveTab] = useState<KaderTab>('visit');
  const [programCode, setProgramCode] = useState<ProgramCode>(defaultProg.code);
  const [visitDate, setVisitDate] = useState(getTodayIso());
  const [village, setVillage] = useState(VILLAGES[0]);
  const [dusun, setDusun] = useState('');
  const [rtRw, setRtRw] = useState('');
  const [patientName, setPatientName] = useState('');
  const [nik, setNik] = useState('');
  const [gender, setGender] = useState<Gender>('P');
  const [age, setAge] = useState('');
  const [phone, setPhone] = useState('');
  const [officerName, setOfficerName] = useState(currentUser.name || 'Kader Puskesmas');
  const [category, setCategory] = useState(defaultProg.categories[0] ?? 'Kunjungan Rutin');
  const [findings, setFindings] = useState('');
  const [actionTaken, setActionTaken] = useState('');
  const [status, setStatus] = useState<VisitStatus>('selesai');
  const [extra, setExtra] = useState<Record<string, string>>({});
  const [stbmPillars, setStbmPillars] = useState<StbmPillarKey[]>([]);
  const [pendingFiles, setPendingFiles] = useState<PendingAttachment[]>([]);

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

  const isStbmMode = activeTab === 'stbm';
  const activeDef = programMap[programCode] ?? defaultProg;
  const applicableCriteria = getCriteriaForProgram(
    customCriteria,
    isStbmMode ? 'kesling' : activeDef.code
  );
  const showStbmSelector =
    isStbmMode || activeDef.code === 'kesling' || category.toLowerCase().includes('stbm');

  const handleTabSwitch = (tab: KaderTab) => {
    setActiveTab(tab);
    setError('');
    setSuccessMsg('');
    if (tab === 'stbm') {
      setExtra({});
    }
  };

  const handleProgramSwitch = (code: ProgramCode) => {
    const def = programMap[code] ?? defaultProg;
    setProgramCode(code);
    setCategory(def.categories[0] ?? 'Kunjungan Rutin');
    setExtra({});
    setStbmPillars([]);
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
    setStbmPillars([]);
    setPendingFiles([]);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (isStbmMode && stbmPillars.length === 0) {
      const msg =
        'Pilih minimal 1 kriteria dari 5 Pilar STBM (bisa salah satu, beberapa, atau semua).';
      setError(msg);
      onNotify(msg, 'err');
      return;
    }

    const stbmExtra = showStbmSelector ? buildStbmExtraFields(stbmPillars) : null;
    const mergedExtra: Record<string, string> = stbmExtra
      ? { ...extra, ...stbmExtra }
      : { ...extra };

    const payload: VisitPayload = {
      visit_date: visitDate,
      program_code: isStbmMode ? 'kesling' : programCode,
      village,
      dusun: dusun.trim(),
      rt_rw: rtRw.trim(),
      dusun_rt_rw: combineDusunRtRw(dusun, rtRw),
      patient_name: patientName.trim(),
      nik: nik.trim(),
      gender,
      age: age.trim() === '' ? null : Number(age),
      phone: phone.trim(),
      officer_name: officerName.trim() || currentUser.name || 'Kader Puskesmas',
      category: isStbmMode ? 'STBM 5 Pilar' : category,
      findings: findings.trim(),
      action_taken: actionTaken.trim(),
      status,
      extra: mergedExtra,
    };

    setSubmitting(true);
    try {
      const res = await api.createVisit(payload);
      let attachNote = '';
      if (res.item?.id && pendingFiles.length > 0) {
        const up = await uploadPendingAttachments(res.item.id, pendingFiles);
        if (up.uploaded > 0) attachNote = ` beserta ${up.uploaded} lampiran`;
        if (up.failed.length > 0) {
          onNotify(`Sebagian lampiran gagal diunggah: ${up.failed.join(', ')}`, 'err');
        }
      }
      const msg = isStbmMode
        ? `Laporan 5 Pilar STBM (${stbmExtra?.stbm_jumlah || ''})${attachNote} berhasil dikirim.`
        : `Laporan kunjungan rumah ${activeDef.shortName}${attachNote} berhasil dikirim.`;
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
        {/* Only 2 menus for Kader: Entri Kunjungan & Entri 5 Pilar STBM */}
        <div
          className="inline-flex flex-wrap items-center gap-1.5 bg-white border border-[#DDE4E0] rounded-xl p-1.5 max-w-full"
          role="tablist"
          aria-label="Menu Kader"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'visit'}
            onClick={() => handleTabSwitch('visit')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'visit'
                ? 'bg-[#0F766E] text-white'
                : 'text-[#43534F] hover:bg-[#F3F6F5]'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            Entri Kunjungan
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'stbm'}
            onClick={() => handleTabSwitch('stbm')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'stbm'
                ? 'bg-[#0F766E] text-white'
                : 'text-[#43534F] hover:bg-[#F3F6F5]'
            }`}
          >
            <Droplets className="w-3.5 h-3.5" />
            Entri 5 Pilar STBM
          </button>
        </div>

        {/* Welcome Header & Personal Stats */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-6 bg-[#0D2926] text-white rounded-2xl p-6 flex flex-col justify-between">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-medium text-[#99F6E4]">
                {isStbmMode ? (
                  <Droplets className="w-4 h-4" />
                ) : (
                  <HeartHandshake className="w-4 h-4" />
                )}
                <span>{isStbmMode ? 'Menu 5 Pilar STBM · Kader' : 'Formulir Khusus Kader'}</span>
              </div>
              <h1 className="mt-2 font-display text-2xl font-semibold leading-snug">
                {isStbmMode ? 'Entri 5 Pilar STBM Kader' : 'Entri Kunjungan Rumah Kader'}
              </h1>
              <p className="mt-2 text-xs sm:text-sm text-[#B4D0CA] leading-relaxed">
                {isStbmMode
                  ? `Catat pemenuhan kriteria 5 Pilar STBM (salah satu, beberapa, atau semua pilar) di wilayah ${puskesmasName}.`
                  : `Catat hasil kunjungan rumah warga di wilayah ${puskesmasName}. Data yang Anda kirim otomatis masuk ke antrean verifikasi Admin.`}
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

        {/* Home Visit / 5 Pilar STBM Entry Form */}
        <section className="bg-white border border-[#DDE4E0] rounded-2xl p-5 sm:p-7">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-5 border-b border-[#EFF3F1]">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#13201E]">
                {isStbmMode ? 'Input Data 5 Pilar STBM' : 'Input Data Kunjungan Rumah'}
              </h2>
              <p className="text-xs text-[#657570] mt-0.5">
                {isStbmMode
                  ? 'Lengkapi identitas rumah tangga, lalu centang kriteria 5 Pilar STBM yang terpenuhi.'
                  : 'Pilih program layanan terlebih dahulu, lalu lengkapi identitas sasaran dan hasil kunjungan.'}
              </p>
            </div>
            <p className="text-xs font-medium text-[#0F766E]">
              {isStbmMode ? 'Program Kesling · STBM 5 Pilar' : activeDef.cluster}
            </p>
          </div>

          {/* Program Selector (hidden in dedicated 5 Pilar STBM mode) */}
          {!isStbmMode && (
            <div className="mt-5">
              <label className="block text-xs font-medium text-[#43534F] mb-2">
                Program Kunjungan
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {activePrograms.map((prog) => {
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
          )}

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
                  Dusun
                </label>
                <input
                  type="text"
                  value={dusun}
                  onChange={(e) => setDusun(e.target.value)}
                  placeholder="Contoh: Krajan"
                  className="w-full px-3 py-2.5 text-sm bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                  RT / RW
                </label>
                <input
                  type="text"
                  value={rtRw}
                  onChange={(e) => setRtRw(e.target.value)}
                  placeholder="Contoh: RT 02 / RW 01"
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
                <div className="lg:col-span-5">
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
                    No. ERM (Opsional)
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={extra.no_erm ?? ''}
                    onChange={(e) => setExtra((prev) => ({ ...prev, no_erm: e.target.value }))}
                    placeholder="Nomor ERM"
                    className="w-full px-3 py-2.5 text-sm font-mono bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                  />
                </div>

                <div className="lg:col-span-4">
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

                <div className="lg:col-span-4">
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

                <div className="lg:col-span-3">
                  <label className="block text-xs font-medium text-[#43534F] mb-1.5">Usia (Thn)</label>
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

                <div className="lg:col-span-5">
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

            {/* Row 3: Kategori & Detail Khusus Program / 5 Pilar STBM */}
            <div className="pt-4 border-t border-[#EFF3F1]">
              <p className="text-xs font-semibold text-[#13201E] mb-3">
                {isStbmMode
                  ? 'Kriteria 5 Pilar STBM'
                  : `Rincian Program ${activeDef.name}`}
              </p>
              {isStbmMode ? (
                <div className="space-y-4">
                  <StbmPillarsSelector
                    selected={stbmPillars}
                    onChange={setStbmPillars}
                    required
                  />
                  {applicableCriteria.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {applicableCriteria.map((crit) => (
                        <div key={`crit_stbm_${crit.key}`}>
                          <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                            {crit.label}
                          </label>
                          <select
                            value={extra[crit.key] ?? ''}
                            onChange={(e) =>
                              setExtra((prev) => ({ ...prev, [crit.key]: e.target.value }))
                            }
                            className="w-full px-3 py-2.5 text-sm bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                          >
                            <option value="">-- Pilih --</option>
                            {crit.options.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <>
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
                    {TB_SCREENING_FIELDS.filter(
                      (tf) => !activeDef.extraFields.some((f) => f.key === tf.key)
                    ).map((field) => (
                      <div key={field.key}>
                        <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                          {field.label}
                        </label>
                        <select
                          value={extra[field.key] ?? ''}
                          onChange={(e) =>
                            setExtra((prev) => ({ ...prev, [field.key]: e.target.value }))
                          }
                          className="w-full px-3 py-2.5 text-sm bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                        >
                          <option value="">-- Pilih --</option>
                          {field.options?.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                    {applicableCriteria.map((crit) => (
                      <div key={`crit_${crit.key}`}>
                        <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                          {crit.label}
                        </label>
                        <select
                          value={extra[crit.key] ?? ''}
                          onChange={(e) =>
                            setExtra((prev) => ({ ...prev, [crit.key]: e.target.value }))
                          }
                          className="w-full px-3 py-2.5 text-sm bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                        >
                          <option value="">-- Pilih --</option>
                          {crit.options.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                  {showStbmSelector && (
                    <div className="mt-4">
                      <StbmPillarsSelector
                        selected={stbmPillars}
                        onChange={setStbmPillars}
                        compact
                      />
                    </div>
                  )}

                  {/* TTV: Tensi, Nadi, Suhu, TB, BB, LP */}
                  <div className="mt-5 pt-4 border-t border-[#EFF3F1]">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <h4 className="text-xs font-semibold text-[#13201E]">
                        Pemeriksaan TTV (Tensi, Nadi, Suhu, TB, BB, LP)
                      </h4>
                      {(() => {
                        const bmi = calculateBmi(extra.ttv_tb, extra.ttv_bb);
                        if (!bmi) return null;
                        return (
                          <span className="text-[11px] font-medium text-[#0F766E] tabular-nums">
                            IMT: <strong>{bmi.value.toFixed(1)}</strong> ({bmi.category})
                          </span>
                        );
                      })()}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                      {TTV_FIELDS.map((field) => (
                        <div key={field.key}>
                          <label className="block text-[11px] font-medium text-[#43534F] mb-1">
                            {field.label}
                            <span className="text-[10px] font-normal text-[#657570] ml-1">
                              ({field.unit})
                            </span>
                          </label>
                          <input
                            type="text"
                            inputMode={field.inputMode ?? 'text'}
                            value={extra[field.key] ?? ''}
                            onChange={(e) =>
                              setExtra((prev) => ({ ...prev, [field.key]: e.target.value }))
                            }
                            placeholder={field.placeholder}
                            className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E] tabular-nums"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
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

            {/* Upload Foto & Dokumen */}
            <div className="pt-4 border-t border-[#EFF3F1]">
              <AttachmentUploadField
                items={pendingFiles}
                onChange={setPendingFiles}
                title={
                  isStbmMode
                    ? 'Upload Foto & Dokumen 5 Pilar STBM'
                    : 'Upload Foto & Dokumen Kunjungan'
                }
              />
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
                {submitting
                  ? 'Menyimpan...'
                  : isStbmMode
                    ? 'Kirim Data 5 Pilar STBM'
                    : 'Kirim Laporan Kader'}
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
                    <th className="py-3 px-4 whitespace-nowrap">Dusun</th>
                    <th className="py-3 px-4 whitespace-nowrap">RT / RW</th>
                    <th className="py-3 px-4 whitespace-nowrap">Nama Warga</th>
                    <th className="py-3 px-4 whitespace-nowrap">Status</th>
                    <th className="py-3 px-5 whitespace-nowrap text-right">Verifikasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFF3F1] text-xs">
                  {myVisits.map((visit) => {
                    const prog = programMap[visit.program_code];
                    const stbmCount = parseStbmPillars(safeParseExtra(visit.extra_json)).length;
                    return (
                      <tr key={visit.id} className="hover:bg-[#F8FAF9] transition-colors">
                        <td className="py-3 px-5 font-mono text-[#43534F] whitespace-nowrap">
                          {formatDateId(visit.visit_date)}
                        </td>
                        <td className="py-3 px-4 font-medium text-[#13201E] whitespace-nowrap">
                          {stbmCount > 0 ? (
                            <span className="inline-flex items-center gap-1.5 text-[#0F766E]">
                              STBM 5 Pilar ({stbmCount}/5)
                            </span>
                          ) : (
                            prog?.shortName ?? visit.program_code
                          )}
                        </td>
                        <td className="py-3 px-4 text-[#43534F] whitespace-nowrap">
                          {visit.village}
                        </td>
                        <td className="py-3 px-4 text-[#43534F] whitespace-nowrap">
                          {visit.dusun || '-'}
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-[#43534F] whitespace-nowrap">
                          {visit.rt_rw || '-'}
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
