import {
  extractBearerToken,
  getTrustedCloudflareIp,
  hashRateLimitKey,
  jsonResponse,
  normalizeExactOrigin,
  verifySupabaseActor,
  type RateLimiterStore,
  type WorkerEnv,
} from './security';

export type ServerSocAction =
  | 'login_success'
  | 'login_failure'
  | 'account_lockout'
  | 'password_changed'
  | 'permission_denied'
  | 'session_anomaly'
  | 'upload_rejected'
  | 'admin_action'
  | 'data_export'
  | 'exam_start'
  | 'exam_submit';

const CLIENT_REPORTABLE_ACTIONS = new Set<ServerSocAction>([
  'login_success',
  'login_failure',
  'password_changed',
  'permission_denied',
  'session_anomaly',
  'upload_rejected',
  'exam_start',
  'exam_submit',
]);

const ALLOWED_RESULTS = new Set(['success', 'failure', 'blocked']);
const ALLOWED_SEVERITIES = new Set(['critical', 'high', 'medium', 'low']);
const FORBIDDEN_META_KEY_RE = /(password|passwd|secret|token|cookie|authorization|jwt|apikey|api_key)/i;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function sanitizeWorkerSocMetadata(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (FORBIDDEN_META_KEY_RE.test(k)) continue;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = sanitizeWorkerSocMetadata(v);
    } else if (typeof v === 'string') {
      out[k] = v.slice(0, 300);
    } else if (typeof v === 'number' || typeof v === 'boolean' || v === null) {
      out[k] = v;
    }
  }
  return out;
}

export function deriveDeviceLabel(request: Request): string {
  const ua = request.headers.get('User-Agent') ?? '';
  if (!ua) return 'متصفح غير محدد';
  const os = /Windows/i.test(ua)
    ? 'Windows'
    : /Android/i.test(ua)
      ? 'Android'
      : /iPhone|iPad|iOS/i.test(ua)
        ? 'iOS'
        : /Mac OS/i.test(ua)
          ? 'macOS'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'جهاز غير معروف';
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /Chrome\//i.test(ua)
      ? 'Chrome'
      : /Firefox\//i.test(ua)
        ? 'Firefox'
        : /Safari\//i.test(ua)
          ? 'Safari'
          : 'متصفح';
  return `${browser} · ${os}`;
}

export interface BanCheckResult {
  banned: boolean;
  banId?: string;
  targetType?: 'user' | 'ip';
  reason?: string;
  isPermanent?: boolean;
  expiresAt?: string | null;
}

/**
 * Checks whether a user ID or trusted Cloudflare IP has an active ban in Postgres `public.soc_bans`.
 */
export async function checkSocBan(
  params: { userId?: string | null; ip?: string | null },
  env: Pick<WorkerEnv, 'SUPABASE_URL' | 'SUPABASE_SERVICE_ROLE_KEY'>,
  fetchFn: typeof fetch = fetch
): Promise<BanCheckResult> {
  const userId = params.userId && UUID_RE.test(params.userId) ? params.userId : null;
  const ip = params.ip && params.ip !== 'unknown' ? params.ip.trim() : null;
  if (!userId && !ip) return { banned: false };

  const supabaseBase = normalizeExactOrigin(env.SUPABASE_URL);
  if (!supabaseBase || !env.SUPABASE_SERVICE_ROLE_KEY) return { banned: false };

  try {
    const res = await fetchFn(`${supabaseBase}/rest/v1/rpc/soc_check_ban`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      },
      body: JSON.stringify({
        p_user_id: userId,
        p_ip: ip,
      }),
    });
    if (!res.ok) return { banned: false };
    const data = (await res.json()) as {
      banned?: boolean;
      ban_id?: string;
      target_type?: 'user' | 'ip';
      reason?: string;
      is_permanent?: boolean;
      expires_at?: string | null;
    };
    if (!data.banned) return { banned: false };
    return {
      banned: true,
      banId: data.ban_id,
      targetType: data.target_type,
      reason: data.reason,
      isPermanent: data.is_permanent,
      expiresAt: data.expires_at ?? null,
    };
  } catch {
    return { banned: false };
  }
}

