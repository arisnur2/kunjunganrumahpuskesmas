import { useCallback, useEffect, useState } from 'react';
import {
  X,
  CheckCircle2,
  Pencil,
  Trash2,
  ShieldCheck,
  Camera,
  FileText,
  Eye,
  Printer,
  Download,
  Upload,
} from 'lucide-react';
import {
  PROGRAMS,
  STATUS_META,
  STBM_PILLARS,
  TB_SCREENING_FIELDS,
  TTV_FIELDS,
  buildProgramMap,
  calculateBmi,
  formatDateId,
  formatFileSize,
  isPreviewableImageMime,
  isPreviewablePdfMime,
  parseStbmPillars,
  safeParseExtra,
  type CustomCriteriaGroup,
  type ProgramDef,
  type VisitAttachmentMeta,
  type VisitRecord,
} from '../shared/constants';
import { api, type AuthUser } from '../lib/api';
import {
  AttachmentUploadField,
  uploadPendingAttachments,
  type PendingAttachment,
} from './AttachmentUploadField';
import {
  AttachmentViewerModal,
  printImageItemsSafely,
  printPdfBlobSafely,
  triggerBlobDownload,
} from './AttachmentViewerModal';

interface VisitDetailDrawerProps {
  visit: VisitRecord | null;
  currentUser: AuthUser | null;
  programs?: ProgramDef[];
  customCriteria?: CustomCriteriaGroup[];
  onClose: () => void;
  onVerifyToggle: (visit: VisitRecord) => Promise<void>;
  onEdit: (visit: VisitRecord) => void;
  onDelete: (visit: VisitRecord) => Promise<void>;
  onRequestAuth: () => void;
}

