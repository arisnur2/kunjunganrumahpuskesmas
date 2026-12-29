import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPlus,
  Droplets,
  Filter,
  LayoutList,
  RotateCcw,
} from 'lucide-react';
import {
  STATUS_META,
  STBM_PILLARS,
  VILLAGES,
  buildStbmExtraFields,
  combineDusunRtRw,
  formatDateId,
  formatYearMonthLabel,
  getCriteriaForProgram,
  getTodayIso,
  isStbmVisit,
  parseStbmPillars,
  safeParseExtra,
  type CustomCriteriaGroup,
  type Gender,
  type StaffMember,
  type StbmPillarKey,
  type VisitRecord,
  type VisitStatus,
} from '../shared/constants';
import { api, type AuthUser, type VisitPayload } from '../lib/api';
import { StbmPillarsSelector } from './StbmPillarsSelector';
import {
  AttachmentUploadField,
  uploadPendingAttachments,
  type PendingAttachment,
} from './AttachmentUploadField';

interface StbmViewProps {
  yearMonth: string;
  visits: VisitRecord[];
  loading: boolean;
  staff: StaffMember[];
  currentUser: AuthUser;
  customCriteria?: CustomCriteriaGroup[];
  onOpenVisitDetail: (visit: VisitRecord) => void;
  onSaved: (message: string) => Promise<void>;
}

