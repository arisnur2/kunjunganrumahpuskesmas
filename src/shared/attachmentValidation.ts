import { MAX_ATTACHMENT_BYTES, type AttachmentKind } from './constants.ts';

export const ALLOWED_FOTO_MIMES = new Set<string>([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const ALLOWED_DOKUMEN_MIMES = new Set<string>([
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

const MIME_DEFAULT_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'text/plain': '.txt',
};

export function sanitizeAttachmentFilename(raw: string, mimeType: string): string {
  const base = String(raw || '')
    .split(/[\\/]/)
    .pop() || 'lampiran';
  const cleaned = base
    .replace(/[\r\n\t\0"<>:|?*]/g, '')
    .replace(/[^\p{L}\p{N}._\-() ]+/gu, '_')
    .trim()
    .slice(0, 120);
  const safe = cleaned && cleaned !== '.' && cleaned !== '..' ? cleaned : 'lampiran';
  const ext = MIME_DEFAULT_EXT[mimeType] || '';
  if (ext && !safe.toLowerCase().endsWith(ext) && !/\.[a-z0-9]{2,5}$/i.test(safe)) {
    return `${safe}${ext}`;
  }
  return safe;
}

export function stripBase64Prefix(raw: string): string {
  const trimmed = String(raw || '').trim();
  const commaIdx = trimmed.indexOf(',');
  if (trimmed.startsWith('data:') && commaIdx !== -1) {
    return trimmed.slice(commaIdx + 1).replace(/\s+/g, '');
  }
  return trimmed.replace(/\s+/g, '');
}

export function decodeBase64ToBytes(rawBase64: string): Uint8Array | null {
  const clean = stripBase64Prefix(rawBase64);
  if (!clean || !/^[A-Za-z0-9+/=]+$/.test(clean)) return null;
  try {
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export function verifyMagicBytes(bytes: Uint8Array, mimeType: string): boolean {
  if (bytes.length < 4) return false;
  if (mimeType === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (mimeType === 'image/webp') {
    return (
      bytes.length >= 12 &&
      bytes[0] === 0x52 && // R
      bytes[1] === 0x49 && // I
      bytes[2] === 0x46 && // F
      bytes[3] === 0x46 && // F
      bytes[8] === 0x57 && // W
      bytes[9] === 0x45 && // E
      bytes[10] === 0x42 && // B
      bytes[11] === 0x50 // P
    );
  }
  if (mimeType === 'application/pdf') {
    return (
      bytes.length >= 5 &&
      bytes[0] === 0x25 && // %
      bytes[1] === 0x50 && // P
      bytes[2] === 0x44 && // D
      bytes[3] === 0x46 && // F
      bytes[4] === 0x2d // -
    );
  }
  if (
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ) {
    return bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07);
  }
  if (mimeType === 'application/msword' || mimeType === 'application/vnd.ms-excel') {
    return bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
  }
  if (mimeType === 'text/plain') {
    // Reject obvious binary/NUL bytes in text files
    const checkLen = Math.min(bytes.length, 512);
    for (let i = 0; i < checkLen; i++) {
      if (bytes[i] === 0) return false;
    }
    return true;
  }
  return false;
}

export function isInlineSafeMime(mimeType: string): boolean {
  return mimeType === 'image/jpeg' || mimeType === 'image/png' || mimeType === 'image/webp' || mimeType === 'application/pdf';
}

export interface ValidatedAttachmentInput {
  kind: AttachmentKind;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  data_base64: string;
}

export function validateAttachmentUpload(raw: {
  kind?: unknown;
  original_name?: unknown;
  mime_type?: unknown;
  data_base64?: unknown;
}): { ok: true; data: ValidatedAttachmentInput } | { ok: false; error: string } {
  const kind: AttachmentKind = raw.kind === 'dokumen' ? 'dokumen' : 'foto';
  const mimeType = String(raw.mime_type || '').toLowerCase().trim();
  const allowedSet = kind === 'foto' ? ALLOWED_FOTO_MIMES : ALLOWED_DOKUMEN_MIMES;

  if (!allowedSet.has(mimeType)) {
    return {
      ok: false,
      error:
        kind === 'foto'
          ? 'Format foto harus JPG, PNG, atau WEBP.'
          : 'Format dokumen harus PDF, DOC, DOCX, XLS, XLSX, TXT, JPG, PNG, atau WEBP.',
    };
  }

  const cleanB64 = stripBase64Prefix(String(raw.data_base64 || ''));
  if (!cleanB64) {
    return { ok: false, error: 'Isi file tidak boleh kosong.' };
  }
  // Quick length guard before decoding (~4/3 overhead)
  if (cleanB64.length > Math.ceil((MAX_ATTACHMENT_BYTES * 4) / 3) + 16) {
    return { ok: false, error: 'Ukuran file melebihi batas maksimal 1,2 MB.' };
  }

  const bytes = decodeBase64ToBytes(cleanB64);
  if (!bytes || bytes.length === 0) {
    return { ok: false, error: 'Data file tidak valid atau rusak.' };
  }
  if (bytes.length > MAX_ATTACHMENT_BYTES) {
    return { ok: false, error: 'Ukuran file melebihi batas maksimal 1,2 MB.' };
  }
  if (!verifyMagicBytes(bytes, mimeType)) {
    return { ok: false, error: 'Isi file tidak sesuai dengan format yang dipilih.' };
  }

  return {
    ok: true,
    data: {
      kind,
      original_name: sanitizeAttachmentFilename(String(raw.original_name || ''), mimeType),
      mime_type: mimeType,
      size_bytes: bytes.length,
      data_base64: cleanB64,
    },
  };
}
