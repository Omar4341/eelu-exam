export const MAX_TICKET_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

export type AllowedTicketImageMime = 'image/png' | 'image/jpeg';

export interface ImageValidationResult {
  ok: boolean;
  mime?: AllowedTicketImageMime;
  size?: number;
  error?: string;
}

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_MAGIC = [0xff, 0xd8, 0xff];

function startsWithMagic(bytes: Uint8Array, magic: number[]): boolean {
  if (bytes.length < magic.length) return false;
  for (let i = 0; i < magic.length; i += 1) {
    if (bytes[i] !== magic[i]) return false;
  }
  return true;
}

function looksLikeSvgOrXml(bytes: Uint8Array): boolean {
  const sampleLen = Math.min(bytes.length, 512);
  let text = '';
  for (let i = 0; i < sampleLen; i += 1) {
    text += String.fromCharCode(bytes[i]);
  }
  const lower = text.trimStart().toLowerCase();
  return (
    lower.includes('<svg') ||
    lower.startsWith('<?xml') ||
    lower.includes('<!doctype svg')
  );
}

/**
 * Validates raw file bytes by actual content (magic bytes), NOT file extension.
 * Allows PNG and JPEG only, strictly blocks SVG/XML, max 2 MB.
 */
export function validateImageBytes(
  bytes: Uint8Array,
  filename?: string
): ImageValidationResult {
  if (filename && filename.trim().toLowerCase().endsWith('.svg')) {
    return { ok: false, error: 'ملفات SVG غير مسموح بها لأسباب أمنية. يُسمح بـ PNG أو JPG فقط.' };
  }

  if (bytes.byteLength === 0) {
    return { ok: false, error: 'الملف فارغ ولا يمكن إرفاقه.' };
  }

  if (bytes.byteLength > MAX_TICKET_IMAGE_BYTES) {
    return { ok: false, error: 'حجم الصورة يتجاوز الحد الأقصى المسموح (2 ميجابايت).' };
  }

  if (looksLikeSvgOrXml(bytes)) {
    return { ok: false, error: 'محتوى الملف يشير إلى SVG/XML وهو غير مسموح به. يُسمح بـ PNG أو JPG فقط.' };
  }

  if (startsWithMagic(bytes, PNG_MAGIC)) {
    return { ok: true, mime: 'image/png', size: bytes.byteLength };
  }

  if (startsWithMagic(bytes, JPEG_MAGIC)) {
    return { ok: true, mime: 'image/jpeg', size: bytes.byteLength };
  }

  return {
    ok: false,
    error: 'صيغة الملف غير مدعومة. يُسمح بصور PNG أو JPG حقيقية فقط.',
  };
}

function readFileBytes(file: File): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === 'function') {
    return file.arrayBuffer().then((buf) => new Uint8Array(buf));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(new Uint8Array(reader.result));
      } else {
        reject(new Error('Failed to read file bytes'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('File read error'));
    reader.readAsArrayBuffer(file);
  });
}

export async function validateTicketImageFile(file: File): Promise<ImageValidationResult> {
  if (file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg')) {
    return { ok: false, error: 'ملفات SVG غير مسموح بها لأسباب أمنية. يُسمح بـ PNG أو JPG فقط.' };
  }
  if (file.size > MAX_TICKET_IMAGE_BYTES) {
    return { ok: false, error: 'حجم الصورة يتجاوز الحد الأقصى المسموح (2 ميجابايت).' };
  }
  try {
    const bytes = await readFileBytes(file);
    return validateImageBytes(bytes, file.name);
  } catch {
    return { ok: false, error: 'تعذر قراءة محتوى الصورة. حاول اختيار الملف مرة أخرى.' };
  }
}
