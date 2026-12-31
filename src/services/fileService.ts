import { optimizeImageForUpload } from '../lib/imageOptimizer';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export type FilePurpose =
  | 'folder_cover'
  | 'folder_resource'
  | 'question_image'
  | 'answer_image'
  | 'essay_attachment'
  | 'ticket_attachment';

export interface UploadFileOptions {
  purpose: FilePurpose;
  folderId?: string;
  examId?: string;
  attemptId?: string;
  ticketId?: string;
  allowGuest?: boolean;
}

export interface UploadFileResult {
  ok: boolean;
  id?: string;
  url?: string;
  mimeType?: 'image/png' | 'image/jpeg' | 'image/webp' | 'application/pdf';
  sizeBytes?: number;
  originalFilename?: string;
  error?: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const API_FILE_PATH_RE = /^\/api\/files\/([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})(?:\?.*)?$/i;

const objectUrlCache = new Map<string, string>();

export function extractServerFileId(raw: string | undefined | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (UUID_RE.test(trimmed)) return trimmed;
  const match = API_FILE_PATH_RE.exec(trimmed);
  return match ? match[1] : null;
}

export function isServerFileRef(raw: string | undefined | null): boolean {
  return extractServerFileId(raw) !== null;
}

async function getAccessToken(): Promise<string | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

/**
 * Single async client service for Private R2 Files via Worker (`/api/files/*`).
 * - Uploads via `POST /api/files/upload` (server verifies magic bytes, forbids SVG/HTML, stores in private R2).
 * - Downloads via `GET /api/files/:id` with `Authorization: Bearer` header (NEVER leaks JWT in URL query strings).
 */
export const fileService = {
  async uploadFile(file: File, options: UploadFileOptions): Promise<UploadFileResult> {
    const token = await getAccessToken();
    if (!token) {
      return { ok: false, error: 'يرجى تسجيل الدخول أولاً قبل رفع الملفات.' };
    }

    const optimizedFile = await optimizeImageForUpload(file, options.purpose);

    const form = new FormData();
    form.set('file', optimizedFile);
    form.set('purpose', options.purpose);
    if (options.folderId) form.set('folderId', options.folderId);
    if (options.examId) form.set('examId', options.examId);
    if (options.attemptId) form.set('attemptId', options.attemptId);
    if (options.ticketId) form.set('ticketId', options.ticketId);
    if (options.allowGuest) form.set('allowGuest', 'true');

    try {
      const res = await fetch('/api/files/upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: form,
      });

      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        file?: {
          id: string;
          url: string;
          mimeType: UploadFileResult['mimeType'];
          sizeBytes: number;
          originalFilename: string;
        };
      };

      if (!res.ok || !payload.ok || !payload.file) {
        return {
          ok: false,
          error: payload.error ?? 'تعذر رفع الملف إلى الخادم. تأكد من الصيغة والحجم وصلاحيتك.',
        };
      }

      return {
        ok: true,
        id: payload.file.id,
        url: payload.file.url,
        mimeType: payload.file.mimeType,
        sizeBytes: payload.file.sizeBytes,
        originalFilename: payload.file.originalFilename,
      };
    } catch {
      return { ok: false, error: 'تعذر الاتصال بخادم رفع الملفات. تأكد من اتصالك بالإنترنت.' };
    }
  },

  async getFileDisplayUrl(
    idOrPath: string,
    opts: { download?: boolean } = {}
  ): Promise<string | null> {
    const fileId = extractServerFileId(idOrPath);
    if (!fileId) return null;

    const cacheKey = `${fileId}:${opts.download ? 'dl' : 'inline'}`;
    const cached = objectUrlCache.get(cacheKey);
    if (cached) return cached;

    const token = await getAccessToken();
    const headers: Record<string, string> = {};
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    try {
      const query = opts.download ? '?download=1' : '';
      const res = await fetch(`/api/files/${encodeURIComponent(fileId)}${query}`, {
        method: 'GET',
        headers,
      });
      if (!res.ok) return null;
      const blob = await res.blob();
      if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return null;
      const objUrl = URL.createObjectURL(blob);
      objectUrlCache.set(cacheKey, objUrl);
      return objUrl;
    } catch {
      return null;
    }
  },

  revokeCachedUrls(): void {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      for (const url of objectUrlCache.values()) {
        URL.revokeObjectURL(url);
      }
    }
    objectUrlCache.clear();
  },
};
