import { useState } from 'react';
import { X, CheckCircle2, Pencil, Trash2, ShieldCheck } from 'lucide-react';
import {
  PROGRAM_MAP,
  STATUS_META,
  formatDateId,
  safeParseExtra,
  type VisitRecord,
} from '../shared/constants';
import type { AuthUser } from '../lib/api';

interface VisitDetailDrawerProps {
  visit: VisitRecord | null;
  currentUser: AuthUser | null;
  onClose: () => void;
  onVerifyToggle: (visit: VisitRecord) => Promise<void>;
  onEdit: (visit: VisitRecord) => void;
  onDelete: (visit: VisitRecord) => Promise<void>;
  onRequestAuth: () => void;
}

export function VisitDetailDrawer({
  visit,
  currentUser,
  onClose,
  onVerifyToggle,
  onEdit,
  onDelete,
  onRequestAuth,
}: VisitDetailDrawerProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!visit) return null;

  const prog = PROGRAM_MAP[visit.program_code];
  const st = STATUS_META[visit.status];
  const extra = safeParseExtra(visit.extra_json);
  const isAdmin = currentUser?.role === 'admin';

  const handleVerify = async () => {
    setBusy(true);
    try {
      await onVerifyToggle(visit);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    try {
      await onDelete(visit);
      setConfirmDelete(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#13201E]/35 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex-1" onClick={onClose} />
      <aside className="w-full max-w-lg bg-white border-l border-[#DDE4E0] h-full flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#EFF3F1] flex items-start justify-between gap-4">
          <div>
            <p className="text-xs text-[#657570] font-mono tabular-nums">
              #{visit.id} · {formatDateId(visit.visit_date)}
            </p>
            <h2 className="font-display text-lg font-semibold text-[#13201E] mt-0.5">
              {prog?.name ?? visit.program_code}
            </h2>
            <p className="text-xs text-[#43534F] mt-0.5">{visit.category}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 -mr-2 text-[#657570] hover:text-[#13201E] hover:bg-[#EFF3F1] rounded-lg cursor-pointer"
            aria-label="Tutup detail"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6 text-sm">
          <div className="flex items-center justify-between py-3 px-4 rounded-lg bg-[#F6F8F7] border border-[#EFF3F1]">
            <div>
              <p className="text-[11px] text-[#657570]">Status Tindak Lanjut</p>
              <p className="text-xs font-semibold mt-0.5" style={{ color: st?.color }}>
                {st?.label ?? visit.status}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] text-[#657570]">Verifikasi Admin</p>
              <p className={`text-xs font-semibold mt-0.5 ${visit.verified ? 'text-[#15803D]' : 'text-[#657570]'}`}>
                {visit.verified ? 'Terverifikasi' : 'Menunggu Verifikasi'}
              </p>
            </div>
          </div>

          <section>
            <h3 className="text-xs font-semibold text-[#657570] mb-3">Identitas Pasien & Wilayah</h3>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
              <div>
                <dt className="text-[#657570]">Nama Pasien / KK</dt>
                <dd className="font-medium text-[#13201E] mt-0.5">{visit.patient_name}</dd>
              </div>
              <div>
                <dt className="text-[#657570]">Jenis Kelamin / Usia</dt>
                <dd className="font-medium text-[#13201E] mt-0.5 tabular-nums">
                  {visit.gender === 'L' ? 'Laki-laki' : 'Perempuan'}
                  {visit.age != null ? ` · ${visit.age} tahun` : ''}
                </dd>
              </div>
              <div>
                <dt className="text-[#657570]">NIK</dt>
                <dd className="font-mono text-[#13201E] mt-0.5 tabular-nums">{visit.nik || '-'}</dd>
              </div>
              <div>
                <dt className="text-[#657570]">No. Telepon</dt>
                <dd className="font-mono text-[#13201E] mt-0.5 tabular-nums">{visit.phone || '-'}</dd>
              </div>
              <div>
                <dt className="text-[#657570]">Desa</dt>
                <dd className="font-medium text-[#13201E] mt-0.5">{visit.village}</dd>
              </div>
              <div>
                <dt className="text-[#657570]">Dusun / RT / RW</dt>
                <dd className="text-[#13201E] mt-0.5">{visit.dusun_rt_rw || '-'}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[#657570]">Petugas / Kader Pelaksana</dt>
                <dd className="font-medium text-[#13201E] mt-0.5">{visit.officer_name}</dd>
              </div>
            </dl>
          </section>

          {prog && prog.extraFields.length > 0 && (
            <section className="pt-4 border-t border-[#EFF3F1]">
              <h3 className="text-xs font-semibold text-[#657570] mb-3">
                Indikator Khusus {prog.name}
              </h3>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {prog.extraFields.map((f) => (
                  <div key={f.key} className="py-2.5 px-3 rounded-lg bg-[#F6F8F7]">
                    <dt className="text-[#657570] text-[11px]">{f.label}</dt>
                    <dd className="font-medium text-[#13201E] mt-0.5">{extra[f.key] || '-'}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          <section className="pt-4 border-t border-[#EFF3F1] space-y-3 text-xs">
            <div>
              <h3 className="font-semibold text-[#657570] mb-1">Temuan Lapangan</h3>
              <p className="text-[#13201E] leading-relaxed whitespace-pre-line">
                {visit.findings || 'Tidak ada catatan temuan tambahan.'}
              </p>
            </div>
            <div>
              <h3 className="font-semibold text-[#657570] mb-1">Tindakan / Intervensi</h3>
              <p className="text-[#13201E] leading-relaxed whitespace-pre-line">
                {visit.action_taken || 'Tidak ada catatan tindakan tambahan.'}
              </p>
            </div>
          </section>

          {visit.verified ? (
            <div className="pt-4 border-t border-[#EFF3F1] flex items-start gap-2 text-xs text-[#15803D]">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <p>
                Diverifikasi oleh <span className="font-medium">{visit.verified_by || 'Admin'}</span>
                {visit.verified_at ? ` pada ${visit.verified_at}` : ''}.
              </p>
            </div>
          ) : null}
        </div>

        {/* Footer actions */}
        <div className="px-6 py-4 border-t border-[#EFF3F1] bg-[#F6F8F7]">
          {!isAdmin ? (
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-[#657570]">
                Masuk sebagai Admin untuk verifikasi, ubah, atau hapus laporan.
              </span>
              <button
                type="button"
                onClick={onRequestAuth}
                className="px-3.5 py-2 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#0D615B] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                Masuk Admin
              </button>
            </div>
          ) : confirmDelete ? (
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs font-medium text-[#BE123C]">
                Hapus permanen laporan ini?
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmDelete(false)}
                  className="px-3 py-1.5 text-xs font-medium text-[#43534F] hover:bg-white rounded-lg border border-[#DDE4E0] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDelete}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-[#BE123C] hover:bg-[#9F1239] rounded-lg cursor-pointer"
                >
                  Ya, Hapus
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleVerify}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                    visit.verified
                      ? 'bg-white border-[#DDE4E0] text-[#43534F] hover:bg-[#EFF3F1]'
                      : 'bg-[#0F766E] border-[#0F766E] text-white hover:bg-[#0D615B]'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {visit.verified ? 'Batalkan Verifikasi' : 'Verifikasi'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onEdit(visit)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#DDE4E0] bg-white text-[#13201E] hover:bg-[#EFF3F1] cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit
                </button>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg text-[#BE123C] hover:bg-[#FDEEEF] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Hapus
              </button>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
