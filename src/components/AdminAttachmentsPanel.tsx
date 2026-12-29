import { useCallback, useEffect, useState } from 'react';
import {
  Camera,
  Download,
  Eye,
  FileText,
  Printer,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  VILLAGES,
  buildProgramMap,
  formatDateId,
  formatFileSize,
  isPreviewableImageMime,
  isPreviewablePdfMime,
  type ProgramDef,
  type VisitAttachmentMeta,
} from '../shared/constants';
import { api } from '../lib/api';
import {
  AttachmentViewerModal,
  printImageItemsSafely,
  printPdfBlobSafely,
  triggerBlobDownload,
} from './AttachmentViewerModal';

interface AdminAttachmentsPanelProps {
  programs: ProgramDef[];
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}

function AuthenticatedThumb({ id, alt }: { id: number; alt: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let active = true;
    let url = '';
    api
      .fetchAttachmentBlob(id, false)
      .then((blob) => {
        if (!active) return;
        url = URL.createObjectURL(blob);
        setSrc(url);
      })
      .catch(() => {
        // biarkan fallback placeholder
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);

  if (!src) {
    return (
      <div className="w-full h-36 bg-[#EFF3F1] flex items-center justify-center text-[#8E9C97]">
        <Camera className="w-6 h-6" />
      </div>
    );
  }
  return <img src={src} alt={alt} className="w-full h-36 object-cover bg-[#F3F6F5]" />;
}

export function AdminAttachmentsPanel({
  programs,
  onNotify,
  onError,
}: AdminAttachmentsPanelProps) {
  const programMap = buildProgramMap(programs);
  const [items, setItems] = useState<VisitAttachmentMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [kindFilter, setKindFilter] = useState<'semua' | 'foto' | 'dokumen'>('semua');
  const [programFilter, setProgramFilter] = useState('semua');
  const [villageFilter, setVillageFilter] = useState('semua');
  const [search, setSearch] = useState('');
  const [previewItem, setPreviewItem] = useState<VisitAttachmentMeta | null>(null);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [printingBatch, setPrintingBatch] = useState(false);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getAllAttachments({
        kind: kindFilter,
        program: programFilter,
        village: villageFilter,
        search: search.trim(),
      });
      setItems(res.items);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal memuat daftar foto & dokumen.');
    } finally {
      setLoading(false);
    }
  }, [kindFilter, programFilter, villageFilter, search, onError]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  const handleDownload = async (item: VisitAttachmentMeta) => {
    try {
      const blob = await api.fetchAttachmentBlob(item.id, true);
      triggerBlobDownload(blob, item.original_name);
      onNotify(`File "${item.original_name}" berhasil diunduh.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal mengunduh file.');
    }
  };

  const handlePrintSingle = async (item: VisitAttachmentMeta) => {
    try {
      const blob = await api.fetchAttachmentBlob(item.id, false);
      const url = URL.createObjectURL(blob);
      if (isPreviewableImageMime(item.mime_type)) {
        printImageItemsSafely(
          `Lampiran Foto · ${item.patient_name || ''} ${item.village ? `(${item.village})` : ''}`,
          [{ meta: item, blobUrl: url }]
        );
      } else if (isPreviewablePdfMime(item.mime_type)) {
        printPdfBlobSafely(url);
      } else {
        triggerBlobDownload(blob, item.original_name);
        onNotify('Format dokumen ini tidak dapat dicetak langsung — file diunduh untuk dicetak.');
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal mencetak file.');
    }
  };

  const handlePrintAllPhotos = async () => {
    const photos = items.filter((x) => isPreviewableImageMime(x.mime_type));
    if (photos.length === 0) return;
    setPrintingBatch(true);
    try {
      const loaded: Array<{ meta: VisitAttachmentMeta; blobUrl: string }> = [];
      for (const p of photos.slice(0, 20)) {
        const blob = await api.fetchAttachmentBlob(p.id, false);
        loaded.push({ meta: p, blobUrl: URL.createObjectURL(blob) });
      }
      printImageItemsSafely(
        `Galeri Foto Kunjungan (${loaded.length} foto)`,
        loaded
      );
      window.setTimeout(() => {
        for (const l of loaded) URL.revokeObjectURL(l.blobUrl);
      }, 15000);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal menyiapkan cetak galeri foto.');
    } finally {
      setPrintingBatch(false);
    }
  };

  const handleDelete = async (item: VisitAttachmentMeta) => {
    try {
      await api.deleteAttachment(item.id);
      setConfirmId(null);
      setItems((prev) => prev.filter((x) => x.id !== item.id));
      onNotify(`Lampiran "${item.original_name}" berhasil dihapus.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal menghapus lampiran.');
    }
  };

  const fotoCount = items.filter((i) => i.kind === 'foto').length;
  const docCount = items.filter((i) => i.kind === 'dokumen').length;

  return (
    <div className="space-y-4">
      {/* Filter & Actions Header */}
      <section className="bg-white border border-[#DDE4E0] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-[#13201E]">
              Galeri Foto & Dokumen Kunjungan
            </h3>
            <p className="text-xs text-[#657570] mt-0.5">
              Total tampil: <strong className="text-[#13201E]">{fotoCount}</strong> foto ·{' '}
              <strong className="text-[#13201E]">{docCount}</strong> dokumen. Admin dapat melihat, mencetak, mengunduh, dan menghapus.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {items.some((x) => isPreviewableImageMime(x.mime_type)) && (
              <button
                type="button"
                disabled={printingBatch}
                onClick={handlePrintAllPhotos}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#13201E] bg-[#F3F6F5] hover:bg-[#E7EEEC] border border-[#DDE4E0] disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                {printingBatch ? 'Menyiapkan...' : 'Cetak Semua Foto'}
              </button>
            )}
            <button
              type="button"
              onClick={loadItems}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0F766E] bg-[#E8F3F1] hover:bg-[#D5EBE7] rounded-lg whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Muat Ulang
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-[#657570] mb-1">Jenis File</label>
            <select
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value as 'semua' | 'foto' | 'dokumen')}
              className="w-full px-3 py-2 text-xs bg-white border border-[#DDE4E0] rounded-lg"
            >
              <option value="semua">Semua (Foto & Dokumen)</option>
              <option value="foto">Foto Saja</option>
              <option value="dokumen">Dokumen Saja</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#657570] mb-1">Program</label>
            <select
              value={programFilter}
              onChange={(e) => setProgramFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-[#DDE4E0] rounded-lg"
            >
              <option value="semua">Semua Program</option>
              {programs.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#657570] mb-1">Desa</label>
            <select
              value={villageFilter}
              onChange={(e) => setVillageFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-[#DDE4E0] rounded-lg"
            >
              <option value="semua">Semua Desa (12)</option>
              {VILLAGES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#657570] mb-1">Cari</label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#8E9C97] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Nama file, warga, petugas..."
                className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-[#DDE4E0] rounded-lg"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Grid */}
      {loading ? (
        <div className="bg-white border border-[#DDE4E0] rounded-xl p-10 text-center text-xs text-[#657570]">
          Memuat lampiran foto dan dokumen...
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white border border-[#DDE4E0] rounded-xl p-10 text-center">
          <p className="text-sm font-medium text-[#13201E]">
            Belum ada foto atau dokumen yang diunggah
          </p>
          <p className="text-xs text-[#657570] mt-1">
            Lampiran yang diunggah pada entri Kunjungan Rumah, 5 Pilar STBM, atau Portal Kader akan tampil di sini.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((item) => {
            const isImg = isPreviewableImageMime(item.mime_type);
            const prog = item.program_code ? programMap[item.program_code] : undefined;
            const canPrint = isImg || isPreviewablePdfMime(item.mime_type);

            return (
              <article
                key={item.id}
                className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => setPreviewItem(item)}
                  className="text-left block w-full cursor-pointer"
                >
                  {isImg ? (
                    <AuthenticatedThumb id={item.id} alt={item.original_name} />
                  ) : (
                    <div className="w-full h-36 bg-[#F0F9FF] flex flex-col items-center justify-center gap-2 text-[#0284C7]">
                      <FileText className="w-9 h-9" />
                      <span className="text-[11px] font-mono font-semibold uppercase">
                        {item.mime_type === 'application/pdf' ? 'PDF' : 'DOKUMEN'}
                      </span>
                    </div>
                  )}
                </button>

                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span
                        className={`font-semibold ${
                          item.kind === 'foto' ? 'text-[#0F766E]' : 'text-[#0284C7]'
                        }`}
                      >
                        {item.kind === 'foto' ? 'Foto' : 'Dokumen'}
                      </span>
                      <span className="font-mono text-[#657570] tabular-nums">
                        {formatFileSize(item.size_bytes)}
                      </span>
                    </div>
                    <p
                      className="text-xs font-semibold text-[#13201E] truncate"
                      title={item.original_name}
                    >
                      {item.original_name}
                    </p>
                    <p className="text-[11px] text-[#43534F] truncate">
                      {item.patient_name || `Kunjungan #${item.visit_id}`}
                      {item.village ? ` · ${item.village}` : ''}
                    </p>
                    <p className="text-[11px] text-[#657570] truncate">
                      {item.visit_date ? formatDateId(item.visit_date) : '-'}
                      {prog ? ` · ${prog.shortName}` : ''}
                      {item.category ? ` · ${item.category}` : ''}
                    </p>
                  </div>

                  {confirmId === item.id ? (
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#EFF3F1]">
                      <span className="text-[11px] font-medium text-[#BE123C]">Hapus permanen?</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmId(null)}
                          className="px-2.5 py-1 text-[11px] text-[#43534F] border border-[#DDE4E0] rounded-md cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          className="px-2.5 py-1 text-[11px] font-semibold text-white bg-[#BE123C] rounded-md cursor-pointer"
                        >
                          Hapus
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#EFF3F1]">
                      <button
                        type="button"
                        onClick={() => setPreviewItem(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#13201E] bg-[#F3F6F5] hover:bg-[#E7EEEC] rounded-md cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        Lihat
                      </button>
                      {canPrint && (
                        <button
                          type="button"
                          onClick={() => handlePrintSingle(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#13201E] bg-[#F3F6F5] hover:bg-[#E7EEEC] rounded-md cursor-pointer"
                        >
                          <Printer className="w-3 h-3" />
                          Print
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDownload(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#0F766E] bg-[#E8F3F1] hover:bg-[#D5EBE7] rounded-md cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        Unduh
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmId(item.id)}
                        className="ml-auto p-1.5 text-[#BE123C] hover:bg-[#FDEEEF] rounded-md cursor-pointer"
                        aria-label={`Hapus ${item.original_name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <AttachmentViewerModal
        item={previewItem}
        onClose={() => setPreviewItem(null)}
        onDelete={handleDelete}
        onError={onError}
      />
    </div>
  );
}
