import { useRef, useState, type ChangeEvent } from 'react';
import { AlertCircle, Camera, FileText, Upload, X } from 'lucide-react';
import {
  MAX_ATTACHMENTS_PER_KIND,
  MAX_ATTACHMENT_BYTES,
  formatFileSize,
  type AttachmentKind,
} from '../shared/constants';
import { api } from '../lib/api';

export interface PendingAttachment {
  localId: string;
  kind: AttachmentKind;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  data_base64: string;
  previewUrl?: string;
}

const FOTO_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const DOKUMEN_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
]);

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca file.'));
    reader.readAsDataURL(file);
  });
}

function estimateBase64Bytes(b64: string): number {
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

async function compressImageFile(file: File): Promise<{ mime: string; b64: string; size: number; previewUrl: string }> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gambar tidak dapat diproses.'));
      el.src = bitmapUrl;
    });

    const maxDim = 1400;
    let { width, height } = img;
    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height);
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      const raw = await readFileAsBase64(file);
      return { mime: file.type, b64: raw, size: file.size, previewUrl: `data:${file.type};base64,${raw}` };
    }
    ctx.drawImage(img, 0, 0, width, height);

    let quality = 0.8;
    let dataUrl = canvas.toDataURL('image/jpeg', quality);
    let b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    let size = estimateBase64Bytes(b64);

    // Turunkan kualitas bila masih di atas 1.15 MB
    while (size > MAX_ATTACHMENT_BYTES - 50_000 && quality > 0.45) {
      quality -= 0.1;
      dataUrl = canvas.toDataURL('image/jpeg', quality);
      b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
      size = estimateBase64Bytes(b64);
    }

    return {
      mime: 'image/jpeg',
      b64,
      size,
      previewUrl: dataUrl,
    };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export async function uploadPendingAttachments(
  visitId: number,
  items: PendingAttachment[]
): Promise<{ uploaded: number; failed: string[] }> {
  let uploaded = 0;
  const failed: string[] = [];
  for (const item of items) {
    try {
      await api.uploadAttachment(visitId, {
        kind: item.kind,
        original_name: item.original_name,
        mime_type: item.mime_type,
        data_base64: item.data_base64,
      });
      uploaded += 1;
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Gagal mengunggah';
      failed.push(`${item.original_name} (${reason})`);
    }
  }
  return { uploaded, failed };
}

interface AttachmentUploadFieldProps {
  items: PendingAttachment[];
  onChange: (next: PendingAttachment[]) => void;
  title?: string;
}