export async function ingestServerSocEvent(
  params: {
    action: ServerSocAction;
    result: 'success' | 'failure' | 'blocked';
    summary: string;
    severity?: 'critical' | 'high' | 'medium' | 'low';
    userId?: string | null;
    actorName?: string | null;
    actorEmail?: string | null;
    ipAddress?: string | null;
    deviceInfo?: string | null;
    metadata?: Record<string, unknown>;
  },
  env: Pick<WorkerEnv, 'SUPABASE_URL' | 'SUPABASE_SERVICE_ROLE_KEY'>,
  fetchFn: typeof fetch = fetch
): Promise<{ ok: boolean; eventId?: string; triggeredRules?: string[] }> {
  const supabaseBase = normalizeExactOrigin(env.SUPABASE_URL);
  if (!supabaseBase || !env.SUPABASE_SERVICE_ROLE_KEY) return { ok: false };

  try {
    const res = await fetchFn(`${supabaseBase}/rest/v1/rpc/soc_ingest_event`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      },
      body: JSON.stringify({
        p_action: params.action,
        p_result: params.result,
        p_summary: params.summary.slice(0, 500),
        p_severity: params.severity ?? null,
        p_user_id: params.userId && UUID_RE.test(params.userId) ? params.userId : null,
        p_actor_name: params.actorName ? params.actorName.slice(0, 120) : null,
        p_actor_email: params.actorEmail ? params.actorEmail.slice(0, 180) : null,
        p_ip_address: params.ipAddress && params.ipAddress !== 'unknown' ? params.ipAddress : null,
        p_device_info: params.deviceInfo ? params.deviceInfo.slice(0, 120) : null,
        p_metadata: sanitizeWorkerSocMetadata(params.metadata),
      }),
    });

    if (!res.ok) return { ok: false };
    const data = (await res.json()) as {
      ok?: boolean;
      event_id?: string;
      triggered_rules?: string[];
    };
    return {
      ok: data.ok === true,
      eventId: data.event_id,
      triggeredRules: Array.isArray(data.triggered_rules) ? data.triggered_rules : [],
    };
  } catch {
    return { ok: false };
  }
}

/**
 * POST /api/soc/events
 * Server-side event collector:
 * - ALWAYS records trusted `CF-Connecting-IP` (client can NEVER spoof IP).
 * - Uses verified JWT user_id when signed in (client can NEVER spoof another user's ID).
 * - Only accepts non-privileged client telemetry actions (NEVER `admin_action`).
 * - Rate limited in Postgres per IP (60 / min).
 */
export async function handleSocEventIngest(
  request: Request,
  env: WorkerEnv,
  rateLimiter: RateLimiterStore,
  fetchFn: typeof fetch
): Promise<Response> {
  const cfIp = getTrustedCloudflareIp(request);
  const pepper = env.RATE_LIMIT_PEPPER ?? '';
  const rlHash = await hashRateLimitKey('soc:ingest:ip', cfIp ?? 'unknown', pepper);
  const rl = await rateLimiter.consume(rlHash, 60, 60);
  if (rl.storageError) {
    return jsonResponse({ ok: false, code: 'SERVICE_UNAVAILABLE', error: 'الخدمة غير متاحة مؤقتاً.' }, 503, request, env);
  }
  if (!rl.allowed) {
    return jsonResponse(
      { ok: false, code: 'RATE_LIMITED', error: 'تم تجاوز الحد المسموح لتسجيل الأحداث.' },
      429,
      request,
      env,
      { 'Retry-After': String(rl.retryAfterSec) }
    );
  }

  let body: {
    action?: string;
    result?: string;
    severity?: string;
    summary?: string;
    actor_email?: string;
    metadata?: Record<string, unknown>;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse({ ok: false, error: 'بيانات الحدث غير صالحة.' }, 400, request, env);
  }

  const action = String(body.action ?? '').trim() as ServerSocAction;
  const result = String(body.result ?? '').trim();
  const summary = String(body.summary ?? '').trim();
  if (!CLIENT_REPORTABLE_ACTIONS.has(action) || !ALLOWED_RESULTS.has(result) || !summary) {
    return jsonResponse({ ok: false, error: 'نوع الحدث أو النتيجة غير مسموح به.' }, 400, request, env);
  }

  const rawSev = String(body.severity ?? '').trim();
  const severity = ALLOWED_SEVERITIES.has(rawSev)
    ? (rawSev as 'critical' | 'high' | 'medium' | 'low')
    : undefined;

  let verifiedUserId: string | null = null;
  let verifiedEmail: string | null = null;
  if (extractBearerToken(request)) {
    const verified = await verifySupabaseActor(request, env, fetchFn);
    if (verified.ok) {
      verifiedUserId = verified.actor.userId;
      verifiedEmail = verified.actor.email;

      // Enforce user ban on authenticated telemetry too
      const userBan = await checkSocBan({ userId: verifiedUserId }, env, fetchFn);
      if (userBan.banned) {
        return jsonResponse(
          { ok: false, code: 'BANNED', error: 'تم تقييد هذا الحساب من قِبل إدارة الأمان.' },
          403,
          request,
          env
        );
      }
    }
  }

  // Only allow email hint on unauthenticated login_failure (e.g. wrong password)
  const emailToStore =
    verifiedEmail ??
    (action === 'login_failure' && typeof body.actor_email === 'string'
      ? body.actor_email.trim().toLowerCase().slice(0, 180)
      : null);

  const ingested = await ingestServerSocEvent(
    {
      action,
      result: result as 'success' | 'failure' | 'blocked',
      severity,
      summary,
      userId: verifiedUserId,
      actorEmail: emailToStore,
      ipAddress: cfIp,
      deviceInfo: deriveDeviceLabel(request),
      metadata: body.metadata,
    },
    env,
    fetchFn
  );

  if (!ingested.ok) {
    return jsonResponse({ ok: false, error: 'تعذر تسجيل الحدث.' }, 502, request, env);
  }

  return jsonResponse({ ok: true, eventId: ingested.eventId }, 201, request, env);
}

