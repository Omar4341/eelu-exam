import type { FilePurpose } from '../services/fileService';

interface OptimizeSpec {
  maxWidth: number;
  maxHeight: number;
  targetMime: 'image/webp' | 'image/jpeg';
  quality: number;
  fallbackQuality?: number;
}

const SPECS: Record<FilePurpose, OptimizeSpec> = {
  folder_cover: {
    maxWidth: 1200,
    maxHeight: 900,
    targetMime: 'image/webp',
    quality: 0.82,
    fallbackQuality: 0.7,
  },
  folder_resource: {
    maxWidth: 1600,
    maxHeight: 1600,
    targetMime: 'image/webp',
    quality: 0.84,
    fallbackQuality: 0.72,
  },
  question_image: {
    maxWidth: 1600,
    maxHeight: 1600,
    targetMime: 'image/webp',
    quality: 0.85,
    fallbackQuality: 0.74,
  },
  answer_image: {
    maxWidth: 1600,
    maxHeight: 1600,
    targetMime: 'image/webp',
    quality: 0.85,
    fallbackQuality: 0.74,
  },
  essay_attachment: {
    maxWidth: 1600,
    maxHeight: 1600,
    targetMime: 'image/webp',
    quality: 0.82,
    fallbackQuality: 0.7,
  },
  // ticket_attachment policy allows PNG/JPEG (not WebP) on the server
  ticket_attachment: {
    maxWidth: 1600,
    maxHeight: 1600,
    targetMime: 'image/jpeg',
    quality: 0.82,
  },
};

function renameExtension(filename: string, ext: string): string {
  const base = filename.replace(/\.[^.]+$/, '').trim() || 'image';
  return `${base}.${ext}`;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mime, quality);
    } catch {
      resolve(null);
    }
  });
}

async function loadImageDimensionsAndDraw(
  file: File,
  maxWidth: number,
  maxHeight: number
): Promise<{ canvas: HTMLCanvasElement; resized: boolean } | null> {
  if (typeof document === 'undefined') return null;

  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      try {
        const scale = Math.min(1, maxWidth / bitmap.width, maxHeight / bitmap.height);
        const width = Math.max(1, Math.round(bitmap.width * scale));
        const height = Math.max(1, Math.round(bitmap.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.drawImage(bitmap, 0, 0, width, height);
        return { canvas, resized: scale < 1 };
      } finally {
        bitmap.close();
      }
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  if (typeof Image === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return null;
  }

  const objUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = objUrl;
    });
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (!natW || !natH) return null;
    const scale = Math.min(1, maxWidth / natW, maxHeight / natH);
    const width = Math.max(1, Math.round(natW * scale));
    const height = Math.max(1, Math.round(natH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, width, height);
    return { canvas, resized: scale < 1 };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

/**
 * Automatically converts uploaded PNG/JPEG images (especially folder covers & thumbnails)
 * into lightweight, crisp WebP and downscales oversized dimensions right in the browser
 * before uploading to R2 — zero external libraries and safe fallback if unsupported.
 */
export async function optimizeImageForUpload(
  file: File,
  purpose: FilePurpose
): Promise<File> {
  const mime = (file.type || '').toLowerCase();
  if (mime !== 'image/png' && mime !== 'image/jpeg' && mime !== 'image/webp') {
    return file;
  }

  const spec = SPECS[purpose];
  // Already lightweight WebP under 140 KB: skip unnecessary re-encoding
  if (mime === spec.targetMime && file.size <= 140 * 1024) {
    return file;
  }

  const rendered = await loadImageDimensionsAndDraw(file, spec.maxWidth, spec.maxHeight);
  if (!rendered) return file;

  let blob = await canvasToBlob(rendered.canvas, spec.targetMime, spec.quality);
  if (!blob || blob.type !== spec.targetMime) {
    return file;
  }

  // If cover is still relatively heavy (> 350 KB), compress one step further
  if (spec.fallbackQuality && blob.size > 350 * 1024) {
    const tighter = await canvasToBlob(rendered.canvas, spec.targetMime, spec.fallbackQuality);
    if (tighter && tighter.type === spec.targetMime && tighter.size < blob.size) {
      blob = tighter;
    }
  }

  // Keep original only if it was already the target format AND smaller (not resized)
  if (!rendered.resized && mime === spec.targetMime && blob.size >= file.size) {
    return file;
  }
  // If converting PNG/JPEG produced an unexpectedly larger file without downscaling, keep original
  if (!rendered.resized && blob.size > file.size * 1.05 && file.size <= 2 * 1024 * 1024) {
    return file;
  }

  const ext = spec.targetMime === 'image/webp' ? 'webp' : 'jpg';
  return new File([blob], renameExtension(file.name, ext), {
    type: spec.targetMime,
    lastModified: Date.now(),
  });
}
