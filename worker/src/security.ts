import { AVATAR_ORIGIN, YOUTUBE_THUMB_ORIGIN } from '../../src/lib/safeUrl';

export interface R2ObjectBodyLike {
  body: ReadableStream<Uint8Array> | null;
  size: number;
  httpEtag?: string;
  arrayBuffer?: () => Promise<ArrayBuffer>;
}

export interface R2BucketLike {
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | ReadableStream | string | Blob,
    options?: {
      httpMetadata?: { contentType?: string; contentDisposition?: string; cacheControl?: string };
      customMetadata?: Record<string, string>;
    }
  ): Promise<unknown>;
  get(key: string): Promise<R2ObjectBodyLike | null>;
  delete(key: string): Promise<void>;
}

export interface WorkerEnv {
  ASSETS?: { fetch(request: Request): Promise<Response> };
  FILES_BUCKET?: R2BucketLike;
  ENVIRONMENT?: 'staging' | 'production';
  /** Exact full Worker origin (e.g. https://etqan-staging.myacct.workers.dev) — NEVER a wildcard */
  APP_ORIGIN: string;
  /** Exact public Supabase project URL (e.g. https://xxxx.supabase.co) */
  SUPABASE_URL: string;
  /** Public Supabase anon key */
  SUPABASE_ANON_KEY?: string;
  /** Secret: Supabase service_role key (Worker ONLY, never frontend) */
  SUPABASE_SERVICE_ROLE_KEY: string;
  /** Optional secret pepper mixed into SHA-256 rate-limit key hashes */
  RATE_LIMIT_PEPPER?: string;
  /** Secret: Cloudflare Turnstile secret key (verifies Turnstile ONCE on Worker forgot-password path) */
  TURNSTILE_SECRET_KEY?: string;
  /** Set to "true" so forgot-password fails closed unless Turnstile succeeds */
  TURNSTILE_REQUIRED?: string;
  /** Secret: Gmail address for SMTP (port 465 SMTPS) */
  GMAIL_USER?: string;
  /** Secret: Gmail App Password (Worker ONLY, never committed) */
  GMAIL_APP_PASSWORD?: string;
  /** Secret: Google AI Studio Gemini API Key (Worker ONLY, never in frontend) */
  GEMINI_API_KEY?: string;
  /** Must be "true" ONLY on staging; always "false" on production */
  ALLOW_LOCALHOST?: string;
}

export interface VerifiedActor {
  userId: string;
  email: string;
  role: 'student' | 'admin';
  aal: 'aal1' | 'aal2' | '';
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
  storageError?: boolean;
}

export interface RateLimiterStore {
  consume(
    keyHash: string,
    maxRequests: number,
    windowSeconds: number
  ): Promise<RateLimitResult>;
}

