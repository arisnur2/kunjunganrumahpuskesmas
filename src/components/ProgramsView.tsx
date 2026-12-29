import {
  Activity,
  ArrowRight,
  Baby,
  Brain,
  Bug,
  ClipboardList,
  Droplets,
  HeartHandshake,
  Plus,
  Radar,
  Syringe,
  Users,
  Wind,
} from 'lucide-react';
import {
  PROGRAMS,
  type MonthlySummaryResponse,
  type ProgramCode,
  type ProgramDef,
} from '../shared/constants';

interface ProgramsViewProps {
  summary: MonthlySummaryResponse | null;
  programs?: ProgramDef[];
  onStartInput: (code: ProgramCode) => void;
  onViewData: (code: ProgramCode) => void;
}

const PROGRAM_ICON: Record<string, typeof Baby> = {
  kia: Baby,
  imunisasi: Syringe,
  ilp: Users,
  lansia: HeartHandshake,
  tb: Wind,
  p2: Bug,
  ptm: Activity,
  jiwa: Brain,
  kesling: Droplets,
  surveylens: Radar,
};

export function ProgramsView({ summary, programs = PROGRAMS, onStartInput, onViewData }: ProgramsViewProps) {
  const visiblePrograms = programs.filter((p) => p.active !== false);
  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#DDE4E0] rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#13201E]">
            Katalog {visiblePrograms.length} Program Kunjungan Rumah
          </h2>
          <p className="text-xs text-[#657570] mt-0.5">
            Pilih program untuk melihat riwayat kunjungan atau langsung mencatat laporan lapangan baru.
          </p>
        </div>
        <p className="text-xs font-mono text-[#0F766E] tabular-nums shrink-0">
          {summary?.totalVisits ?? 0} total kunjungan bulan ini
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {visiblePrograms.map((prog, index) => {
          const Icon = PROGRAM_ICON[prog.code] ?? ClipboardList;
          const stats = summary?.programSummary.find((p) => p.code === prog.code);
          const count = stats?.count ?? 0;
          const target = stats?.target ?? prog.defaultTarget;
          const pct = stats?.achievementPct ?? 0;
          const barPct = Math.min(pct, 100);

          return (
            <article
              key={prog.code}
              className="group bg-white border border-[#DDE4E0] hover:border-[#B2C7C1] rounded-2xl p-5 flex flex-col justify-between gap-4 transition-all duration-200 hover:-translate-y-0.5"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: `${prog.chartColor}14`,
                        color: prog.chartColor,
                      }}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-[#657570]">
                        {String(index + 1).padStart(2, '0')}. {prog.cluster}
                      </p>
                      <h3 className="font-display text-base font-semibold text-[#13201E] mt-0.5 truncate">
                        {prog.name}
                      </h3>
                    </div>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <p className="font-display text-xl font-bold text-[#13201E] leading-none">
                      {count}
                    </p>
                    <p className="text-[11px] text-[#657570] mt-1">Target {target}</p>
                  </div>
                </div>
                <p className="text-xs text-[#43534F] mt-3 leading-relaxed">{prog.description}</p>

                <div className="mt-4">
                  <div className="flex items-center justify-between text-[11px] text-[#657570] mb-1.5 tabular-nums">
                    <span>Capaian bulan ini</span>
                    <span className="font-mono font-semibold text-[#13201E]">{pct}%</span>
                  </div>
                  <div className="h-2 bg-[#EFF3F1] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${barPct}%`, backgroundColor: prog.chartColor }}
                    />
                  </div>
                  <p className="mt-2.5 text-[11px] text-[#657570] tabular-nums">
                    {stats?.selesai ?? 0} selesai · {stats?.tindak_lanjut ?? 0} tindak lanjut ·{' '}
                    {stats?.rujukan ?? 0} rujukan · {stats?.verified ?? 0} terverifikasi
                  </p>
                </div>
              </div>

              <div className="pt-3.5 border-t border-[#EFF3F1] flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onViewData(prog.code)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#43534F] hover:text-[#13201E] cursor-pointer"
                >
                  Lihat data
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onStartInput(prog.code)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F766E] bg-[#E8F3F1] hover:bg-[#D5EBE7] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Catat Kunjungan
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
