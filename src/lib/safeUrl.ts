/**
 * Strict URL Allowlists (Audit H5).
 * Blocks `javascript:`, `vbscript:`, `data:text/html`, and `data:image/svg+xml` XSS vectors
 * on all external links, resource previews, and YouTube embeds.
 */

const YOUTUBE_ALLOWED_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'www.youtube-nocookie.com',
]);

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{6,20}$/;

/** Allows ONLY `https://` URLs. Returns normalized URL string or null. */
export function safeHttpsUrl(raw: string | undefined | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

// Keep the image preview policy in sync with the Worker. External study
// resources outside the list are still available as explicit HTTPS links.
export const AVATAR_ORIGIN = 'https://lh3.googleusercontent.com';
export const YOUTUBE_THUMB_ORIGIN = 'https://i.ytimg.com';

export function inlineImageUrl(raw: string | undefined | null): string | null {
  const src = safeMediaPreviewUrl(raw);
  if (!src) return null;
  if (src.startsWith('blob:') || src.startsWith('data:')) return src;
  try {
    const origin = globalThis.location?.origin ?? 'https://app.invalid';
    const url = new URL(src, origin);
    return url.origin === origin ||
      url.origin === AVATAR_ORIGIN ||
      url.origin === YOUTUBE_THUMB_ORIGIN
      ? src
      : null;
  } catch {
    return null;
  }
}

/**
 * Extracts a validated YouTube video ID from official YouTube watch/short/embed URLs.
 */
export function extractYouTubeVideoId(raw: string | undefined | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (!YOUTUBE_ALLOWED_HOSTS.has(host)) return null;

    let videoId: string | null = null;
    if (host === 'youtu.be') {
      videoId = parsed.pathname.split('/').filter(Boolean)[0] ?? null;
    } else if (parsed.pathname.startsWith('/embed/')) {
      videoId = parsed.pathname.split('/')[2] ?? null;
    } else if (parsed.pathname.startsWith('/shorts/')) {
      videoId = parsed.pathname.split('/')[2] ?? null;
    } else if (parsed.pathname === '/watch') {
      videoId = parsed.searchParams.get('v');
    }

    if (!videoId || !YOUTUBE_ID_RE.test(videoId)) return null;
    return videoId;
  } catch {
    return null;
  }
}

/**
 * Validates a YouTube URL (watch, short, or embed) and normalizes it strictly
 * to `https://www.youtube-nocookie.com/embed/<id>`. Rejects all non-YouTube URLs.
 */
export function safeYouTubeEmbedUrl(raw: string | undefined | null): string | null {
  const videoId = extractYouTubeVideoId(raw);
  return videoId ? `https://www.youtube-nocookie.com/embed/${videoId}` : null;
}

/**
 * Returns the official high-quality YouTube thumbnail URL (`https://i.ytimg.com/vi/<id>/hqdefault.jpg`)
 * strictly for validated YouTube links. Returns null for any non-YouTube URL.
 */
export function safeYouTubeThumbnailUrl(raw: string | undefined | null): string | null {
  const videoId = extractYouTubeVideoId(raw);
  return videoId ? `${YOUTUBE_THUMB_ORIGIN}/vi/${videoId}/hqdefault.jpg` : null;
}

/**
 * Allows safe image/media URLs for `<img src>` or uploaded object URLs:
 * - `https://...`
 * - `blob:...` (local browser object URLs created from validated blobs)
 * - Root-relative bundled assets `/...` (excluding `//...` protocol-relative)
 * - Safe raster data URLs (`data:image/png;base64,...`, `data:image/jpeg;base64,...`, `data:image/webp;base64,...`)
 * Strictly blocks `javascript:`, `data:text/html`, and `data:image/svg+xml`.
 */
export function safeMediaPreviewUrl(raw: string | undefined | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }

  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'blob:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}
