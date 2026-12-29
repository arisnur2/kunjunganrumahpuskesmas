import { useState } from 'react';
import { Download, Printer } from 'lucide-react';
import {
  PROGRAMS,
  buildProgramMap,
  formatYearMonthLabel,
  type MonthlySummaryResponse,
  type ProgramDef,
} from '../shared/constants';

interface MonthlyRecapViewProps {
  summary: MonthlySummaryResponse | null;
  settings: Record<string, string>;
  loading: boolean;
  programs?: ProgramDef[];
  onExportExcel: () => void;
}

type RecapMode = 'program' | 'village' | 'daily';

export function MonthlyRecapView({
  summary,
  settings,
  loading,
  programs = PROGRAMS,
  onExportExcel,
}: MonthlyRecapViewProps) {
  const [mode, setMode] = useState<RecapMode>('program');
  const programMap = buildProgramMap(programs);

  if (loading && !summary) {
    return (
      <div className="bg-white border border-[#DDE4E0] rounded-xl h-96 animate-pulse" />
    );
  }

  if (!summary) {
    return (
      <div className="bg-white border border-[#DDE4E0] rounded-xl p-10 text-center text-sm text-[#657570]">
        Data rekap bulanan belum tersedia.
      </div>
    );
  }

  const periodLabel = formatYearMonthLabel(summary.yearMonth);
  const sortedVillages = [...summary.villageSummary].sort((a, b) =>
    a.village.localeCompare(b.village, 'id')
  );
  const dayNumbers = summary.dailyTrend.map((d) => d.day);

  return (
    <div className="space-y-4">
      {/* Control bar */}
      <div className="no-print bg-white border border-[#DDE4E0] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center p-0.5 bg-[#EFF3F1] rounded-lg w-fit">
          {[
            { id: 'program' as const, label: 'Rekap Program' },
            { id: 'village' as const, label: 'Program × Desa' },
            { id: 'daily' as const, label: 'Harian (1–31)' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMode(tab.id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === tab.id
                  ? 'bg-white text-[#13201E] border border-[#DDE4E0]'
                  : 'text-[#657570] hover:text-[#13201E]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#43534F] bg-white border border-[#DDE4E0] hover:bg-[#F6F8F7] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak Laporan
          </button>
          <button
            type="button"
            onClick={onExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#0D615B] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Ekspor Excel (.xlsx)
          </button>
        </div>
      </div>

      {/* Sheet */}
      <section className="print-sheet bg-white border border-[#DDE4E0] rounded-xl p-5 sm:p-7 overflow-hidden">
        {/* Print letterhead */}
        <div className="print-only text-center border-b-2 border-[#13201E] pb-3 mb-5">
          <p className="text-xs uppercase tracking-wider">Pemerintah Kabupaten Pacitan · Dinas Kesehatan</p>
          <h1 className="text-lg font-bold mt-0.5">{settings.puskesmas_name || 'UPT Puskesmas Kebonagung'}</h1>
          <p className="text-[11px]">{settings.alamat || 'Jl. Raya Pacitan–Lorok Km. 12, Kebonagung, Pacitan, Jawa Timur 63561'}</p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#13201E]">
              {mode === 'program'
                ? 'Rekapitulasi Bulanan per Program'
                : mode === 'village'
                  ? 'Matriks Kunjungan Rumah per Desa'
                  : 'Matriks Kunjungan Harian'}
            </h2>
            <p className="text-xs text-[#657570] mt-0.5">
              {settings.puskesmas_name || 'UPT Puskesmas Kebonagung'} · Pacitan · Periode {periodLabel}
            </p>
          </div>
          <p className="text-xs text-[#43534F] tabular-nums">
            Total: <span className="font-semibold text-[#13201E]">{summary.totalVisits}</span> kunjungan · Capaian{' '}
            <span className="font-semibold text-[#0F766E]">{summary.achievementPct}%</span>
          </p>
        </div>

        {mode === 'program' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F6F8F7] border-y border-[#DDE4E0] text-[11px] font-medium text-[#657570]">
                  <th className="py-2.5 px-3 w-10">No</th>
                  <th className="py-2.5 px-3">Program Kunjungan</th>
                  <th className="py-2.5 px-3">Klaster</th>
                  <th className="py-2.5 px-3 text-right">Target</th>
                  <th className="py-2.5 px-3 text-right">Realisasi</th>
                  <th className="py-2.5 px-3 text-right">Capaian</th>
                  <th className="py-2.5 px-3 text-right">Selesai</th>
                  <th className="py-2.5 px-3 text-right">Tindak Lanjut</th>
                  <th className="py-2.5 px-3 text-right">Rujukan</th>
                  <th className="py-2.5 px-3 text-right">Verifikasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF3F1] text-xs">
                {summary.programSummary.map((p, idx) => (
                  <tr key={p.code} className="hover:bg-[#F6F8F7]">
                    <td className="py-2.5 px-3 text-[#657570] tabular-nums">{idx + 1}</td>
                    <td className="py-2.5 px-3 font-medium text-[#13201E] whitespace-nowrap">{p.name}</td>
                    <td className="py-2.5 px-3 text-[#657570] whitespace-nowrap">{programMap[p.code]?.cluster ?? 'Program Tambahan'}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#43534F]">{p.target}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-[#13201E]">{p.count}</td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2 justify-end">
                        <div className="no-print hidden sm:block w-14 h-1.5 bg-[#EFF3F1] rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${Math.min(p.achievementPct, 100)}%`, backgroundColor: p.chartColor }}
                          />
                        </div>
                        <span className="font-mono tabular-nums text-[#0F766E] font-medium w-9 text-right">
                          {p.achievementPct}%
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#15803D]">{p.selesai}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#B45309]">{p.tindak_lanjut}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#BE123C]">{p.rujukan}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#43534F]">{p.verified}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-[#F6F8F7] border-t border-[#DDE4E0] text-xs font-semibold text-[#13201E]">
                  <td colSpan={3} className="py-3 px-3">Total Keseluruhan (10 Program)</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{summary.totalTarget}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{summary.totalVisits}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-[#0F766E]">{summary.achievementPct}%</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-[#15803D]">{summary.statusCounts.selesai}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-[#B45309]">{summary.statusCounts.tindak_lanjut}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-[#BE123C]">{summary.statusCounts.rujukan}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{summary.verifiedCount}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {mode === 'village' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F6F8F7] border-y border-[#DDE4E0] text-[11px] font-medium text-[#657570]">
                  <th className="py-2.5 px-3 sticky left-0 bg-[#F6F8F7]">Desa</th>
                  {programs.map((p) => (
                    <th key={p.code} className="py-2.5 px-2 text-right whitespace-nowrap">
                      {p.shortName}
                    </th>
                  ))}
                  <th className="py-2.5 px-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF3F1] text-xs">
                {sortedVillages.map((v) => (
                  <tr key={v.village} className="hover:bg-[#F6F8F7]">
                    <td className="py-2 px-3 font-medium text-[#13201E] whitespace-nowrap sticky left-0 bg-white">
                      {v.village}
                    </td>
                    {programs.map((p) => {
                      const val = v.byProgram[p.code] ?? 0;
                      return (
                        <td
                          key={p.code}
                          className={`py-2 px-2 text-right font-mono tabular-nums ${
                            val > 0 ? 'text-[#13201E] font-medium' : 'text-[#C5D0CB]'
                          }`}
                        >
                          {val || '-'}
                        </td>
                      );
                    })}
                    <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums text-[#0F766E]">
                      {v.total}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-[#F6F8F7] border-t border-[#DDE4E0] text-xs font-semibold">
                  <td className="py-2.5 px-3 sticky left-0 bg-[#F6F8F7]">Total</td>
                  {programs.map((p) => {
                    const tot = summary.programSummary.find((ps) => ps.code === p.code)?.count ?? 0;
                    return (
                      <td key={p.code} className="py-2.5 px-2 text-right font-mono tabular-nums">
                        {tot}
                      </td>
                    );
                  })}
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#0F766E]">
                    {summary.totalVisits}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {mode === 'daily' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F6F8F7] border-y border-[#DDE4E0] text-[10px] font-medium text-[#657570]">
                  <th className="py-2 px-2.5 sticky left-0 bg-[#F6F8F7] whitespace-nowrap">Program</th>
                  {dayNumbers.map((d) => (
                    <th key={d} className="py-2 px-1 text-center font-mono tabular-nums min-w-[24px]">
                      {d}
                    </th>
                  ))}
                  <th className="py-2 px-2.5 text-right whitespace-nowrap">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF3F1] text-[11px]">
                {programs.map((p) => {
                  const rowTotal = summary.programSummary.find((ps) => ps.code === p.code)?.count ?? 0;
                  return (
                    <tr key={p.code} className="hover:bg-[#F6F8F7]">
                      <td className="py-2 px-2.5 font-medium text-[#13201E] whitespace-nowrap sticky left-0 bg-white">
                        {p.shortName}
                      </td>
                      {summary.dailyTrend.map((d) => {
                        const val = Number(d[p.code] ?? 0);
                        return (
                          <td
                            key={d.day}
                            className={`py-2 px-1 text-center font-mono tabular-nums ${
                              val > 0 ? 'text-[#0F766E] font-semibold bg-[#E8F3F1]/60' : 'text-[#D0D9D5]'
                            }`}
                          >
                            {val > 0 ? val : '·'}
                          </td>
                        );
                      })}
                      <td className="py-2 px-2.5 text-right font-mono font-semibold tabular-nums text-[#13201E]">
                        {rowTotal}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-[#F6F8F7] border-t border-[#DDE4E0] text-[11px] font-semibold">
                  <td className="py-2 px-2.5 sticky left-0 bg-[#F6F8F7]">Total</td>
                  {summary.dailyTrend.map((d) => (
                    <td key={d.day} className="py-2 px-1 text-center font-mono tabular-nums">
                      {d.total || '-'}
                    </td>
                  ))}
                  <td className="py-2 px-2.5 text-right font-mono tabular-nums text-[#0F766E]">
                    {summary.totalVisits}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {/* Print signature block */}
        <div className="print-only mt-10 grid grid-cols-2 text-xs">
          <div className="text-center">
            <p>Mengetahui,</p>
            <p>Kepala {settings.puskesmas_name || 'UPT Puskesmas Kebonagung'}</p>
            <div className="h-16" />
            <p className="font-bold underline">{settings.kepala_puskesmas || 'dr. H. Slamet Widodo'}</p>
            <p>NIP. {settings.nip_kepala || '-'}</p>
          </div>
          <div className="text-center">
            <p>Kebonagung, Pacitan</p>
            <p>Koordinator Laporan Kunjungan Rumah</p>
            <div className="h-16" />
            <p className="font-bold underline">_________________________</p>
            <p>NIP. ______________________</p>
          </div>
        </div>
      </section>
    </div>
  );
}