/**
 * POST /api/soc/users/:userId/auth-ban
 * Verified Admin (aal2) ONLY: synchronizes a user ban/unban with Supabase Auth Admin API
 * (`ban_duration`) so banned accounts cannot even obtain fresh login tokens.
 * Admin can NEVER lock/ban themselves.
 */
export async function handleSocSyncAuthBan(
  targetUserId: string,
  request: Request,
  env: WorkerEnv,
  rateLimiter: RateLimiterStore,
  fetchFn: typeof fetch
): Promise<Response> {
  if (!UUID_RE.test(targetUserId)) {
    return jsonResponse({ ok: false, error: 'معرّف المستخدم غير صالح.' }, 400, request, env);
  }

  const verified = await verifySupabaseActor(request, env, fetchFn);
  if (!verified.ok) {
    return jsonResponse({ ok: false, code: verified.code, error: verified.error }, verified.status, request, env);
  }
  if (verified.actor.role !== 'admin') {
    void ingestServerSocEvent(
      {
        action: 'permission_denied',
        result: 'blocked',
        severity: 'high',
        summary: 'محاولة غير مصرح بها لتنفيذ حظر Auth من حساب طالب',
        userId: verified.actor.userId,
        actorEmail: verified.actor.email,
        ipAddress: getTrustedCloudflareIp(request),
        deviceInfo: deriveDeviceLabel(request),
        metadata: { path: '/api/soc/users/:id/auth-ban' },
      },
      env,
      fetchFn
    );
    return jsonResponse({ ok: false, code: 'FORBIDDEN', error: 'صلاحية الأدمن مطلوبة.' }, 403, request, env);
  }
  if (verified.actor.aal !== 'aal2') {
    return jsonResponse(
      { ok: false, code: 'MFA_REQUIRED', error: 'يتطلب التحقق بخطوتين (MFA) للأدمن.' },
      403,
      request,
      env
    );
  }
  if (targetUserId === verified.actor.userId) {
    return jsonResponse(
      { ok: false, code: 'SELF_ACTION_FORBIDDEN', error: 'لا يمكنك حظر أو قفل حسابك الشخصي.' },
      403,
      request,
      env
    );
  }

  const pepper = env.RATE_LIMIT_PEPPER ?? '';
  const rlHash = await hashRateLimitKey('soc:auth-ban:admin', verified.actor.userId, pepper);
  const rl = await rateLimiter.consume(rlHash, 30, 900);
  if (rl.storageError) {
    return jsonResponse({ ok: false, code: 'SERVICE_UNAVAILABLE', error: 'الخدمة غير متاحة مؤقتاً.' }, 503, request, env);
  }
  if (!rl.allowed) {
    return jsonResponse({ ok: false, code: 'RATE_LIMITED', error: 'تم تجاوز الحد المسموح مؤقتاً.' }, 429, request, env);
  }

  let body: { banDuration?: string } = {};
  try {
    body = (await request.json()) as { banDuration?: string };
  } catch {
    body = {};
  }

  // Allow ONLY 'none' (unban) or safe hour strings like '24h', '168h', '876000h'
  const rawDur = String(body.banDuration ?? '24h').trim();
  const safeDuration = rawDur === 'none' || /^\d{1,6}h$/.test(rawDur) ? rawDur : '24h';

  const supabaseBase = normalizeExactOrigin(env.SUPABASE_URL);
  if (!supabaseBase || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return jsonResponse({ ok: false, error: 'إعدادات الخادم غير مكتملة.' }, 500, request, env);
  }

  const res = await fetchFn(
    `${supabaseBase}/auth/v1/admin/users/${encodeURIComponent(targetUserId)}`,
    {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      },
      body: JSON.stringify({ ban_duration: safeDuration }),
    }
  );

  if (!res.ok) {
    return jsonResponse({ ok: false, error: 'تعذر تحديث حالة قفل الحساب في المصادقة.' }, 502, request, env);
  }

  return jsonResponse({ ok: true, banDuration: safeDuration }, 200, request, env);
}

/**
 * Scheduled 3-day SOC retention cleanup runner invoked by Cloudflare Cron Trigger (`0 3 *\/3 * *`).
 */
export async function runScheduledSocCleanup(
  env: Pick<WorkerEnv, 'SUPABASE_URL' | 'SUPABASE_SERVICE_ROLE_KEY'>,
  fetchFn: typeof fetch = fetch
): Promise<{ ok: boolean; result?: Record<string, unknown> }> {
  const supabaseBase = normalizeExactOrigin(env.SUPABASE_URL);
  if (!supabaseBase || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return { ok: false };
  }

  const res = await fetchFn(`${supabaseBase}/rest/v1/rpc/soc_cleanup_old_records`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    },
    body: JSON.stringify({}),
  });

  if (!res.ok) return { ok: false };
  const data = (await res.json()) as Record<string, unknown>;
  return { ok: data.ok === true, result: data };
}
