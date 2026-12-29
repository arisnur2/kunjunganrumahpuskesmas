import { useEffect, useState } from 'react';
import { Download, FileText, Printer, Trash2, X } from 'lucide-react';
import {
  formatDateId,
  formatFileSize,
  isPreviewableImageMime,
  isPreviewablePdfMime,
  type VisitAttachmentMeta,
} from '../shared/constants';
import { api } from '../lib/api';

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Cetak foto atau PDF menggunakan hidden iframe dengan DOM API aman (tanpa innerHTML / document.write HTML mentah).
 */
export function printImageItemsSafely(
  title: string,
  items: Array<{ meta: VisitAttachmentMeta; blobUrl: string }>
): void {
  const existing = document.getElementById('pkm-attachment-print-frame');
  if (existing) existing.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'pkm-attachment-print-frame';
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    return;
  }

  // Clear default blank document safely
  while (doc.head.firstChild) doc.head.removeChild(doc.head.firstChild);
  while (doc.body.firstChild) doc.body.removeChild(doc.body.firstChild);

  const style = doc.createElement('style');
  style.textContent = `
    @page { size: A4; margin: 14mm; }
    body { font-family: Arial, sans-serif; color: #13201E; margin: 0; }
    .hdr { border-bottom: 2px solid #0D2926; padding-bottom: 8px; margin-bottom: 14px; }
    .hdr h1 { font-size: 16px; margin: 0 0 2px; }
    .hdr p { font-size: 11px; color: #43534F; margin: 0; }
    .grid { display: grid; grid-template-columns: ${items.length > 1 ? '1fr 1fr' : '1fr'}; gap: 14px; }
    .card { break-inside: avoid; border: 1px solid #DDE4E0; border-radius: 6px; padding: 10px; }
    .card img { width: 100%; max-height: ${items.length > 1 ? '260px' : '720px'}; object-fit: contain; display: block; background: #F8FAF9; }
    .cap { margin-top: 8px; font-size: 11px; line-height: 1.4; }
    .cap strong { display: block; font-size: 12px; }
  `;
  doc.head.appendChild(style);

  const header = doc.createElement('div');
  header.className = 'hdr';
  const h1 = doc.createElement('h1');
  h1.textContent = 'UPT Puskesmas Kebonagung · Pacitan';
  const sub = doc.createElement('p');
  sub.textContent = title;
  header.appendChild(h1);
  header.appendChild(sub);
  doc.body.appendChild(header);

  const grid = doc.createElement('div');
  grid.className = 'grid';

  const imgPromises: Promise<void>[] = [];
  for (const entry of items) {
    const card = doc.createElement('div');
    card.className = 'card';

    const img = doc.createElement('img');
    img.src = entry.blobUrl;
    img.alt = entry.meta.original_name;
    imgPromises.push(
      new Promise<void>((resolve) => {
        if (img.complete) return resolve();
        img.onload = () => resolve();
        img.onerror = () => resolve();
      })
    );
    card.appendChild(img);

    const cap = doc.createElement('div');
    cap.className = 'cap';
    const strong = doc.createElement('strong');
    strong.textContent = entry.meta.original_name;
    cap.appendChild(strong);

    const metaParts: string[] = [];
    if (entry.meta.patient_name) metaParts.push(entry.meta.patient_name);
    if (entry.meta.village) metaParts.push(`Desa ${entry.meta.village}`);
    if (entry.meta.visit_date) metaParts.push(formatDateId(entry.meta.visit_date));
    if (entry.meta.category) metaParts.push(entry.meta.category);
    if (metaParts.length > 0) {
      const p = doc.createElement('div');
      p.textContent = metaParts.join(' · ');
      cap.appendChild(p);
    }

    card.appendChild(cap);
    grid.appendChild(card);
  }
  doc.body.appendChild(grid);

  Promise.all(imgPromises).then(() => {
    window.setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        window.setTimeout(() => iframe.remove(), 2000);
      }
    }, 150);
  });
}

export function printPdfBlobSafely(blobUrl: string): void {
  const existing = document.getElementById('pkm-pdf-print-frame');
  if (existing) existing.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'pkm-pdf-print-frame';
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '1px';
  iframe.style.height = '1px';
  iframe.style.border = '0';
  iframe.src = blobUrl;
  iframe.onload = () => {
    window.setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        window.setTimeout(() => iframe.remove(), 5000);
      }
    }, 250);
  };
  document.body.appendChild(iframe);
}

interface AttachmentViewerModalProps {
  item: VisitAttachmentMeta | null;
  onClose: () => void;
  onDelete?: (item: VisitAttachmentMeta) => Promise<void>;
  onError?: (msg: string) => void;
}

