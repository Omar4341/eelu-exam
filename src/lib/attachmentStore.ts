import type { AllowedTicketImageMime } from './imageValidation';

import { isSupabaseConfigured } from './supabase';
import { fileService, isServerFileRef } from '../services/fileService';

const DB_NAME = 'etqan_ticket_attachments_db';
const DB_VERSION = 1;
const STORE_NAME = 'attachments';

export interface StoredAttachmentRecord {
  id: string;
  blob: Blob;
  name: string;
  mime: string;
  size: number;
  createdAt: string;
}

// Memory fallback used only in non-browser environments (e.g. Node/Vitest without IndexedDB)
const memoryFallback = new Map<string, StoredAttachmentRecord>();

function hasIndexedDB(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openAttachmentsDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('تعذر فتح قاعدة بيانات المرفقات'));
  });
}

export interface SaveAttachmentResult {
  ok: boolean;
  id?: string;
  error?: string;
}

/**
 * Stores an image blob in IndexedDB and returns ONLY its attachment ID
 * so localStorage never stores base64 images.
 */
export async function saveAttachment(
  file: Blob,
  meta: { name: string; mime: AllowedTicketImageMime; size: number }
): Promise<SaveAttachmentResult> {
  const id = `att-img-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const record: StoredAttachmentRecord = {
    id,
    blob: file,
    name: meta.name,
    mime: meta.mime,
    size: meta.size,
    createdAt: new Date().toISOString(),
  };

  if (!hasIndexedDB()) {
    memoryFallback.set(id, record);
    return { ok: true, id };
  }

  try {
    const db = await openAttachmentsDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(record);
      req.onerror = () => reject(req.error ?? new Error('فشل حفظ الصورة'));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('فشل حفظ الصورة في التخزين'));
      tx.onabort = () => reject(tx.error ?? new Error('تم إلغاء عملية حفظ الصورة'));
    });
    db.close();
    return { ok: true, id };
  } catch (err) {
    const isQuota =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED');
    return {
      ok: false,
      error: isQuota
        ? 'مساحة تخزين المتصفح ممتلئة ولا يمكن حفظ الصورة. تم الاحتفاظ بنص رسالتك دون فقدانه.'
        : 'تعذر حفظ الصورة في المتصفح. تم الاحتفاظ بنص رسالتك — يمكنك المحاولة مجدداً.',
    };
  }
}

export async function getAttachmentRecord(id: string): Promise<StoredAttachmentRecord | null> {
  if (!hasIndexedDB()) {
    return memoryFallback.get(id) ?? null;
  }

  try {
    const db = await openAttachmentsDB();
    const record = await new Promise<StoredAttachmentRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as StoredAttachmentRecord | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error('فشل قراءة المرفق'));
    });
    db.close();
    return record;
  } catch {
    return null;
  }
}

export async function getAttachmentObjectUrl(id: string): Promise<string | null> {
  if (isSupabaseConfigured || isServerFileRef(id)) {
    return fileService.getFileDisplayUrl(id);
  }
  const rec = await getAttachmentRecord(id);
  if (!rec) return null;
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    return URL.createObjectURL(rec.blob);
  }
  return null;
}

export async function deleteAttachment(id: string): Promise<void> {
  if (!hasIndexedDB()) {
    memoryFallback.delete(id);
    return;
  }
  try {
    const db = await openAttachmentsDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Best-effort cleanup
  }
}

/**
 * Stores a directly uploaded folder resource file (PDF / PNG / JPG / WebP) in IndexedDB
 * and returns only its fileId so localStorage stays lightweight.
 */
export async function saveResourceFile(file: File): Promise<SaveAttachmentResult> {
  const id = `res-file-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const record: StoredAttachmentRecord = {
    id,
    blob: file,
    name: file.name,
    mime: file.type || 'application/octet-stream',
    size: file.size,
    createdAt: new Date().toISOString(),
  };

  if (!hasIndexedDB()) {
    memoryFallback.set(id, record);
    return { ok: true, id };
  }

  try {
    const db = await openAttachmentsDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(record);
      req.onerror = () => reject(req.error ?? new Error('فشل حفظ الملف'));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('فشل حفظ الملف في التخزين'));
      tx.onabort = () => reject(tx.error ?? new Error('تم إلغاء عملية حفظ الملف'));
    });
    db.close();
    return { ok: true, id };
  } catch (err) {
    const isQuota =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED');
    return {
      ok: false,
      error: isQuota
        ? 'مساحة تخزين المتصفح ممتلئة ولا يمكن حفظ هذا الملف.'
        : 'تعذر حفظ الملف في المتصفح — حاول مرة أخرى.',
    };
  }
}

export function clearMemoryAttachmentsForTest(): void {
  memoryFallback.clear();
}