const LOCALHOST_DEV_ORIGINS = new Set([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);

/**
 * Validates that a configured origin is an exact full origin without wildcards.
 * Explicitly forbids `*.workers.dev` or `*`.
 */
export function normalizeExactOrigin(rawOrigin: string | undefined): string | null {
  if (!rawOrigin) return null;
  const trimmed = rawOrigin.trim();
  if (!trimmed || trimmed.includes('*')) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
    if (trimmed !== parsed.origin && trimmed !== parsed.origin + '/') return null;
    if (parsed.pathname !== '/' && parsed.pathname !== '') return null;
    if (parsed.search || parsed.hash) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Checks whether an incoming request Origin header is permitted.
 * - NEVER allows wildcards (`*` or `*.workers.dev`).
 * - Allows exact `APP_ORIGIN`.
 * - Allows `http://localhost:5173` ONLY on staging when `ALLOW_LOCALHOST === "true"`.
 */
export function isAllowedOrigin(
  requestOrigin: string | null,
  env: Pick<WorkerEnv, 'APP_ORIGIN' | 'ALLOW_LOCALHOST' | 'ENVIRONMENT'>
): boolean {
  if (!requestOrigin) return true;
  if (requestOrigin.includes('*')) return false;

  const exactAppOrigin = normalizeExactOrigin(env.APP_ORIGIN);
  if (exactAppOrigin && requestOrigin === exactAppOrigin) {
    return true;
  }

  const localhostAllowed = env.ALLOW_LOCALHOST === 'true' && env.ENVIRONMENT === 'staging';
  if (localhostAllowed && LOCALHOST_DEV_ORIGINS.has(requestOrigin)) {
    return true;
  }

  return false;
}

/**
 * Builds a strict redirect URL restricted to the exact configured APP_ORIGIN (never wildcard).
 */
export function buildSafeRedirectUrl(
  env: Pick<WorkerEnv, 'APP_ORIGIN'>,
  path: '/reset-password' | '/tickets' | '/'
): string {
  const exact = normalizeExactOrigin(env.APP_ORIGIN);
  if (!exact) {
    throw new Error('Invalid APP_ORIGIN configuration');
  }
  return `${exact}${path}`;
}

/**
 * Builds a strict CSP header covering ONLY the exact domains the app actually uses.
 * NEVER uses wildcard `*.workers.dev` or `*.supabase.co`.
 */
export function buildCspHeader(env: Pick<WorkerEnv, 'APP_ORIGIN' | 'SUPABASE_URL'>): string {
  const supabaseOrigin = normalizeExactOrigin(env.SUPABASE_URL);
  const supabaseWss = supabaseOrigin ? supabaseOrigin.replace(/^https:/, 'wss:') : '';
  const connectSources = ["'self'", supabaseOrigin, supabaseWss, 'https://challenges.cloudflare.com']
    .filter(Boolean)
    .join(' ');

  return [
    "default-src 'self'",
    "script-src 'self' https://challenges.cloudflare.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    `img-src 'self' data: blob: ${AVATAR_ORIGIN} ${YOUTUBE_THUMB_ORIGIN}`,
    'frame-src https://challenges.cloudflare.com https://www.youtube-nocookie.com https://drive.google.com',
    `connect-src ${connectSources}`,
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join('; ');
}

export function buildApiHeaders(
  request: Request,
  env: Pick<WorkerEnv, 'APP_ORIGIN' | 'ALLOW_LOCALHOST' | 'ENVIRONMENT'>
): Headers {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    Vary: request.method === 'OPTIONS' ? 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers' : 'Origin',
  });

  const origin = request.headers.get('Origin');
  if (origin && isAllowedOrigin(origin, env)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    headers.set('Access-Control-Expose-Headers', 'Retry-After');
  }

  return headers;
}

export function jsonResponse(
  body: unknown,
  status: number,
  request: Request,
  env: Pick<WorkerEnv, 'APP_ORIGIN' | 'ALLOW_LOCALHOST' | 'ENVIRONMENT'>,
  extraHeaders?: Record<string, string>
): Response {
  const headers = buildApiHeaders(request, env);
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      headers.set(k, v);
    }
  }
  return new Response(JSON.stringify(body), { status, headers });
}

/**
 * Trusts ONLY Cloudflare's `CF-Connecting-IP` header for real end-user IP.
 * Never trusts client-spoofable X-Forwarded-For for Supabase IP forwarding.
 */
export function getTrustedCloudflareIp(request: Request): string | null {
  const cfIp = request.headers.get('CF-Connecting-IP')?.trim();
  return cfIp && cfIp.length <= 64 ? cfIp : null;
}

export function getClientIp(request: Request): string {
  return getTrustedCloudflareIp(request) ?? 'unknown';
}

/**
 * Hashes rate-limit identifiers (IP, email, userId) with SHA-256 so raw PII is never stored
 * in `public.rate_limit_buckets`. Always returns a 64-character lowercase hex string.
 */