export function AttachmentViewerModal({
  item,
  onClose,
  onDelete,
  onError,
}: AttachmentViewerModalProps) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [blobUrl, setBlobUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadErr, setLoadErr] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!item) return;
    let active = true;
    let createdUrl = '';
    setLoading(true);
    setLoadErr('');
    setConfirmDel(false);
    setBlob(null);
    setBlobUrl('');

    api
      .fetchAttachmentBlob(item.id, false)
      .then((b) => {
        if (!active) return;
        createdUrl = URL.createObjectURL(b);
        setBlob(b);
        setBlobUrl(createdUrl);
      })
      .catch((err) => {
        if (!active) return;
        const msg = err instanceof Error ? err.message : 'Gagal memuat pratinjau file.';
        setLoadErr(msg);
        onError?.(msg);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id]);

  if (!item) return null;

  const isImg = isPreviewableImageMime(item.mime_type);
  const isPdf = isPreviewablePdfMime(item.mime_type);

  const handleDownload = async () => {
    try {
      const targetBlob = blob ?? (await api.fetchAttachmentBlob(item.id, true));
      triggerBlobDownload(targetBlob, item.original_name);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Gagal mengunduh file.');
    }
  };

  const handlePrint = () => {
    if (!blobUrl) return;
    if (isImg) {
      printImageItemsSafely(
        `Lampiran Foto · ${item.patient_name ? `${item.patient_name} · ` : ''}${item.original_name}`,
        [{ meta: item, blobUrl }]
      );
    } else if (isPdf) {
      printPdfBlobSafely(blobUrl);
    }
  };

  const handleDelete = async () => {
    if (!onDelete) return;
    setDeleting(true);
    try {
      await onDelete(item);
      onClose();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Gagal menghapus lampiran.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#071A18]/70 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white rounded-2xl border border-[#DDE4E0] w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Toolbar */}
        <div className="px-5 py-3.5 border-b border-[#EFF3F1] flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="font-display text-sm font-semibold text-[#13201E] truncate">
              {item.original_name}
            </h3>
            <p className="text-[11px] text-[#657570] truncate mt-0.5">
              {item.kind === 'foto' ? 'Foto' : 'Dokumen'} · {formatFileSize(item.size_bytes)}
              {item.patient_name ? ` · ${item.patient_name}` : ''}
              {item.village ? ` (${item.village})` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {(isImg || isPdf) && (
              <button
                type="button"
                disabled={!blobUrl || loading}
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#13201E] bg-[#F3F6F5] hover:bg-[#E7EEEC] border border-[#DDE4E0] disabled:opacity-50 rounded-lg cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print
              </button>
            )}
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D615B] rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </button>
            {onDelete &&
              (confirmDel ? (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => setConfirmDel(false)}
                    className="px-2.5 py-1.5 text-[11px] font-medium text-[#43534F] bg-white border border-[#DDE4E0] rounded-lg cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleDelete}
                    className="px-2.5 py-1.5 text-[11px] font-semibold text-white bg-[#BE123C] hover:bg-[#9F1239] rounded-lg cursor-pointer"
                  >
                    {deleting ? 'Menghapus...' : 'Ya, Hapus'}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDel(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#BE123C] bg-[#FDEEEF] hover:bg-[#FBD5D9] rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus
                </button>
              ))}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pratinjau"
              className="p-1.5 text-[#657570] hover:text-[#13201E] hover:bg-[#EFF3F1] rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Viewer Body */}
        <div className="flex-1 overflow-auto bg-[#F3F6F5] p-4 flex items-center justify-center min-h-[320px]">
          {loading ? (
            <p className="text-xs text-[#657570]">Memuat file...</p>
          ) : loadErr ? (
            <p className="text-xs text-[#BE123C]">{loadErr}</p>
          ) : isImg && blobUrl ? (
            <img
              src={blobUrl}
              alt={item.original_name}
              className="max-w-full max-h-[70vh] object-contain rounded-lg bg-white border border-[#DDE4E0]"
            />
          ) : isPdf && blobUrl ? (
            <iframe
              src={blobUrl}
              title={item.original_name}
              className="w-full h-[70vh] rounded-lg bg-white border border-[#DDE4E0]"
            />
          ) : (
            <div className="text-center space-y-3 py-10 px-6 bg-white rounded-xl border border-[#DDE4E0] max-w-md">
              <FileText className="w-10 h-10 text-[#0284C7] mx-auto" />
              <div>
                <p className="text-sm font-semibold text-[#13201E] break-all">
                  {item.original_name}
                </p>
                <p className="text-xs text-[#657570] mt-1">
                  Pratinjau langsung tidak tersedia untuk format dokumen ini. Silakan klik tombol <strong>Download</strong> untuk membukanya.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D615B] rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download Dokumen
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