export function AttachmentUploadField({
  items,
  onChange,
  title = 'Upload Foto & Dokumen Pendukung',
}: AttachmentUploadFieldProps) {
  const fotoInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const [processing, setProcessing] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  const photos = items.filter((i) => i.kind === 'foto');
  const docs = items.filter((i) => i.kind === 'dokumen');

  const handleSelect = async (kind: AttachmentKind, e: ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    e.target.value = '';
    if (fileList.length === 0) return;

    setErrMsg('');
    setProcessing(true);
    try {
      const existingCount = items.filter((x) => x.kind === kind).length;
      const available = MAX_ATTACHMENTS_PER_KIND - existingCount;
      if (available <= 0) {
        setErrMsg(`Maksimal ${MAX_ATTACHMENTS_PER_KIND} ${kind} per entri.`);
        return;
      }

      const added: PendingAttachment[] = [];
      const errors: string[] = [];

      for (const file of fileList.slice(0, available)) {
        const mime = (file.type || '').toLowerCase();
        if (kind === 'foto') {
          if (!FOTO_MIMES.has(mime)) {
            errors.push(`${file.name}: format foto harus JPG, PNG, atau WEBP.`);
            continue;
          }
          try {
            const compressed = await compressImageFile(file);
            if (compressed.size > MAX_ATTACHMENT_BYTES) {
              errors.push(`${file.name}: ukuran foto masih melebihi 1,2 MB setelah dikompres.`);
              continue;
            }
            const cleanName = file.name.replace(/\.(png|webp)$/i, '.jpg');
            added.push({
              localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
              kind: 'foto',
              original_name: cleanName.toLowerCase().endsWith('.jpg') || cleanName.toLowerCase().endsWith('.jpeg')
                ? cleanName
                : `${cleanName}.jpg`,
              mime_type: compressed.mime,
              size_bytes: compressed.size,
              data_base64: compressed.b64,
              previewUrl: compressed.previewUrl,
            });
          } catch {
            errors.push(`${file.name}: gagal memproses foto.`);
          }
        } else {
          if (!DOKUMEN_MIMES.has(mime)) {
            errors.push(`${file.name}: format harus PDF, DOC/DOCX, XLS/XLSX, TXT, JPG, PNG, atau WEBP.`);
            continue;
          }
          if (FOTO_MIMES.has(mime) && file.size > MAX_ATTACHMENT_BYTES) {
            const compressed = await compressImageFile(file);
            if (compressed.size > MAX_ATTACHMENT_BYTES) {
              errors.push(`${file.name}: melebihi batas 1,2 MB.`);
              continue;
            }
            added.push({
              localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
              kind: 'dokumen',
              original_name: file.name,
              mime_type: compressed.mime,
              size_bytes: compressed.size,
              data_base64: compressed.b64,
            });
          } else {
            if (file.size > MAX_ATTACHMENT_BYTES) {
              errors.push(`${file.name}: melebihi batas maksimal 1,2 MB.`);
              continue;
            }
            const b64 = await readFileAsBase64(file);
            added.push({
              localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
              kind: 'dokumen',
              original_name: file.name,
              mime_type: mime,
              size_bytes: file.size,
              data_base64: b64,
            });
          }
        }
      }

      if (fileList.length > available) {
        errors.push(`Hanya ${available} ${kind} tambahan yang dapat dipilih (maks. ${MAX_ATTACHMENTS_PER_KIND}).`);
      }

      if (added.length > 0) {
        onChange([...items, ...added]);
      }
      if (errors.length > 0) {
        setErrMsg(errors.join(' '));
      }
    } finally {
      setProcessing(false);
    }
  };

  const removeItem = (localId: string) => {
    onChange(items.filter((x) => x.localId !== localId));
  };

  return (
    <div className="rounded-xl border border-[#DDE4E0] bg-[#F8FAF9] p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-semibold text-[#13201E]">{title}</h4>
          <p className="text-[11px] text-[#657570] mt-0.5">
            Opsional · Maks. {MAX_ATTACHMENTS_PER_KIND} foto & {MAX_ATTACHMENTS_PER_KIND} dokumen (maks. 1,2 MB per file). Foto otomatis dikompres agar ringan.
          </p>
        </div>
        {processing && (
          <span className="text-[11px] font-medium text-[#0F766E]">Memproses file...</span>
        )}
      </div>

      {errMsg && (
        <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-[#FDEEEF] border border-[#F5C2C7] text-[#BE123C] text-[11px]">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{errMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {/* Upload Foto */}
        <div className="bg-white border border-[#DDE4E0] rounded-xl p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#13201E]">
              <Camera className="w-4 h-4 text-[#0F766E]" />
              <span>Upload Foto ({photos.length}/{MAX_ATTACHMENTS_PER_KIND})</span>
            </div>
            <button
              type="button"
              disabled={processing || photos.length >= MAX_ATTACHMENTS_PER_KIND}
              onClick={() => fotoInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-[#0F766E] bg-[#E8F3F1] hover:bg-[#D5EBE7] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-3 h-3" />
              Pilih Foto
            </button>
            <input
              ref={fotoInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              className="hidden"
              onChange={(e) => handleSelect('foto', e)}
            />
          </div>

          {photos.length === 0 ? (
            <p className="text-[11px] text-[#8E9C97]">
              JPG, PNG, atau WEBP (dokumentasi rumah, kegiatan, atau kondisi sanitasi).
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {photos.map((p) => (
                <div
                  key={p.localId}
                  className="relative group rounded-lg overflow-hidden border border-[#DDE4E0] bg-[#F3F6F5]"
                >
                  {p.previewUrl && (
                    <img
                      src={p.previewUrl}
                      alt={p.original_name}
                      className="w-full h-20 object-cover"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => removeItem(p.localId)}
                    aria-label={`Hapus ${p.original_name}`}
                    className="absolute top-1 right-1 p-1 rounded-full bg-[#13201E]/75 text-white hover:bg-[#BE123C] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                  <div className="px-1.5 py-1 bg-white">
                    <p className="text-[10px] font-medium text-[#13201E] truncate" title={p.original_name}>
                      {p.original_name}
                    </p>
                    <p className="text-[10px] text-[#657570] font-mono tabular-nums">
                      {formatFileSize(p.size_bytes)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Upload Dokumen */}
        <div className="bg-white border border-[#DDE4E0] rounded-xl p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#13201E]">
              <FileText className="w-4 h-4 text-[#0284C7]" />
              <span>Upload Dokumen ({docs.length}/{MAX_ATTACHMENTS_PER_KIND})</span>
            </div>
            <button
              type="button"
              disabled={processing || docs.length >= MAX_ATTACHMENTS_PER_KIND}
              onClick={() => docInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-[#0284C7] bg-[#E0F2FE] hover:bg-[#BAE6FD] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-3 h-3" />
              Pilih Dokumen
            </button>
            <input
              ref={docInputRef}
              type="file"
              accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,.jpg,.jpeg,.png,.webp,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/plain,image/jpeg,image/png,image/webp"
              multiple
              className="hidden"
              onChange={(e) => handleSelect('dokumen', e)}
            />
          </div>

          {docs.length === 0 ? (
            <p className="text-[11px] text-[#8E9C97]">
              PDF, Word, Excel, TXT, atau scan gambar (formulir, surat rujukan, berita acara).
            </p>
          ) : (
            <ul className="space-y-1.5">
              {docs.map((d) => (
                <li
                  key={d.localId}
                  className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#F8FAF9] border border-[#EFF3F1]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-[#13201E] truncate" title={d.original_name}>
                        {d.original_name}
                      </p>
                      <p className="text-[10px] text-[#657570] font-mono tabular-nums">
                        {formatFileSize(d.size_bytes)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeItem(d.localId)}
                    aria-label={`Hapus ${d.original_name}`}
                    className="p-1 text-[#657570] hover:text-[#BE123C] rounded cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