export async function hashRateLimitKey(
  scope: string,
  identifier: string,
  pepper = ''
): Promise<string> {
  const input = `${scope}:${pepper}:${identifier.trim().toLowerCase()}`;
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Persistent cross-isolate rate limiter backed by Supabase Postgres `public.consume_rate_limit`
 * (service_role only, atomic upsert, stores hashed keys only, cleans up expired rows).
 */
export function createSupabaseRateLimiter(
  env: Pick<WorkerEnv, 'SUPABASE_URL' | 'SUPABASE_SERVICE_ROLE_KEY'>,
  fetchFn: typeof fetch = fetch
): RateLimiterStore {
  return {
    async consume(keyHash, maxRequests, windowSeconds): Promise<RateLimitResult> {
      const supabaseBase = normalizeExactOrigin(env.SUPABASE_URL);
      if (!supabaseBase || !env.SUPABASE_SERVICE_ROLE_KEY) {
        return { allowed: false, remaining: 0, retryAfterSec: 60, storageError: true };
      }

      const res = await fetchFn(`${supabaseBase}/rest/v1/rpc/consume_rate_limit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
          apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        },
        body: JSON.stringify({
          p_key_hash: keyHash,
          p_max_requests: maxRequests,
          p_window_seconds: windowSeconds,
        }),
      });

      if (!res.ok) {
        // Fail closed rather than silently disabling rate limiting on DB errors
        return { allowed: false, remaining: 0, retryAfterSec: 60, storageError: true };
      }

      const data = (await res.json()) as {
        allowed?: boolean;
        remaining?: number;
        retry_after_sec?: number;
      };
      return {
        allowed: data.allowed === true,
        remaining: typeof data.remaining === 'number' ? data.remaining : 0,
        retryAfterSec: typeof data.retry_after_sec === 'number' ? data.retry_after_sec : 60,
      };
    },
  };
}

/**
 * Test-only in-memory rate limiter implementing the exact same `RateLimiterStore` contract.
 * Production & Staging Workers use `createSupabaseRateLimiter` (Postgres persistent).
 */
export class InMemoryTestRateLimiter implements RateLimiterStore {
  private buckets = new Map<string, { count: number; expiresAt: number }>();
  public seenHashes: string[] = [];

  constructor(private nowFn: () => number = () => Date.now()) {}

  async consume(
    keyHash: string,
    maxRequests: number,
    windowSeconds: number
  ): Promise<RateLimitResult> {
    this.seenHashes.push(keyHash);
    const now = this.nowFn();
    const existing = this.buckets.get(keyHash);
    if (!existing || existing.expiresAt <= now) {
      const expiresAt = now + windowSeconds * 1000;
      this.buckets.set(keyHash, { count: 1, expiresAt });
      return {
        allowed: 1 <= maxRequests,
        remaining: Math.max(0, maxRequests - 1),
        retryAfterSec: 0,
      };
    }

    existing.count += 1;
    const allowed = existing.count <= maxRequests;
    return {
      allowed,
      remaining: Math.max(0, maxRequests - existing.count),
      retryAfterSec: allowed ? 0 : Math.max(1, Math.ceil((existing.expiresAt - now) / 1000)),
    };
  }
}

/**
 * Decodes the JWT payload ONLY AFTER Supabase Auth has cryptographically verified the token.
 */
function decodeVerifiedJwtPayload(token: string): Record<string, unknown> {
  const parts = token.split('.');
  if (parts.length !== 3) return {};
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const json = atob(padded);
    const parsed: unknown = JSON.parse(json);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

export function extractBearerToken(request: Request): string | null {
  const auth = request.headers.get('Authorization') ?? '';
  const match = /^Bearer\s+([^\s]+)$/i.exec(auth.trim());
  return match ? match[1] : null;
}

/**
 * Verifies the user's Supabase JWT against Supabase Auth AND reads their role
 * directly from Postgres `public.user_roles` (never trusting client claims or body).
 */
export async function verifySupabaseActor(
  request: Request,
  env: WorkerEnv,
  fetchFn: typeof fetch = fetch
): Promise<
  | { ok: true; actor: VerifiedActor }
  | { ok: false; status: number; code: string; error: string }
> {
  const token = extractBearerToken(request);
  if (!token) {
    return { ok: false, status: 401, code: 'UNAUTHORIZED', error: 'جلسة الدخول مطلوبة.' };
  }

  const supabaseBase = normalizeExactOrigin(env.SUPABASE_URL);
  if (!supabaseBase || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return {
      ok: false,
      status: 500,
      code: 'SERVER_MISCONFIGURED',
      error: 'تعذر التحقق من الجلسة حالياً.',
    };
  }

  const userRes = await fetchFn(`${supabaseBase}/auth/v1/user`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    },
  });

  if (!userRes.ok) {
    return {
      ok: false,
      status: 401,
      code: 'INVALID_SESSION',
      error: 'جلسة الدخول غير صالحة أو منتهية.',
    };
  }

  const userData = (await userRes.json()) as { id?: string; email?: string };
  if (!userData.id) {
    return { ok: false, status: 401, code: 'INVALID_SESSION', error: 'جلسة الدخول غير صالحة.' };
  }

  const claims = decodeVerifiedJwtPayload(token);
  if (claims.exp !== undefined && (typeof claims.exp !== 'number' || !Number.isFinite(claims.exp) ||
      claims.exp <= Date.now() / 1000)) {
    return { ok: false, status: 401, code: 'INVALID_SESSION', error: 'جلسة الدخول غير صالحة أو منتهية.' };
  }
  const rawAal = typeof claims.aal === 'string' ? claims.aal : '';
  const aal: VerifiedActor['aal'] = rawAal === 'aal2' ? 'aal2' : rawAal === 'aal1' ? 'aal1' : '';

  const roleRes = await fetchFn(
    `${supabaseBase}/rest/v1/user_roles?user_id=eq.${encodeURIComponent(userData.id)}&select=role&limit=1`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      },
    }
  );

  let role: 'student' | 'admin' = 'student';
  if (roleRes.ok) {
    const rows = (await roleRes.json()) as Array<{ role?: string }>;
    if (rows[0]?.role === 'admin') {
      role = 'admin';
    }
  }

  return {
    ok: true,
    actor: {
      userId: userData.id,
      email: userData.email ?? '',
      role,
      aal,
    },
  };
}

/**
 * Verifies a Cloudflare Turnstile token ONCE in the Worker (required on `/api/auth/forgot-password`
 * because calling Supabase `/auth/v1/recover` with `service_role` bypasses GoTrue's verifyCaptcha).
 * - Fails closed (`503`) if `TURNSTILE_REQUIRED === "true"` and `TURNSTILE_SECRET_KEY` is missing.
 * - Verifies returned hostname against the exact configured APP_ORIGIN (never wildcard *.workers.dev).
 */
export async function verifyTurnstileTokenOnce(
  token: string | undefined,
  remoteIp: string | null,
  env: Pick<
    WorkerEnv,
    'TURNSTILE_SECRET_KEY' | 'TURNSTILE_REQUIRED' | 'APP_ORIGIN' | 'ALLOW_LOCALHOST' | 'ENVIRONMENT'
  >,
  fetchFn: typeof fetch = fetch
): Promise<{ ok: true } | { ok: false; status: number; code: string; error: string }> {
  const secret = env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) {
    if (env.TURNSTILE_REQUIRED === 'true') {
      return {
        ok: false,
        status: 503,
        code: 'CAPTCHA_MISCONFIGURED',
        error: 'التحقق الأمني غير مهيأ على الخادم حالياً.',
      };
    }
    return { ok: true };
  }

  if (!token || !token.trim()) {
    return {
      ok: false,
      status: 400,
      code: 'CAPTCHA_FAILED',
      error: 'يرجى إتمام التحقق الأمني أولاً.',
    };
  }

  const form = new URLSearchParams();
  form.set('secret', secret);
  form.set('response', token.trim());
  if (remoteIp && remoteIp !== 'unknown') {
    form.set('remoteip', remoteIp);
  }

  const res = await fetchFn('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: form,
  });

  if (!res.ok) {
    return {
      ok: false,
      status: 400,
      code: 'CAPTCHA_FAILED',
      error: 'تعذر التحقق الأمني، يرجى إعادة المحاولة.',
    };
  }

  const data = (await res.json()) as { success?: boolean; hostname?: string };
  if (!data.success) {
    return {
      ok: false,
      status: 400,
      code: 'CAPTCHA_FAILED',
      error: 'فشل التحقق الأمني، يرجى إعادة المحاولة.',
    };
  }

  const exactAppOrigin = normalizeExactOrigin(env.APP_ORIGIN);
  const expectedHost = exactAppOrigin ? new URL(exactAppOrigin).hostname : null;
  const localhostAllowed = env.ALLOW_LOCALHOST === 'true' && env.ENVIRONMENT !== 'production';

  if (data.hostname && expectedHost) {
    const allowedHosts = new Set<string>([expectedHost]);
    if (localhostAllowed) {
      allowedHosts.add('localhost');
      allowedHosts.add('127.0.0.1');
    }
    if (!allowedHosts.has(data.hostname)) {
      return {
        ok: false,
        status: 400,
        code: 'CAPTCHA_FAILED',
        error: 'نطاق التحقق الأمني غير مطابق.',
      };
    }
  }

  return { ok: true };
}