export function VisitDetailDrawer({
  visit,
  currentUser,
  programs = PROGRAMS,
  customCriteria = [],
  onClose,
  onVerifyToggle,
  onEdit,
  onDelete,
  onRequestAuth,
}: VisitDetailDrawerProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attachments, setAttachments] = useState<VisitAttachmentMeta[]>([]);
  const [loadingAttach, setLoadingAttach] = useState(false);
  const [attachErr, setAttachErr] = useState('');
  const [previewItem, setPreviewItem] = useState<VisitAttachmentMeta | null>(null);
  const [confirmAttachId, setConfirmAttachId] = useState<number | null>(null);
  const [showUploadBox, setShowUploadBox] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<PendingAttachment[]>([]);
  const [uploadingFiles, setUploadingFiles] = useState(false);

  const loadAttachments = useCallback(async (visitId: number) => {
    setLoadingAttach(true);
    setAttachErr('');
    try {
      const res = await api.getVisitAttachments(visitId);
      setAttachments(res.items);
    } catch (err) {
      setAttachErr(err instanceof Error ? err.message : 'Gagal memuat lampiran.');
    } finally {
      setLoadingAttach(false);
    }
  }, []);

  useEffect(() => {
    if (!visit) {
      setAttachments([]);
      setShowUploadBox(false);
      setPendingFiles([]);
      setConfirmAttachId(null);
      return;
    }
    setShowUploadBox(false);
    setPendingFiles([]);
    setConfirmAttachId(null);
    loadAttachments(visit.id);
  }, [visit, loadAttachments]);

  if (!visit) return null;

  const programMap = buildProgramMap(programs);
  const prog = programMap[visit.program_code];
  const st = STATUS_META[visit.status];
  const extra = safeParseExtra(visit.extra_json);
  const stbmPillars = parseStbmPillars(extra);
  const isAdmin = currentUser?.role === 'admin';
  const extraCritItems = customCriteria.filter(
    (c) => (c.scope === 'semua' || !c.scope || c.scope === visit.program_code) && extra[c.key]
  );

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

  const handleDownloadAttachment = async (item: VisitAttachmentMeta) => {
    try {
      const blob = await api.fetchAttachmentBlob(item.id, true);
      triggerBlobDownload(blob, item.original_name);
    } catch (err) {
      setAttachErr(err instanceof Error ? err.message : 'Gagal mengunduh file.');
    }
  };

  const handlePrintAttachment = async (item: VisitAttachmentMeta) => {
    try {
      const blob = await api.fetchAttachmentBlob(item.id, false);
      const url = URL.createObjectURL(blob);
      if (isPreviewableImageMime(item.mime_type)) {
        printImageItemsSafely(
          `Lampiran Foto · ${visit.patient_name} (${visit.village})`,
          [{ meta: { ...item, patient_name: visit.patient_name, village: visit.village, visit_date: visit.visit_date }, blobUrl: url }]
        );
      } else if (isPreviewablePdfMime(item.mime_type)) {
        printPdfBlobSafely(url);
      } else {
        triggerBlobDownload(blob, item.original_name);
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (err) {
      setAttachErr(err instanceof Error ? err.message : 'Gagal mencetak file.');
    }
  };

  const handleDeleteAttachment = async (item: VisitAttachmentMeta) => {
    try {
      await api.deleteAttachment(item.id);
      setConfirmAttachId(null);
      setAttachments((prev) => prev.filter((a) => a.id !== item.id));
    } catch (err) {
      setAttachErr(err instanceof Error ? err.message : 'Gagal menghapus lampiran.');
    }
  };

  const handleUploadMore = async () => {
    if (pendingFiles.length === 0) return;
    setUploadingFiles(true);
    setAttachErr('');
    try {
      const res = await uploadPendingAttachments(visit.id, pendingFiles);
      if (res.failed.length > 0) {
        setAttachErr(`Sebagian file gagal diunggah: ${res.failed.join(', ')}`);
      }
      setPendingFiles([]);
      setShowUploadBox(false);
      await loadAttachments(visit.id);
    } finally {
      setUploadingFiles(false);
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
                <dt className="text-[#657570]">No. ERM</dt>
                <dd className="font-mono text-[#13201E] mt-0.5 tabular-nums">
                  {extra.no_erm || '-'}
                </dd>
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
                <dt className="text-[#657570]">Dusun</dt>
                <dd className="font-medium text-[#13201E] mt-0.5">{visit.dusun || '-'}</dd>
              </div>
              <div>
                <dt className="text-[#657570]">RT / RW</dt>
                <dd className="font-mono text-[#13201E] mt-0.5">{visit.rt_rw || '-'}</dd>
              </div>
              <div>
                <dt className="text-[#657570]">Petugas / Kader Pelaksana</dt>
                <dd className="font-medium text-[#13201E] mt-0.5">{visit.officer_name}</dd>
              </div>
            </dl>
          </section>

          {(() => {
            const filledTtv = TTV_FIELDS.filter((f) => String(extra[f.key] ?? '').trim() !== '');
            if (filledTtv.length === 0) return null;
            const bmi = calculateBmi(extra.ttv_tb, extra.ttv_bb);
            return (
              <section className="pt-4 border-t border-[#EFF3F1]">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h3 className="text-xs font-semibold text-[#657570]">
                    Pemeriksaan TTV (Tanda-Tanda Vital & Antropometri)
                  </h3>
                  {bmi && (
                    <span className="text-[11px] font-medium text-[#0F766E] tabular-nums">
                      IMT: <strong>{bmi.value.toFixed(1)}</strong> ({bmi.category})
                    </span>
                  )}
                </div>
                <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                  {TTV_FIELDS.map((f) => (
                    <div key={f.key} className="py-2.5 px-3 rounded-lg bg-[#F6F8F7]">
                      <dt className="text-[#657570] text-[11px]">{f.label}</dt>
                      <dd className="font-medium text-[#13201E] mt-0.5 tabular-nums">
                        {extra[f.key] ? `${extra[f.key]} ${f.unit}` : '-'}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            );
          })()}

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

          {(() => {
            const tbOnlyFields = TB_SCREENING_FIELDS.filter(
              (tf) => !(prog?.extraFields ?? []).some((f) => f.key === tf.key) && extra[tf.key]
            );
            if (tbOnlyFields.length === 0) return null;
            return (
              <section className="pt-4 border-t border-[#EFF3F1]">
                <h3 className="text-xs font-semibold text-[#657570] mb-3">
                  Skrining TB & Sampel TCM
                </h3>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {tbOnlyFields.map((f) => (
                    <div key={f.key} className="py-2.5 px-3 rounded-lg bg-[#F6F8F7]">
                      <dt className="text-[#657570] text-[11px]">{f.label}</dt>
                      <dd className="font-medium text-[#13201E] mt-0.5">{extra[f.key]}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            );
          })()}

          {stbmPillars.length > 0 && (
            <section className="pt-4 border-t border-[#EFF3F1]">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="text-xs font-semibold text-[#657570]">
                  Kriteria 5 Pilar STBM Terpenuhi
                </h3>
                <span className="font-mono text-[11px] font-semibold text-[#0F766E] tabular-nums">
                  {stbmPillars.length} / {STBM_PILLARS.length} pilar
                </span>
              </div>
              <ul className="space-y-1.5 text-xs">
                {STBM_PILLARS.map((p) => {
                  const fulfilled = stbmPillars.includes(p.key);
                  return (
                    <li
                      key={p.key}
                      className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border ${
                        fulfilled
                          ? 'bg-[#E8F3F1]/70 border-[#99D5C9] text-[#13201E]'
                          : 'bg-[#F8FAF9] border-[#EFF3F1] text-[#8E9C97]'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          fulfilled ? 'bg-[#0F766E]' : 'bg-[#CBD5D0]'
                        }`}
                      />
                      <span className={`flex-1 ${fulfilled ? 'font-medium' : ''}`}>{p.label}</span>
                      <span className="text-[11px] font-medium shrink-0">
                        {fulfilled ? 'Ya' : 'Belum'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {extraCritItems.length > 0 && (
            <section className="pt-4 border-t border-[#EFF3F1]">
              <h3 className="text-xs font-semibold text-[#657570] mb-3">
                Kriteria Pilihan Tambahan
              </h3>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {extraCritItems.map((c) => (
                  <div key={c.key} className="py-2.5 px-3 rounded-lg bg-[#F6F8F7]">
                    <dt className="text-[#657570] text-[11px]">{c.label}</dt>
                    <dd className="font-medium text-[#13201E] mt-0.5">{extra[c.key]}</dd>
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

          <section className="pt-4 border-t border-[#EFF3F1] space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold text-[#657570]">
                Lampiran Foto & Dokumen ({attachments.length})
              </h3>
              <button
                type="button"
                onClick={() => setShowUploadBox((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#0F766E] bg-[#E8F3F1] hover:bg-[#D5EBE7] rounded-md cursor-pointer"
              >
                <Upload className="w-3 h-3" />
                {showUploadBox ? 'Tutup Upload' : 'Tambah File'}
              </button>
            </div>

            {attachErr && (
              <p className="text-[11px] text-[#BE123C] bg-[#FDEEEF] border border-[#F5C2C7] px-3 py-2 rounded-lg">
                {attachErr}
              </p>
            )}

            {showUploadBox && (
              <div className="space-y-2.5">
                <AttachmentUploadField
                  items={pendingFiles}
                  onChange={setPendingFiles}
                  title="Upload Foto / Dokumen Tambahan"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={pendingFiles.length === 0 || uploadingFiles}
                    onClick={handleUploadMore}
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D615B] disabled:opacity-50 rounded-lg cursor-pointer"
                  >
                    {uploadingFiles ? 'Mengunggah...' : `Simpan ${pendingFiles.length} File`}
                  </button>
                </div>
              </div>
            )}

            {loadingAttach ? (
              <p className="text-[11px] text-[#657570]">Memuat lampiran...</p>
            ) : attachments.length === 0 ? (
              <p className="text-[11px] text-[#8E9C97]">
                Belum ada foto atau dokumen yang dilampirkan pada kunjungan ini.
              </p>
            ) : (
              <ul className="space-y-2">
                {attachments.map((item) => {
                  const isImg = isPreviewableImageMime(item.mime_type);
                  const canPrint = isImg || isPreviewablePdfMime(item.mime_type);
                  return (
                    <li
                      key={item.id}
                      className="p-2.5 rounded-lg bg-[#F8FAF9] border border-[#DDE4E0] space-y-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {isImg ? (
                          <Camera className="w-4 h-4 text-[#0F766E] shrink-0" />
                        ) : (
                          <FileText className="w-4 h-4 text-[#0284C7] shrink-0" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p
                            className="text-xs font-medium text-[#13201E] truncate"
                            title={item.original_name}
                          >
                            {item.original_name}
                          </p>
                          <p className="text-[11px] text-[#657570]">
                            {item.kind === 'foto' ? 'Foto' : 'Dokumen'} · {formatFileSize(item.size_bytes)}
                          </p>
                        </div>
                      </div>

                      {isAdmin && (
                        confirmAttachId === item.id ? (
                          <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-[#EFF3F1]">
                            <span className="text-[11px] text-[#BE123C] mr-auto">Hapus file?</span>
                            <button
                              type="button"
                              onClick={() => setConfirmAttachId(null)}
                              className="px-2 py-1 text-[11px] text-[#43534F] border border-[#DDE4E0] bg-white rounded cursor-pointer"
                            >
                              Batal
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteAttachment(item)}
                              className="px-2 py-1 text-[11px] font-semibold text-white bg-[#BE123C] rounded cursor-pointer"
                            >
                              Ya, Hapus
                            </button>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#EFF3F1]">
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewItem({
                                  ...item,
                                  patient_name: visit.patient_name,
                                  village: visit.village,
                                  visit_date: visit.visit_date,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#13201E] bg-white border border-[#DDE4E0] hover:bg-[#EFF3F1] rounded cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              Lihat
                            </button>
                            {canPrint && (
                              <button
                                type="button"
                                onClick={() => handlePrintAttachment(item)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#13201E] bg-white border border-[#DDE4E0] hover:bg-[#EFF3F1] rounded cursor-pointer"
                              >
                                <Printer className="w-3 h-3" />
                                Print
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDownloadAttachment(item)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#0F766E] bg-[#E8F3F1] hover:bg-[#D5EBE7] rounded cursor-pointer"
                            >
                              <Download className="w-3 h-3" />
                              Download
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmAttachId(item.id)}
                              className="ml-auto p-1 text-[#BE123C] hover:bg-[#FDEEEF] rounded cursor-pointer"
                              aria-label={`Hapus ${item.original_name}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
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

      <AttachmentViewerModal
        item={previewItem}
        onClose={() => setPreviewItem(null)}
        onDelete={isAdmin ? handleDeleteAttachment : undefined}
        onError={(msg) => setAttachErr(msg)}
      />
    </div>
  );
}