export function StbmView({
  yearMonth,
  visits,
  loading,
  staff,
  currentUser,
  customCriteria = [],
  onOpenVisitDetail,
  onSaved,
}: StbmViewProps) {
  const [subTab, setSubTab] = useState<'rekap' | 'entri'>('rekap');
  const [villageFilter, setVillageFilter] = useState<string>('semua');
  const [pillarFilter, setPillarFilter] = useState<'semua' | StbmPillarKey | 'lengkap'>('semua');

  // Form state for direct 5 Pilar STBM entry
  const [visitDate, setVisitDate] = useState(getTodayIso());
  const [village, setVillage] = useState<string>(VILLAGES[0]);
  const [dusun, setDusun] = useState('');
  const [rtRw, setRtRw] = useState('');
  const [patientName, setPatientName] = useState('');
  const [gender, setGender] = useState<Gender>('L');
  const [age, setAge] = useState('');
  const [phone, setPhone] = useState('');
  const [officerName, setOfficerName] = useState(staff[0]?.name ?? currentUser.name ?? '');
  const [selectedPillars, setSelectedPillars] = useState<StbmPillarKey[]>([]);
  const [pendingFiles, setPendingFiles] = useState<PendingAttachment[]>([]);
  const [extra, setExtra] = useState<Record<string, string>>({});
  const [findings, setFindings] = useState('');
  const [actionTaken, setActionTaken] = useState('');
  const [status, setStatus] = useState<VisitStatus>('selesai');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');

  const applicableCriteria = useMemo(
    () => getCriteriaForProgram(customCriteria, 'kesling'),
    [customCriteria]
  );

  // All STBM visits in selected month (with parsed pillars)
  const allStbmEntries = useMemo(() => {
    return visits
      .filter((v) => isStbmVisit(v))
      .map((visit) => ({
        visit,
        pillars: parseStbmPillars(safeParseExtra(visit.extra_json)),
      }));
  }, [visits]);

  // Filtered entries for KPIs, bars, and table
  const villageFilteredEntries = useMemo(() => {
    if (villageFilter === 'semua') return allStbmEntries;
    return allStbmEntries.filter((e) => e.visit.village === villageFilter);
  }, [allStbmEntries, villageFilter]);

  const filteredEntries = useMemo(() => {
    if (pillarFilter === 'semua') return villageFilteredEntries;
    if (pillarFilter === 'lengkap') {
      return villageFilteredEntries.filter((e) => e.pillars.length === STBM_PILLARS.length);
    }
    return villageFilteredEntries.filter((e) => e.pillars.includes(pillarFilter));
  }, [villageFilteredEntries, pillarFilter]);

  // KPI calculations based on village filter
  const kpi = useMemo(() => {
    const total = villageFilteredEntries.length;
    const lengkap = villageFilteredEntries.filter(
      (e) => e.pillars.length === STBM_PILLARS.length
    ).length;
    const desaSet = new Set(
      allStbmEntries
        .filter((e) => VILLAGES.includes(e.visit.village as (typeof VILLAGES)[number]))
        .map((e) => e.visit.village)
    );
    const pillarCounts = STBM_PILLARS.map((p) => {
      const count = villageFilteredEntries.filter((e) => e.pillars.includes(p.key)).length;
      const pct = total > 0 ? Math.round((count / total) * 100) : 0;
      return { ...p, count, pct };
    });
    const lowest =
      total > 0
        ? [...pillarCounts].sort((a, b) => a.pct - b.pct || a.number - b.number)[0]
        : null;
    return { total, lengkap, desaTerpantau: desaSet.size, pillarCounts, lowest };
  }, [villageFilteredEntries, allStbmEntries]);

  // 12-desa recap matrix (always calculated over full month so user can click any desa)
  const villageMatrix = useMemo(() => {
    return VILLAGES.map((desa) => {
      const rows = allStbmEntries.filter((e) => e.visit.village === desa);
      const countsByPillar: Record<StbmPillarKey, number> = {
        sbs: 0,
        ctps: 0,
        pamm_rt: 0,
        ps_rt: 0,
        plc_rt: 0,
      };
      let fullCount = 0;
      for (const row of rows) {
        if (row.pillars.length === STBM_PILLARS.length) fullCount += 1;
        for (const key of row.pillars) {
          countsByPillar[key] += 1;
        }
      }
      return {
        desa,
        total: rows.length,
        countsByPillar,
        fullCount,
      };
    });
  }, [allStbmEntries]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');

    if (selectedPillars.length === 0) {
      setFormError('Pilih minimal 1 kriteria dari 5 Pilar STBM (bisa salah satu, beberapa, atau semua).');
      return;
    }

    const stbmExtra = buildStbmExtraFields(selectedPillars);
    const payload: VisitPayload = {
      visit_date: visitDate,
      program_code: 'kesling',
      village,
      dusun: dusun.trim(),
      rt_rw: rtRw.trim(),
      dusun_rt_rw: combineDusunRtRw(dusun, rtRw),
      patient_name: patientName.trim(),
      nik: '',
      gender,
      age: age.trim() === '' ? null : Number(age),
      phone: phone.trim(),
      officer_name: officerName.trim() || currentUser.name || 'Petugas Kesling',
      category: 'STBM 5 Pilar',
      findings: findings.trim(),
      action_taken: actionTaken.trim(),
      status,
      extra: {
        ...extra,
        ...stbmExtra,
      },
    };

    setSubmitting(true);
    try {
      const res = await api.createVisit(payload);
      let attachNote = '';
      if (res.item?.id && pendingFiles.length > 0) {
        const up = await uploadPendingAttachments(res.item.id, pendingFiles);
        if (up.uploaded > 0) attachNote = ` beserta ${up.uploaded} lampiran`;
        if (up.failed.length > 0) {
          setFormError(`Data STBM tersimpan, namun sebagian lampiran gagal: ${up.failed.join(', ')}`);
        }
      }
      const msg = `Data 5 Pilar STBM untuk ${payload.patient_name} (${stbmExtra.stbm_jumlah} pilar)${attachNote} berhasil disimpan.`;
      setPatientName('');
      setAge('');
      setPhone('');
      setDusun('');
      setRtRw('');
      setFindings('');
      setActionTaken('');
      setSelectedPillars([]);
      setPendingFiles([]);
      setExtra({});
      setStatus('selesai');
      setFormSuccess(msg);
      await onSaved(msg);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan data 5 Pilar STBM.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner + Sub-tab Switcher */}
      <section className="bg-white border border-[#DDE4E0] rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-[#E8F3F1] text-[#0F766E] flex items-center justify-center shrink-0">
            <Droplets className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold text-[#13201E]">
              Sanitasi Total Berbasis Masyarakat (5 Pilar STBM)
            </h2>
            <p className="text-xs text-[#657570] mt-0.5 leading-relaxed">
              Pantau dan catat pemenuhan 5 pilar STBM di 12 desa binaan UPT Puskesmas Kebonagung
              untuk periode <span className="font-medium text-[#0F766E]">{formatYearMonthLabel(yearMonth)}</span>.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex bg-[#F3F6F5] border border-[#DDE4E0] rounded-xl p-1">
            <button
              type="button"
              onClick={() => setSubTab('rekap')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                subTab === 'rekap'
                  ? 'bg-white text-[#13201E] shadow-xs'
                  : 'text-[#657570] hover:text-[#13201E]'
              }`}
            >
              <LayoutList className="w-3.5 h-3.5" />
              Rekap & Monitoring
            </button>
            <button
              type="button"
              onClick={() => setSubTab('entri')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                subTab === 'entri'
                  ? 'bg-[#0F766E] text-white'
                  : 'text-[#657570] hover:text-[#13201E]'
              }`}
            >
              <ClipboardPlus className="w-3.5 h-3.5" />
              Entri 5 Pilar STBM
            </button>
          </div>
        </div>
      </section>

      {subTab === 'rekap' ? (
        <div className="space-y-6">
          {/* Filter Bar */}
          <section className="bg-white border border-[#DDE4E0] rounded-xl p-4 flex flex-wrap items-end gap-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#43534F] pb-2">
              <Filter className="w-4 h-4 text-[#0F766E]" />
              <span>Filter Data</span>
            </div>

            <div className="w-full sm:w-56">
              <label className="block text-[11px] font-medium text-[#657570] mb-1">
                Wilayah / Desa
              </label>
              <select
                value={villageFilter}
                onChange={(e) => setVillageFilter(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
              >
                <option value="semua">Semua Desa (12)</option>
                {VILLAGES.map((d) => {
                  const count = allStbmEntries.filter((e) => e.visit.village === d).length;
                  return (
                    <option key={d} value={d}>
                      {d} ({count})
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="w-full sm:w-72">
              <label className="block text-[11px] font-medium text-[#657570] mb-1">
                Kriteria Pilar STBM
              </label>
              <select
                value={pillarFilter}
                onChange={(e) =>
                  setPillarFilter(e.target.value as 'semua' | StbmPillarKey | 'lengkap')
                }
                className="w-full px-3 py-2 text-xs bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
              >
                <option value="semua">Semua Kriteria Pilar</option>
                <option value="lengkap">Lengkap Semua 5 Pilar (5/5)</option>
                {STBM_PILLARS.map((p) => (
                  <option key={p.key} value={p.key}>
                    Pilar {p.number}: {p.label}
                  </option>
                ))}
              </select>
            </div>

            {(villageFilter !== 'semua' || pillarFilter !== 'semua') && (
              <button
                type="button"
                onClick={() => {
                  setVillageFilter('semua');
                  setPillarFilter('semua');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F766E] bg-[#E8F3F1] hover:bg-[#D5EBE7] rounded-lg transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Filter
              </button>
            )}

            <button
              type="button"
              onClick={() => setSubTab('entri')}
              className="sm:ml-auto inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D615B] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ClipboardPlus className="w-3.5 h-3.5" />
              Entri 5 Pilar STBM
            </button>
          </section>

          {/* KPI Strip */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#DDE4E0] rounded-xl p-5">
              <p className="text-xs font-medium text-[#657570]">Total Kunjungan STBM</p>
              <p className="mt-2 font-display text-3xl font-bold text-[#13201E] tabular-nums">
                {kpi.total}
              </p>
              <p className="mt-1 text-[11px] text-[#657570]">
                {villageFilter === 'semua' ? 'Seluruh wilayah kerja' : `Desa ${villageFilter}`}
              </p>
            </div>

            <div className="bg-white border border-[#DDE4E0] rounded-xl p-5">
              <p className="text-xs font-medium text-[#657570]">Rumah Lengkap 5 Pilar</p>
              <p className="mt-2 font-display text-3xl font-bold text-[#0F766E] tabular-nums">
                {kpi.lengkap}
              </p>
              <p className="mt-1 text-[11px] text-[#657570]">
                {kpi.total > 0
                  ? `${Math.round((kpi.lengkap / kpi.total) * 100)}% dari kunjungan STBM`
                  : 'Belum ada data bulan ini'}
              </p>
            </div>

            <div className="bg-white border border-[#DDE4E0] rounded-xl p-5">
              <p className="text-xs font-medium text-[#657570]">Desa Terpantau</p>
              <p className="mt-2 font-display text-3xl font-bold text-[#13201E] tabular-nums">
                {kpi.desaTerpantau}{' '}
                <span className="text-base font-medium text-[#657570]">/ {VILLAGES.length}</span>
              </p>
              <p className="mt-1 text-[11px] text-[#657570]">Cakupan desa bulan ini</p>
            </div>

            <div className="bg-white border border-[#DDE4E0] rounded-xl p-5">
              <p className="text-xs font-medium text-[#657570]">Pilar Perlu Fokus</p>
              <p className="mt-2 font-display text-lg font-bold text-[#B45309] leading-snug">
                {kpi.lowest ? `${kpi.lowest.shortLabel} (${kpi.lowest.pct}%)` : '-'}
              </p>
              <p className="mt-1 text-[11px] text-[#657570] truncate">
                {kpi.lowest ? kpi.lowest.label : 'Menunggu data kunjungan'}
              </p>
            </div>
          </section>

          {/* 5 Pillar Fulfillment Bars */}
          <section className="bg-white border border-[#DDE4E0] rounded-xl p-5 sm:p-6">
            <div className="flex items-center justify-between gap-4 mb-4">
              <div>
                <h3 className="font-display text-base font-semibold text-[#13201E]">
                  Capaian Pemenuhan 5 Pilar STBM
                </h3>
                <p className="text-xs text-[#657570] mt-0.5">
                  Persentase rumah tangga yang memenuhi masing-masing pilar dari total kunjungan STBM.
                </p>
              </div>
            </div>

            <div className="space-y-4">
              {kpi.pillarCounts.map((p) => (
                <div key={p.key} className="space-y-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        setPillarFilter((cur) => (cur === p.key ? 'semua' : p.key))
                      }
                      className="text-left font-medium text-[#13201E] hover:text-[#0F766E] transition-colors cursor-pointer"
                    >
                      <span className="font-mono text-[11px] text-[#657570] mr-2">
                        Pilar {p.number}
                      </span>
                      {p.label}
                    </button>
                    <span className="font-mono text-xs tabular-nums text-[#43534F] shrink-0">
                      <strong className="text-[#13201E]">{p.count}</strong> / {kpi.total} rumah ({p.pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-[#EFF3F1] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${p.pct}%`,
                        backgroundColor: p.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 12-Desa Matrix */}
          <section className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
            <div className="px-5 sm:px-6 py-4 border-b border-[#EFF3F1]">
              <h3 className="font-display text-base font-semibold text-[#13201E]">
                Rekap 5 Pilar STBM per Desa (12 Desa Binaan)
              </h3>
              <p className="text-xs text-[#657570] mt-0.5">
                Klik nama desa untuk memfilter daftar kunjungan rumah di desa tersebut.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F8FAF9] border-b border-[#DDE4E0] text-[11px] font-semibold text-[#657570]">
                    <th className="py-3 px-5 whitespace-nowrap">Desa</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">Kunjungan</th>
                    {STBM_PILLARS.map((p) => (
                      <th
                        key={p.key}
                        title={p.label}
                        className="py-3 px-3 text-right whitespace-nowrap"
                      >
                        {p.shortLabel}
                      </th>
                    ))}
                    <th className="py-3 px-5 text-right whitespace-nowrap">Lengkap 5 Pilar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFF3F1]">
                  {villageMatrix.map((row) => {
                    const active = villageFilter === row.desa;
                    return (
                      <tr
                        key={row.desa}
                        onClick={() =>
                          setVillageFilter((cur) => (cur === row.desa ? 'semua' : row.desa))
                        }
                        className={`cursor-pointer transition-colors ${
                          active ? 'bg-[#E8F3F1]/70' : 'hover:bg-[#F8FAF9]'
                        }`}
                      >
                        <td className="py-3 px-5 font-medium text-[#13201E] whitespace-nowrap">
                          {row.desa}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#13201E] font-semibold">
                          {row.total}
                        </td>
                        {STBM_PILLARS.map((p) => (
                          <td
                            key={p.key}
                            className={`py-3 px-3 text-right font-mono tabular-nums ${
                              row.countsByPillar[p.key] > 0
                                ? 'text-[#13201E] font-medium'
                                : 'text-[#9BA8A3]'
                            }`}
                          >
                            {row.countsByPillar[p.key]}
                          </td>
                        ))}
                        <td
                          className={`py-3 px-5 text-right font-mono tabular-nums font-semibold ${
                            row.fullCount > 0 ? 'text-[#0F766E]' : 'text-[#9BA8A3]'
                          }`}
                        >
                          {row.fullCount}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* STBM Visit Records List */}
          <section className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
            <div className="px-5 sm:px-6 py-4 border-b border-[#EFF3F1] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-semibold text-[#13201E]">
                  Daftar Kunjungan 5 Pilar STBM
                </h3>
                <p className="text-xs text-[#657570] mt-0.5">
                  Menampilkan {filteredEntries.length} kunjungan
                  {villageFilter !== 'semua' ? ` di Desa ${villageFilter}` : ''}
                </p>
              </div>
            </div>

            {loading ? (
              <div className="p-8 text-center text-xs text-[#657570]">
                Memuat data 5 Pilar STBM...
              </div>
            ) : filteredEntries.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-medium text-[#13201E]">
                  Belum ada catatan 5 Pilar STBM untuk filter ini
                </p>
                <p className="text-xs text-[#657570]">
                  Gunakan tab Entri 5 Pilar STBM untuk mencatat hasil kunjungan rumah baru.
                </p>
                <button
                  type="button"
                  onClick={() => setSubTab('entri')}
                  className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D615B] rounded-lg cursor-pointer"
                >
                  <ClipboardPlus className="w-3.5 h-3.5" />
                  Mulai Entri STBM
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F8FAF9] border-b border-[#DDE4E0] text-[11px] font-semibold text-[#657570]">
                      <th className="py-3 px-5 whitespace-nowrap">Tanggal</th>
                      <th className="py-3 px-4 whitespace-nowrap">Pasien / KK</th>
                      <th className="py-3 px-4 whitespace-nowrap">Desa</th>
                      <th className="py-3 px-4 whitespace-nowrap">Dusun</th>
                      <th className="py-3 px-4 whitespace-nowrap">RT / RW</th>
                      <th className="py-3 px-4 whitespace-nowrap">Pilar Terpenuhi</th>
                      <th className="py-3 px-5 whitespace-nowrap text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFF3F1]">
                    {filteredEntries.map(({ visit, pillars }) => {
                      const st = STATUS_META[visit.status];
                      const shortLabels = STBM_PILLARS.filter((p) => pillars.includes(p.key))
                        .map((p) => p.shortLabel)
                        .join(', ');
                      return (
                        <tr
                          key={visit.id}
                          onClick={() => onOpenVisitDetail(visit)}
                          className="hover:bg-[#F8FAF9] cursor-pointer transition-colors"
                        >
                          <td className="py-3 px-5 font-mono text-[#43534F] whitespace-nowrap">
                            {formatDateId(visit.visit_date)}
                          </td>
                          <td className="py-3 px-4 font-medium text-[#13201E] whitespace-nowrap">
                            {visit.patient_name}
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
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              <span
                                className={`font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                                  pillars.length === STBM_PILLARS.length
                                    ? 'text-[#0F766E]'
                                    : 'text-[#13201E]'
                                }`}
                              >
                                {pillars.length}/5
                              </span>
                              <span className="text-[#43534F] truncate max-w-[260px]" title={shortLabels}>
                                {shortLabels || 'Belum dirinci'}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-5 whitespace-nowrap text-right font-medium">
                            <span style={{ color: st?.color }}>{st?.label ?? visit.status}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : (
        /* Direct Entry Form Tab */
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-[#DDE4E0] rounded-2xl p-5 sm:p-7 space-y-6 max-w-5xl"
        >
          <div className="pb-4 border-b border-[#EFF3F1]">
            <h3 className="font-display text-base font-semibold text-[#13201E]">
              Formulir Entri Kunjungan Rumah — 5 Pilar STBM
            </h3>
            <p className="text-xs text-[#657570] mt-0.5">
              Otomatis tercatat pada Program Kesehatan Lingkungan (Kesling) dengan kategori STBM 5 Pilar.
            </p>
          </div>

          {formError && (
            <div className="flex items-start gap-2.5 px-4 py-3 rounded-lg bg-[#FDEEEF] border border-[#F5C2C7] text-[#BE123C] text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}
          {formSuccess && (
            <div className="flex items-start gap-2.5 px-4 py-3 rounded-lg bg-[#ECF7F0] border border-[#BBE5C8] text-[#15803D] text-xs">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formSuccess}</span>
            </div>
          )}

          {/* Section 1: Wilayah & Identitas */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                Tanggal Kunjungan *
              </label>
              <input
                type="date"
                required
                value={visitDate}
                onChange={(e) => setVisitDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                Desa / Wilayah Kerja *
              </label>
              <select
                required
                value={village}
                onChange={(e) => setVillage(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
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
                className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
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
                className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                Nama Pasien / Kepala Keluarga *
              </label>
              <input
                type="text"
                required
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                placeholder="Nama kepala keluarga / responden"
                className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                  L / P *
                </label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as Gender)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                >
                  <option value="L">Laki-laki</option>
                  <option value="P">Perempuan</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                  Usia (th)
                </label>
                <input
                  type="number"
                  min={0}
                  max={130}
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  placeholder="0–120"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                No. Telepon / WA (opsional)
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="08xxxxxxxxxx"
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#DDE4E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-2">
              <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                Petugas / Sanitarian / Kader Pelaksana *
              </label>
              <input
                type="text"
                required
                list="stbm-staff-options"
                value={officerName}
                onChange={(e) => setOfficerName(e.target.value)}
                placeholder="Pilih atau ketik nama petugas"
                className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
              />
              <datalist id="stbm-staff-options">
                {staff.map((s) => (
                  <option key={s.id} value={s.name} />
                ))}
              </datalist>
            </div>
          </div>

          {/* Section 2: 5 Pilar STBM Multi-Select */}
          <div className="pt-4 border-t border-[#EFF3F1]">
            <StbmPillarsSelector
              selected={selectedPillars}
              onChange={setSelectedPillars}
              required
            />
          </div>

          {/* Custom Admin Criteria for Kesling (if any) */}
          {applicableCriteria.length > 0 && (
            <div className="pt-4 border-t border-[#EFF3F1]">
              <h4 className="text-xs font-semibold text-[#13201E] mb-3">
                Kriteria Pilihan Tambahan
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {applicableCriteria.map((crit) => (
                  <div key={crit.key}>
                    <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                      {crit.label}
                    </label>
                    <select
                      value={extra[crit.key] ?? ''}
                      onChange={(e) =>
                        setExtra((prev) => ({ ...prev, [crit.key]: e.target.value }))
                      }
                      className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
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
            </div>
          )}

          {/* Section 3: Temuan, Tindakan, Status */}
          <div className="pt-4 border-t border-[#EFF3F1] space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                  Temuan Sanitasi Lingkungan
                </label>
                <textarea
                  rows={3}
                  value={findings}
                  onChange={(e) => setFindings(e.target.value)}
                  placeholder="Contoh: Jamban sehat tersedia, namun SPAL masih terbuka..."
                  className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                  Edukasi / Pemicuan / Intervensi
                </label>
                <textarea
                  rows={3}
                  value={actionTaken}
                  onChange={(e) => setActionTaken(e.target.value)}
                  placeholder="Contoh: Edukasi CTPS dan pembuatan lubang resapan limbah..."
                  className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#43534F] mb-2">
                Status Tindak Lanjut *
              </label>
              <div className="flex flex-wrap gap-2">
                {[
                  { val: 'selesai' as const, label: 'Selesai', desc: 'Tersertifikasi / tuntas' },
                  { val: 'tindak_lanjut' as const, label: 'Perlu Tindak Lanjut', desc: 'Pantau perbaikan pilar' },
                  { val: 'rujukan' as const, label: 'Rujukan Puskesmas', desc: 'Intervensi lintas sektor' },
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => setStatus(opt.val)}
                    className={`px-4 py-2 text-left rounded-lg border transition-colors cursor-pointer ${
                      status === opt.val
                        ? opt.val === 'selesai'
                          ? 'bg-[#ECF7F0] border-[#15803D] text-[#15803D]'
                          : opt.val === 'tindak_lanjut'
                            ? 'bg-[#FEF6E7] border-[#B45309] text-[#B45309]'
                            : 'bg-[#FDEEEF] border-[#BE123C] text-[#BE123C]'
                        : 'bg-white border-[#DDE4E0] text-[#43534F] hover:bg-[#F6F8F7]'
                    }`}
                  >
                    <p className="text-xs font-semibold whitespace-nowrap">{opt.label}</p>
                    <p className="text-[11px] opacity-80">{opt.desc}</p>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Upload Foto & Dokumen */}
          <div className="pt-4 border-t border-[#EFF3F1]">
            <AttachmentUploadField
              items={pendingFiles}
              onChange={setPendingFiles}
              title="Upload Foto & Dokumen 5 Pilar STBM"
            />
          </div>

          <div className="pt-4 border-t border-[#EFF3F1] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setSubTab('rekap')}
              className="px-4 py-2.5 text-xs font-medium text-[#43534F] hover:bg-[#EFF3F1] rounded-lg transition-colors cursor-pointer"
            >
              Lihat Rekap
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D615B] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {submitting ? 'Menyimpan...' : 'Simpan Data 5 Pilar STBM'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
