export interface WorkerEnv {
  ASSETS?: { fetch(request: Request): Promise<Response> };
  ENVIRONMENT?: 'staging' | 'production';
  /** Exact full Worker origin (e.g. https://eelu-exams-staging.myacct.workers.dev) — NEVER a wildcard */
  APP_ORIGIN: string;
  /** Exact public Supabase project URL (e.g. https://xxxx.supabase.co) */
  SUPABASE_URL: string;
  /** Public Supabase anon key (used for auth recovery requests) */
  SUPABASE_ANON_KEY?: string;
  /** Secret: Supabase service_role key (Worker ONLY, never frontend) */
  SUPABASE_SERVICE_ROLE_KEY: string;
  /** Secret: Cloudflare Turnstile secret key */
  TURNSTILE_SECRET_KEY?: string;
  /** Secret: Gmail address for SMTP (port 465 SMTPS) */
  GMAIL_USER?: string;
  /** Secret: Gmail App Password (Worker ONLY, never committed) */
  GMAIL_APP_PASSWORD?: string;
  /** Must be "true" ONLY on staging; always "false" on production */
  ALLOW_LOCALHOST?: string;
}

export interface VerifiedActor {
  userId: string;
  email: string;
  role: 'student' | 'admin';
  aal: 'aal1' | 'aal2' | '';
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
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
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
  if (!requestOrigin) return true; // Same-origin navigations or non-CORS requests without Origin header
  if (requestOrigin.includes('*')) return false;

  const exactAppOrigin = normalizeExactOrigin(env.APP_ORIGIN);
  if (exactAppOrigin && requestOrigin === exactAppOrigin) {
    return true;
  }

  const localhostAllowed = env.ALLOW_LOCALHOST === 'true' && env.ENVIRONMENT !== 'production';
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
  path: '/reset-password' | '/'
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
    "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    'frame-src https://challenges.cloudflare.com https://www.youtube-nocookie.com',
    `connect-src ${connectSources}`,
    "object-src 'none'",
    "base-uri 'self'",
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
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    Vary: 'Origin',
  });

  const origin = request.headers.get('Origin');
  if (origin && isAllowedOrigin(origin, env)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  }

  return headers;
}

export function jsonResponse(
  body: unknown,
  status: number,
  request: Request,
  env: Pick<WorkerEnv, 'APP_ORIGIN' | 'ALLOW_LOCALHOST' | 'ENVIRONMENT'>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: buildApiHeaders(request, env),
  });
}

export function getClientIp(request: Request): string {
  return (
    request.headers.get('CF-Connecting-IP')?.trim() ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

/**
 * Sliding-window in-memory rate limiter (cleanly swappable to Cloudflare Rate Limiting binding).
 */
export class SlidingWindowRateLimiter {
  private buckets = new Map<string, number[]>();

  check(key: string, maxRequests: number, windowMs: number, nowMs = Date.now()): {
    allowed: boolean;
    remaining: number;
    retryAfterSec: number;
  } {
    const cutoff = nowMs - windowMs;
    const existing = (this.buckets.get(key) ?? []).filter((ts) => ts > cutoff);

    if (existing.length >= maxRequests) {
      const oldest = existing[0] ?? nowMs;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
      this.buckets.set(key, existing);
      return { allowed: false, remaining: 0, retryAfterSec };
    }

    existing.push(nowMs);
    this.buckets.set(key, existing);
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - existing.length),
      retryAfterSec: 0,
    };
  }

  reset(): void {
    this.buckets.clear();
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
    return JSON.parse(json) as Record<string, unknown>;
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
): Promise<{ ok: true; actor: VerifiedActor } | { ok: false; status: number; code: string; error: string }> {
  const token = extractBearerToken(request);
  if (!token) {
    return { ok: false, status: 401, code: 'UNAUTHORIZED', error: 'جلسة الدخول مطلوبة.' };
  }

  const supabaseBase = normalizeExactOrigin(env.SUPABASE_URL);
  if (!supabaseBase || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return { ok: false, status: 500, code: 'SERVER_MISCONFIGURED', error: 'تعذر التحقق من الجلسة حالياً.' };
  }

  // 1. Cryptographically validate JWT via Supabase Auth /auth/v1/user
  const userRes = await fetchFn(`${supabaseBase}/auth/v1/user`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    },
  });

  if (!userRes.ok) {
    return { ok: false, status: 401, code: 'INVALID_SESSION', error: 'جلسة الدخول غير صالحة أو منتهية.' };
  }

  const userData = (await userRes.json()) as { id?: string; email?: string };
  if (!userData.id) {
    return { ok: false, status: 401, code: 'INVALID_SESSION', error: 'جلسة الدخول غير صالحة.' };
  }

  // 2. Read AAL (aal1 vs aal2) from the now-verified JWT payload
  const claims = decodeVerifiedJwtPayload(token);
  const rawAal = typeof claims.aal === 'string' ? claims.aal : '';
  const aal: VerifiedActor['aal'] = rawAal === 'aal2' ? 'aal2' : rawAal === 'aal1' ? 'aal1' : '';

  // 3. Read authoritative role directly from Postgres `user_roles` using service_role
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
 * Verifies a Cloudflare Turnstile token when TURNSTILE_SECRET_KEY is configured.
 * Also checks that the returned hostname matches the exact configured APP_ORIGIN hostname (never wildcard).
 */
export async function verifyTurnstileToken(
  token: string | undefined,
  remoteIp: string,
  env: Pick<WorkerEnv, 'TURNSTILE_SECRET_KEY' | 'APP_ORIGIN' | 'ALLOW_LOCALHOST' | 'ENVIRONMENT'>,
  fetchFn: typeof fetch = fetch
): Promise<{ ok: boolean; error?: string }> {
  if (!env.TURNSTILE_SECRET_KEY) {
    return { ok: true }; // Not configured yet
  }
  if (!token || !token.trim()) {
    return { ok: false, error: 'يرجى إتمام التحقق الأمني أولاً.' };
  }

  const form = new URLSearchParams();
  form.set('secret', env.TURNSTILE_SECRET_KEY);
  form.set('response', token.trim());
  if (remoteIp && remoteIp !== 'unknown') {
    form.set('remoteip', remoteIp);
  }

  const res = await fetchFn('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: form,
  });

  if (!res.ok) {
    return { ok: false, error: 'تعذر التحقق الأمني، حاول مرة أخرى.' };
  }

  const data = (await res.json()) as { success?: boolean; hostname?: string };
  if (!data.success) {
    return { ok: false, error: 'فشل التحقق الأمني، يرجى إعادة المحاولة.' };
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
      return { ok: false, error: 'نطاق التحقق الأمني غير مطابق.' };
    }
  }

  return { ok: true };
}
