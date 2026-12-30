import { useState } from 'react';
import { Download, Search, ChevronLeft, ChevronRight, Lock } from 'lucide-react';
import {
  PROGRAMS,
  STATUS_META,
  VILLAGES,
  buildProgramMap,
  formatDateId,
  safeParseExtra,
  type ProgramDef,
  type VisitRecord,
} from '../shared/constants';

interface VisitTableViewProps {
  visits: VisitRecord[];
  total: number;
  loading: boolean;
  redacted: boolean;
  programs?: ProgramDef[];
  filters: {
    program: string;
    village: string;
    status: string;
    search: string;
  };
  onFiltersChange: (next: {
    program: string;
    village: string;
    status: string;
    search: string;
  }) => void;
  onOpenDetail: (visit: VisitRecord) => void;
  onExportExcel: () => void;
  onRequestAuth: () => void;
}

const PAGE_SIZE = 20;

export function VisitTableView({
  visits,
  total,
  loading,
  redacted,
  programs = PROGRAMS,
  filters,
  onFiltersChange,
  onOpenDetail,
  onExportExcel,
  onRequestAuth,
}: VisitTableViewProps) {
  const [page, setPage] = useState(1);
  const programMap = buildProgramMap(programs);

  const totalPages = Math.max(1, Math.ceil(visits.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const pageItems = visits.slice(startIdx, startIdx + PAGE_SIZE);

  const updateFilter = (key: keyof typeof filters, value: string) => {
    setPage(1);
    onFiltersChange({ ...filters, [key]: value });
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <section className="bg-white border border-[#DDE4E0] rounded-xl p-4 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#657570] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={filters.search}
            onChange={(e) => updateFilter('search', e.target.value)}
            placeholder="Cari pasien, petugas, kategori, atau temuan..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:bg-white"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filters.program}
            onChange={(e) => updateFilter('program', e.target.value)}
            aria-label="Filter program"
            className="px-3 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg text-[#13201E] cursor-pointer"
          >
            <option value="semua">Semua Program</option>
            {programs.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            value={filters.village}
            onChange={(e) => updateFilter('village', e.target.value)}
            aria-label="Filter desa"
            className="px-3 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg text-[#13201E] cursor-pointer"
          >
            <option value="semua">Semua Desa ({VILLAGES.length})</option>
            {VILLAGES.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>

          <select
            value={filters.status}
            onChange={(e) => updateFilter('status', e.target.value)}
            aria-label="Filter status"
            className="px-3 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg text-[#13201E] cursor-pointer"
          >
            <option value="semua">Semua Status</option>
            <option value="selesai">Selesai</option>
            <option value="tindak_lanjut">Perlu Tindak Lanjut</option>
            <option value="rujukan">Rujukan Puskesmas</option>
          </select>

          <button
            type="button"
            onClick={onExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0F766E] bg-[#E8F3F1] hover:bg-[#D5EBE7] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Ekspor Excel
          </button>
        </div>
      </section>

      {redacted && (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-white border border-[#DDE4E0] rounded-lg text-xs text-[#657570]">
          <div className="flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
            <span>NIK dan nomor telepon disamarkan pada tampilan publik untuk perlindungan data pasien.</span>
          </div>
          <button
            type="button"
            onClick={onRequestAuth}
            className="font-medium text-[#0F766E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Login Karyawan / Admin
          </button>
        </div>
      )}

      {/* Table */}
      <section className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F6F8F7] border-b border-[#DDE4E0] text-[11px] font-medium text-[#657570]">
                <th className="py-2.5 px-4 whitespace-nowrap">Tanggal</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Program · Kategori</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Pasien / KK</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Desa</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Dusun</th>
                <th className="py-2.5 px-4 whitespace-nowrap">RT / RW</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Petugas</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Verifikasi</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFF3F1] text-xs">
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={9} className="py-3.5 px-4">
                      <div className="h-3.5 bg-[#EFF3F1] rounded w-full" />
                    </td>
                  </tr>
                ))
              ) : pageItems.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-[#657570]">
                    Tidak ada data kunjungan yang sesuai filter saat ini.
                  </td>
                </tr>
              ) : (
                pageItems.map((v) => {
                  const prog = programMap[v.program_code];
                  const st = STATUS_META[v.status];
                  return (
                    <tr
                      key={v.id}
                      onClick={() => onOpenDetail(v)}
                      className="hover:bg-[#F6F8F7] transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4 font-mono text-[11px] text-[#43534F] whitespace-nowrap tabular-nums">
                        {formatDateId(v.visit_date)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-medium text-[#13201E]">
                          {prog?.shortName ?? v.program_code}
                        </span>
                        <span className="text-[#657570]"> · {v.category}</span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-medium text-[#13201E]">{v.patient_name}</p>
                        <p className="text-[11px] text-[#657570] font-mono tabular-nums">
                          {v.gender} {v.age != null ? `· ${v.age} th` : ''}
                          {v.nik ? ` · ${v.nik}` : ''}
                          {(() => {
                            if (redacted) return '';
                            const erm = safeParseExtra(v.extra_json).no_erm;
                            return erm ? ` · ERM: ${erm}` : '';
                          })()}
                        </p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-[#13201E]">
                        {v.village}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-[#43534F] max-w-[140px] truncate">
                        {v.dusun || '-'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-mono text-[11px] text-[#43534F]">
                        {v.rt_rw || '-'}
                      </td>
                      <td className="py-3 px-4 text-[#43534F] max-w-[180px] truncate">
                        {v.officer_name}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-[11px] text-[#657570]">
                        {v.verified ? (
                          <span className="text-[#15803D] font-medium">Terverifikasi</span>
                        ) : (
                          <span>Menunggu</span>
                        )}
                      </td>
                      <td
                        className="py-3 px-4 text-right whitespace-nowrap font-medium"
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

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-[#EFF3F1] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#657570]">
          <p className="tabular-nums">
            Menampilkan {visits.length === 0 ? 0 : startIdx + 1}–
            {Math.min(startIdx + PAGE_SIZE, visits.length)} dari {total} kunjungan
          </p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#DDE4E0] bg-white hover:bg-[#F6F8F7] disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </button>
            <span className="px-2 font-mono tabular-nums text-[#13201E]">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#DDE4E0] bg-white hover:bg-[#F6F8F7] disabled:opacity-40 cursor-pointer"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
