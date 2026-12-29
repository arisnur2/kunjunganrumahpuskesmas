import { useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  ClipboardList,
  MapPin,
  Plus,
  Stethoscope,
  Target,
  TrendingDown,
  TrendingUp,
  Minus,
} from 'lucide-react';
import {
  PROGRAMS,
  STATUS_META,
  buildProgramMap,
  formatDateId,
  formatYearMonthLabel,
  type MonthlySummaryResponse,
  type ProgramDef,
  type VisitRecord,
} from '../shared/constants';

interface OverviewViewProps {
  summary: MonthlySummaryResponse | null;
  recentVisits: VisitRecord[];
  loading: boolean;
  programs?: ProgramDef[];
  selectedProgram: string;
  onSelectProgram: (code: string) => void;
  onOpenVisitDetail: (visit: VisitRecord) => void;
  onNavigateTab: (tab: 'input' | 'data' | 'recap' | 'programs' | 'admin') => void;
}

export function OverviewView({
  summary,
  recentVisits,
  loading,
  programs = PROGRAMS,
  selectedProgram,
  onSelectProgram,
  onOpenVisitDetail,
  onNavigateTab,
}: OverviewViewProps) {
  const [chartType, setChartType] = useState<'area' | 'bar' | 'stacked'>('area');
  const programMap = buildProgramMap(programs);

  if (loading && !summary) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-44 bg-white border border-[#DDE4E0] rounded-2xl" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 bg-white border border-[#DDE4E0] rounded-2xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 h-80 bg-white border border-[#DDE4E0] rounded-2xl" />
          <div className="lg:col-span-4 h-80 bg-white border border-[#DDE4E0] rounded-2xl" />
        </div>
      </div>
    );
  }

  if (!summary) {
    return (
      <div className="bg-white border border-[#DDE4E0] rounded-2xl p-10 text-center">
        <p className="text-sm text-[#43534F]">Data ringkasan belum tersedia untuk periode ini.</p>
      </div>
    );
  }

  const delta = summary.totalVisits - summary.previousMonthTotal;
  const deltaPct =
    summary.previousMonthTotal > 0
      ? Math.round((delta / summary.previousMonthTotal) * 100)
      : summary.totalVisits > 0
        ? 100
        : 0;
  const activeProgDef =
    selectedProgram !== 'semua' ? programMap[selectedProgram] : null;
  const chartColor = activeProgDef?.chartColor ?? '#0F766E';
  const topVillages = summary.villageSummary.filter((v) => v.total > 0).slice(0, 8);
  const followupAndReferral = summary.statusCounts.tindak_lanjut + summary.statusCounts.rujukan;
  const villagePct =
    summary.totalVillages > 0
      ? Math.round((summary.villagesCovered / summary.totalVillages) * 100)
      : 0;
  const verifiedPct =
    summary.totalVisits > 0 ? Math.round((summary.verifiedCount / summary.totalVisits) * 100) : 0;

  const statusData = [
    { name: 'Selesai', value: summary.statusCounts.selesai, color: '#15803D' },
    { name: 'Perlu Tindak Lanjut', value: summary.statusCounts.tindak_lanjut, color: '#D97706' },
    { name: 'Rujukan Puskesmas', value: summary.statusCounts.rujukan, color: '#BE123C' },
  ];

  return (
    <div className="space-y-6">
      {/* Row 0: Photographic Civic Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-[#0D2926] border border-[#0D2926]/10 min-h-[184px] flex items-center">
        <img
          src="/src/assets/images/puskesmas_kebonagung_exterior_1798466516675.jpg"
          alt="UPT Puskesmas Kebonagung Kabupaten Pacitan"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#092825]/92 via-[#0C3E39]/78 to-[#0C3E39]/30" />

        <div className="relative w-full px-6 py-7 sm:px-8 sm:py-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-[#99F6E4]">
              UPT Puskesmas Kebonagung · Kabupaten Pacitan · {formatYearMonthLabel(summary.yearMonth)}
            </p>
            <h2 className="mt-1.5 font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight text-balance leading-tight">
              Pemantauan Kunjungan Rumah Terpadu
            </h2>
            <p className="mt-2 text-xs sm:text-sm text-[#D7ECE8] max-w-xl leading-relaxed">
              Pantau realisasi 10 program layanan lapangan, grafik tren harian, sebaran 12 desa binaan, pemetaan wilayah, dan laporan bulanan siap ekspor Excel.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateTab('input')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-[#0D2926] bg-white hover:bg-[#E8F3F1] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Catat Kunjungan
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('recap')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-white/12 hover:bg-white/20 border border-white/25 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Rekap Bulanan
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* Row 1: 4 Elevated-Visual Flat KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#DDE4E0] rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3">
            <p className="text-xs font-medium text-[#657570]">Total Kunjungan</p>
            <div className="w-9 h-9 rounded-xl bg-[#E8F3F1] text-[#0F766E] flex items-center justify-center shrink-0">
              <ClipboardList className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-2 font-display text-3xl font-bold text-[#13201E] tabular-nums tracking-tight">
            {summary.totalVisits.toLocaleString('id-ID')}
          </p>
          <div className="mt-3 flex items-center gap-1.5 text-xs">
            {delta > 0 ? (
              <TrendingUp className="w-3.5 h-3.5 text-[#15803D]" />
            ) : delta < 0 ? (
              <TrendingDown className="w-3.5 h-3.5 text-[#BE123C]" />
            ) : (
              <Minus className="w-3.5 h-3.5 text-[#657570]" />
            )}
            <span
              className={`font-medium tabular-nums ${
                delta > 0 ? 'text-[#15803D]' : delta < 0 ? 'text-[#BE123C]' : 'text-[#657570]'
              }`}
            >
              {delta >= 0 ? `+${delta}` : delta} ({deltaPct >= 0 ? `+${deltaPct}%` : `${deltaPct}%`})
            </span>
            <span className="text-[#657570]">vs bulan lalu</span>
          </div>
        </div>

        <div className="bg-white border border-[#DDE4E0] rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3">
            <p className="text-xs font-medium text-[#657570]">Capaian Target</p>
            <div className="w-9 h-9 rounded-xl bg-[#EFF6FF] text-[#0284C7] flex items-center justify-center shrink-0">
              <Target className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-2 font-display text-3xl font-bold text-[#13201E] tabular-nums tracking-tight">
            {summary.achievementPct}%
          </p>
          <div className="mt-3">
            <div className="h-1.5 bg-[#EFF3F1] rounded-full overflow-hidden mb-1.5">
              <div
                className="h-full bg-[#0F766E] rounded-full transition-all duration-300"
                style={{ width: `${Math.min(summary.achievementPct, 100)}%` }}
              />
            </div>
            <p className="text-[11px] text-[#657570] tabular-nums">
              {summary.totalVisits} dari {summary.totalTarget} sasaran bulanan
            </p>
          </div>
        </div>

        <div className="bg-white border border-[#DDE4E0] rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3">
            <p className="text-xs font-medium text-[#657570]">Tindak Lanjut & Rujukan</p>
            <div className="w-9 h-9 rounded-xl bg-[#FEF6E7] text-[#B45309] flex items-center justify-center shrink-0">
              <Stethoscope className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-2 font-display text-3xl font-bold text-[#13201E] tabular-nums tracking-tight">
            {followupAndReferral.toLocaleString('id-ID')}
          </p>
          <p className="mt-3 text-xs tabular-nums">
            <span className="text-[#B45309] font-medium">{summary.statusCounts.tindak_lanjut} pantau</span>
            <span className="mx-1.5 text-[#C5D0CB]">·</span>
            <span className="text-[#BE123C] font-medium">{summary.statusCounts.rujukan} rujukan</span>
          </p>
        </div>

        <div className="bg-white border border-[#DDE4E0] rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3">
            <p className="text-xs font-medium text-[#657570]">Cakupan Desa</p>
            <div className="w-9 h-9 rounded-xl bg-[#ECF7F0] text-[#15803D] flex items-center justify-center shrink-0">
              <MapPin className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-2 font-display text-3xl font-bold text-[#13201E] tabular-nums tracking-tight">
            {summary.villagesCovered}
            <span className="text-lg font-medium text-[#657570]"> / {summary.totalVillages}</span>
          </p>
          <div className="mt-3">
            <div className="h-1.5 bg-[#EFF3F1] rounded-full overflow-hidden mb-1.5">
              <div
                className="h-full bg-[#15803D] rounded-full transition-all duration-300"
                style={{ width: `${Math.min(villagePct, 100)}%` }}
              />
            </div>
            <p className="text-[11px] text-[#657570] tabular-nums">
              {verifiedPct}% laporan sudah diverifikasi admin
            </p>
          </div>
        </div>
      </div>

      {/* Row 2: Daily Trend Chart (8 cols) + Status Donut Chart (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <section className="xl:col-span-8 bg-white border border-[#DDE4E0] rounded-2xl p-5 sm:p-6 flex flex-col">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-5 border-b border-[#EFF3F1]">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#13201E]">
                Grafik Tren Kunjungan Harian
              </h2>
              <p className="text-xs text-[#657570] mt-0.5">
                {activeProgDef ? activeProgDef.name : `Gabungan ${programs.length} program kunjungan rumah`} ·{' '}
                {formatYearMonthLabel(summary.yearMonth)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedProgram}
                onChange={(e) => onSelectProgram(e.target.value)}
                aria-label="Filter program pada grafik tren"
                className="px-3 py-1.5 text-xs font-medium bg-[#F3F6F5] border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 cursor-pointer"
              >
                <option value="semua">Semua Program ({programs.length})</option>
                {programs.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>

              <div className="flex items-center p-0.5 bg-[#EFF3F1] rounded-lg">
                {[
                  { id: 'area' as const, label: 'Area' },
                  { id: 'bar' as const, label: 'Batang' },
                  { id: 'stacked' as const, label: 'Status' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setChartType(opt.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      chartType === opt.id
                        ? 'bg-white text-[#13201E] border border-[#DDE4E0]'
                        : 'text-[#657570] hover:text-[#13201E]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-5 h-72 w-full flex-1">
            <ResponsiveContainer width="100%" height="100%">
              {chartType === 'area' ? (
                <AreaChart
                  data={summary.dailyTrend}
                  margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="visitAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={chartColor} stopOpacity={0.28} />
                      <stop offset="95%" stopColor={chartColor} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8EEEC" vertical={false} />
                  <XAxis
                    dataKey="day"
                    tick={{ fill: '#657570', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    axisLine={{ stroke: '#DDE4E0' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#657570', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const row = payload[0].payload;
                      return (
                        <div className="bg-white border border-[#DDE4E0] rounded-xl px-3.5 py-2.5 text-xs">
                          <p className="font-semibold text-[#13201E] mb-1">
                            {formatDateId(String(row.date))}
                          </p>
                          <p className="text-[#0F766E] font-semibold tabular-nums">
                            Total Kunjungan: {row.total}
                          </p>
                          <p className="text-[#43534F] tabular-nums mt-0.5">
                            Selesai {row.selesai} · Pantau {row.tindak_lanjut} · Rujuk {row.rujukan}
                          </p>
                        </div>
                      );
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="total"
                    stroke={chartColor}
                    strokeWidth={2.5}
                    fill="url(#visitAreaGrad)"
                    activeDot={{ r: 5, fill: chartColor, stroke: '#ffffff', strokeWidth: 2 }}
                  />
                </AreaChart>
              ) : chartType === 'bar' ? (
                <BarChart
                  data={summary.dailyTrend}
                  margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8EEEC" vertical={false} />
                  <XAxis
                    dataKey="day"
                    tick={{ fill: '#657570', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    axisLine={{ stroke: '#DDE4E0' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#657570', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: '#EFF3F1' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const row = payload[0].payload;
                      return (
                        <div className="bg-white border border-[#DDE4E0] rounded-xl px-3.5 py-2.5 text-xs">
                          <p className="font-semibold text-[#13201E] mb-1">
                            {formatDateId(String(row.date))}
                          </p>
                          <p className="text-[#0F766E] font-semibold tabular-nums">
                            Total Kunjungan: {row.total}
                          </p>
                          <p className="text-[#43534F] tabular-nums mt-0.5">
                            Selesai {row.selesai} · Pantau {row.tindak_lanjut} · Rujuk {row.rujukan}
                          </p>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="total" fill={chartColor} radius={[5, 5, 0, 0]} maxBarSize={22} />
                </BarChart>
              ) : (
                <BarChart
                  data={summary.dailyTrend}
                  margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8EEEC" vertical={false} />
                  <XAxis
                    dataKey="day"
                    tick={{ fill: '#657570', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    axisLine={{ stroke: '#DDE4E0' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#657570', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: '#EFF3F1' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const row = payload[0].payload;
                      return (
                        <div className="bg-white border border-[#DDE4E0] rounded-xl px-3.5 py-2.5 text-xs">
                          <p className="font-semibold text-[#13201E] mb-1">
                            {formatDateId(String(row.date))}
                          </p>
                          <p className="text-[#15803D] tabular-nums">Selesai: {row.selesai}</p>
                          <p className="text-[#B45309] tabular-nums">Tindak lanjut: {row.tindak_lanjut}</p>
                          <p className="text-[#BE123C] tabular-nums">Rujukan: {row.rujukan}</p>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="selesai" stackId="a" fill="#15803D" maxBarSize={22} />
                  <Bar dataKey="tindak_lanjut" stackId="a" fill="#D97706" maxBarSize={22} />
                  <Bar dataKey="rujukan" stackId="a" fill="#BE123C" radius={[4, 4, 0, 0]} maxBarSize={22} />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </section>

        {/* Status Donut Chart */}
        <section className="xl:col-span-4 bg-white border border-[#DDE4E0] rounded-2xl p-5 sm:p-6 flex flex-col justify-between">
          <div className="pb-4 border-b border-[#EFF3F1]">
            <h2 className="font-display text-lg font-semibold text-[#13201E]">
              Komposisi Tindak Lanjut
            </h2>
            <p className="text-xs text-[#657570] mt-0.5">
              Distribusi hasil penanganan kunjungan bulan ini
            </p>
          </div>

          <div className="relative h-52 my-2">
            {summary.totalVisits === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[#657570]">
                Belum ada data
              </div>
            ) : (
              <>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={statusData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={58}
                      outerRadius={82}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {statusData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const d = payload[0].payload;
                        const pct =
                          summary.totalVisits > 0
                            ? Math.round((d.value / summary.totalVisits) * 100)
                            : 0;
                        return (
                          <div className="bg-white border border-[#DDE4E0] rounded-lg px-3 py-2 text-xs">
                            <p className="font-semibold text-[#13201E]">{d.name}</p>
                            <p className="tabular-nums text-[#43534F] mt-0.5">
                              {d.value} kunjungan ({pct}%)
                            </p>
                          </div>
                        );
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-display text-2xl font-bold text-[#13201E] tabular-nums">
                    {summary.totalVisits}
                  </span>
                  <span className="text-[11px] text-[#657570]">Kunjungan</span>
                </div>
              </>
            )}
          </div>

          <div className="space-y-2.5 pt-3 border-t border-[#EFF3F1]">
            {statusData.map((item) => {
              const pct =
                summary.totalVisits > 0
                  ? Math.round((item.value / summary.totalVisits) * 100)
                  : 0;
              return (
                <div key={item.name} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: item.color }}
                      aria-hidden="true"
                    />
                    <span className="text-[#43534F] truncate">{item.name}</span>
                  </div>
                  <div className="font-mono tabular-nums shrink-0">
                    <span className="font-semibold text-[#13201E]">{item.value}</span>
                    <span className="text-[#657570] ml-1.5">({pct}%)</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Row 3: Realisasi 10 Program + Sebaran Desa */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-7 bg-white border border-[#DDE4E0] rounded-2xl p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#EFF3F1]">
            <div>
              <h2 className="font-display text-base font-semibold text-[#13201E]">
                Realisasi 10 Program Kunjungan
              </h2>
              <p className="text-xs text-[#657570] mt-0.5">
                Klik program untuk memfilter grafik tren harian di atas
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('programs')}
              className="text-xs font-medium text-[#0F766E] hover:text-[#0D615B] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Lihat katalog
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="mt-4 divide-y divide-[#EFF3F1] flex-1">
            {summary.programSummary.map((p) => {
              const barPct = Math.min(p.achievementPct, 100);
              const isSelected = p.code === selectedProgram;
              return (
                <button
                  key={p.code}
                  type="button"
                  onClick={() => onSelectProgram(isSelected ? 'semua' : p.code)}
                  className={`w-full py-2.5 flex items-center gap-4 text-left px-2.5 -mx-2.5 rounded-xl transition-colors cursor-pointer ${
                    isSelected ? 'bg-[#E8F3F1]' : 'hover:bg-[#F3F6F5]'
                  }`}
                >
                  <div className="w-36 sm:w-44 shrink-0">
                    <p className="text-xs font-semibold text-[#13201E] truncate">{p.name}</p>
                    <p className="text-[11px] text-[#657570] tabular-nums">
                      {p.selesai} selesai · {p.tindak_lanjut + p.rujukan} pantau/rujuk
                    </p>
                  </div>
                  <div className="flex-1 h-2.5 bg-[#EFF3F1] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${barPct}%`, backgroundColor: p.chartColor }}
                    />
                  </div>
                  <div className="w-20 text-right shrink-0 tabular-nums">
                    <span className="text-xs font-semibold text-[#13201E]">{p.count}</span>
                    <span className="text-[11px] text-[#657570]"> / {p.target}</span>
                    <p className="text-[11px] font-mono text-[#657570]">{p.achievementPct}%</p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border border-[#DDE4E0] rounded-2xl p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#EFF3F1]">
            <div>
              <h2 className="font-display text-base font-semibold text-[#13201E]">
                Sebaran Kunjungan per Desa
              </h2>
              <p className="text-xs text-[#657570] mt-0.5">
                8 desa tertinggi di Kecamatan Kebonagung
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('recap')}
              className="text-xs font-medium text-[#0F766E] hover:text-[#0D615B] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Matriks desa
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="mt-4 flex-1 min-h-[280px]">
            {topVillages.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[#657570]">
                Belum ada kunjungan tercatat pada bulan ini.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={topVillages}
                  layout="vertical"
                  margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8EEEC" horizontal={false} />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fill: '#657570', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="village"
                    width={96}
                    tick={{ fill: '#43534F', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: '#EFF3F1' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const v = payload[0].payload;
                      return (
                        <div className="bg-white border border-[#DDE4E0] rounded-xl px-3 py-2 text-xs">
                          <p className="font-semibold text-[#13201E]">Desa {v.village}</p>
                          <p className="text-[#0F766E] font-medium tabular-nums mt-0.5">
                            Total: {v.total} kunjungan
                          </p>
                          <p className="text-[#657570] tabular-nums">
                            Selesai {v.selesai} · Pantau {v.tindak_lanjut} · Rujuk {v.rujukan}
                          </p>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="total" radius={[0, 6, 6, 0]} maxBarSize={22}>
                    {topVillages.map((entry, idx) => (
                      <Cell
                        key={entry.village}
                        fill={
                          idx === 0
                            ? '#0D4A44'
                            : idx === 1
                              ? '#0F766E'
                              : idx < 4
                                ? '#14B8A6'
                                : '#5EEAD4'
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
      </div>

      {/* Row 4: Kunjungan Terbaru */}
      <section className="bg-white border border-[#DDE4E0] rounded-2xl overflow-hidden">
        <div className="px-5 sm:px-6 py-4 flex items-center justify-between gap-4 border-b border-[#EFF3F1]">
          <div>
            <h2 className="font-display text-base font-semibold text-[#13201E]">
              Kunjungan Terbaru
            </h2>
            <p className="text-xs text-[#657570] mt-0.5">
              Klik baris untuk melihat detail laporan dan status verifikasi
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('data')}
            className="text-xs font-medium text-[#0F766E] hover:text-[#0D615B] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Semua data
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F3F6F5] border-b border-[#DDE4E0] text-[11px] font-medium text-[#657570]">
                <th className="py-3 px-5 whitespace-nowrap">Tanggal</th>
                <th className="py-3 px-4 whitespace-nowrap">Program</th>
                <th className="py-3 px-4 whitespace-nowrap">Pasien / KK</th>
                <th className="py-3 px-4 whitespace-nowrap">Desa</th>
                <th className="py-3 px-4 whitespace-nowrap">Petugas</th>
                <th className="py-3 px-5 whitespace-nowrap text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFF3F1] text-xs">
              {recentVisits.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#657570]">
                    Belum ada data kunjungan tercatat pada periode ini.
                  </td>
                </tr>
              ) : (
                recentVisits.slice(0, 8).map((v) => {
                  const prog = programMap[v.program_code];
                  const st = STATUS_META[v.status];
                  return (
                    <tr
                      key={v.id}
                      onClick={() => onOpenVisitDetail(v)}
                      className="hover:bg-[#F3F6F5] transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-5 font-mono text-[11px] text-[#43534F] whitespace-nowrap tabular-nums">
                        {formatDateId(v.visit_date)}
                      </td>
                      <td className="py-3 px-4 font-medium text-[#13201E] whitespace-nowrap">
                        {prog?.shortName ?? v.program_code}
                        <span className="text-[#657570] font-normal"> · {v.category}</span>
                      </td>
                      <td className="py-3 px-4 font-medium text-[#13201E] whitespace-nowrap">
                        {v.patient_name}
                      </td>
                      <td className="py-3 px-4 text-[#43534F] whitespace-nowrap">{v.village}</td>
                      <td className="py-3 px-4 text-[#657570] max-w-[200px] truncate">
                        {v.officer_name}
                      </td>
                      <td
                        className="py-3 px-5 text-right whitespace-nowrap font-semibold"
                        style={{ color: st?.color }}
                      >
                        {st?.label ?? v.status}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
