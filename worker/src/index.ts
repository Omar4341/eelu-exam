import { sendGmailSmtp, type EmailMessage, type GmailSmtpConfig } from './gmailSmtp';
import {
  buildApiHeaders,
  buildCspHeader,
  buildSafeRedirectUrl,
  getClientIp,
  isAllowedOrigin,
  jsonResponse,
  normalizeExactOrigin,
  SlidingWindowRateLimiter,
  verifySupabaseActor,
  verifyTurnstileToken,
  type WorkerEnv,
} from './security';

export const NEUTRAL_FORGOT_PASSWORD_MESSAGE =
  'إذا كان هذا البريد الإلكتروني مسجلاً لدينا، فستصلك رسالة تحتوي على رابط ورمز إعادة تعيين كلمة السر خلال دقائق.';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface WorkerDeps {
  fetchFn?: typeof fetch;
  rateLimiter?: SlidingWindowRateLimiter;
  sendEmailFn?: (
    config: GmailSmtpConfig,
    msg: EmailMessage
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  nowFn?: () => number;
}

export function createWorkerHandler(deps: WorkerDeps = {}) {
  const fetchFn = deps.fetchFn ?? fetch;
  const rateLimiter = deps.rateLimiter ?? new SlidingWindowRateLimiter();
  const sendEmailFn = deps.sendEmailFn ?? sendGmailSmtp;
  const nowFn = deps.nowFn ?? (() => Date.now());

  return {
    async fetch(request: Request, env: WorkerEnv): Promise<Response> {
      const url = new URL(request.url);
      const pathname = url.pathname;

      // 1. Non-API requests serve the built React SPA via Cloudflare Workers Static Assets
      if (!pathname.startsWith('/api/')) {
        if (env.ASSETS) {
          const assetRes = await env.ASSETS.fetch(request);
          const headers = new Headers(assetRes.headers);
          headers.set('Content-Security-Policy', buildCspHeader(env));
          headers.set('X-Content-Type-Options', 'nosniff');
          headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
          headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
          headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
          return new Response(assetRes.body, {
            status: assetRes.status,
            statusText: assetRes.statusText,
            headers,
          });
        }
        return new Response('Not Found', { status: 404 });
      }

      // 2. Strict Origin enforcement (NEVER allows wildcard *.workers.dev; localhost only on staging)
      const requestOrigin = request.headers.get('Origin');
      if (requestOrigin && !isAllowedOrigin(requestOrigin, env)) {
        return new Response(JSON.stringify({ ok: false, error: 'Origin not allowed' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
        });
      }

      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: buildApiHeaders(request, env) });
      }

      // 3. Health check (no secrets, no internal details)
      if (pathname === '/api/health' && request.method === 'GET') {
        return jsonResponse({ ok: true, env: env.ENVIRONMENT ?? 'staging' }, 200, request, env);
      }

      // 4. Public "Forgot Password" (Turnstile + Rate Limit + ALWAYS neutral response)
      if (pathname === '/api/auth/forgot-password' && request.method === 'POST') {
        const ip = getClientIp(request);
        const now = nowFn();

        const ipCheck = rateLimiter.check(`forgot:ip:${ip}`, 3, 60 * 60 * 1000, now);
        if (!ipCheck.allowed) {
          return jsonResponse(
            {
              ok: false,
              code: 'RATE_LIMITED',
              error: 'تم تجاوز عدد محاولات إعادة التعيين المسموح به. يرجى الانتظار والمحاولة لاحقاً.',
            },
            429,
            request,
            env
          );
        }

        let body: { email?: string; turnstileToken?: string };
        try {
          body = (await request.json()) as { email?: string; turnstileToken?: string };
        } catch {
          return jsonResponse({ ok: false, error: 'بيانات الطلب غير صالحة.' }, 400, request, env);
        }

        const normalizedEmail = (body.email ?? '').trim().toLowerCase();
        if (!SIMPLE_EMAIL_RE.test(normalizedEmail)) {
          return jsonResponse({ ok: false, error: 'يرجى إدخال بريد إلكتروني صحيح.' }, 400, request, env);
        }

        const emailCheck = rateLimiter.check(`forgot:email:${normalizedEmail}`, 3, 60 * 60 * 1000, now);
        if (!emailCheck.allowed) {
          return jsonResponse(
            {
              ok: false,
              code: 'RATE_LIMITED',
              error: 'تم إرسال عدة طلبات لهذا البريد مؤخراً. يرجى الانتظار قبل المحاولة مجدداً.',
            },
            429,
            request,
            env
          );
        }

        const turnstile = await verifyTurnstileToken(body.turnstileToken, ip, env, fetchFn);
        if (!turnstile.ok) {
          return jsonResponse(
            { ok: false, code: 'CAPTCHA_FAILED', error: turnstile.error ?? 'فشل التحقق الأمني.' },
            400,
            request,
            env
          );
        }

        // Trigger Supabase Auth built-in recovery email via Gmail SMTP; swallow existence errors
        const supabaseBase = normalizeExactOrigin(env.SUPABASE_URL);
        const apiKey = env.SUPABASE_ANON_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
        if (supabaseBase && apiKey) {
          try {
            const redirectTo = buildSafeRedirectUrl(env, '/reset-password');
            await fetchFn(`${supabaseBase}/auth/v1/recover`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                apikey: apiKey,
              },
              body: JSON.stringify({
                email: normalizedEmail,
                redirect_to: redirectTo,
              }),
            });
          } catch {
            // Never reveal internal/account existence errors to the client
          }
        }

        // ALWAYS return the exact same neutral message whether the email exists or not
        return jsonResponse(
          { ok: true, message: NEUTRAL_FORGOT_PASSWORD_MESSAGE },
          200,
          request,
          env
        );
      }

      // 5. Authenticated "Password Changed" Security Alert (ONLY emails the caller's own verified email!)
      if (pathname === '/api/auth/password-changed-alert' && request.method === 'POST') {
        const verified = await verifySupabaseActor(request, env, fetchFn);
        if (!verified.ok) {
          return jsonResponse({ ok: false, code: verified.code, error: verified.error }, verified.status, request, env);
        }

        const now = nowFn();
        const rl = rateLimiter.check(`pw-alert:${verified.actor.userId}`, 5, 60 * 60 * 1000, now);
        if (!rl.allowed) {
          return jsonResponse({ ok: false, code: 'RATE_LIMITED', error: 'محاولات متكررة.' }, 429, request, env);
        }

        if (env.GMAIL_USER && env.GMAIL_APP_PASSWORD && verified.actor.email) {
          const safeAppLink = buildSafeRedirectUrl(env, '/');
          await sendEmailFn(
            { user: env.GMAIL_USER, appPassword: env.GMAIL_APP_PASSWORD, fromName: 'EELU EXAMS' },
            {
              to: verified.actor.email,
              subject: 'تنبيه أمني: تم تغيير كلمة سر حسابك في EELU EXAMS',
              text: `تم تغيير كلمة السر لحسابك في EELU EXAMS وتم تسجيل خروج جميع الأجهزة الأخرى تلقائياً.\nإذا لم تكن أنت من قام بذلك، يرجى إعادة تعيين كلمة السر فوراً عبر: ${safeAppLink}`,
              html: `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;line-height:1.8;">
                <h3>تنبيه أمني — EELU EXAMS</h3>
                <p>تم تغيير كلمة السر لحسابك بنجاح، وتم تسجيل خروج جميع الأجهزة الأخرى تلقائياً لحمايتك.</p>
                <p>إذا لم تكن أنت من قام بهذا التغيير، استخدم «نسيت كلمة السر» فوراً على المنصة: <a href="${safeAppLink}">${safeAppLink}</a></p>
              </div>`,
            }
          );
        }

        return jsonResponse({ ok: true }, 200, request, env);
      }

      // 6. Admin-Only "Send Password Reset Link" (Verified Admin + MFA aal2 + Rate Limit + Audit Log)
      // Admins can NEVER type, see, or set passwords, and NEVER change a user's email.
      const adminResetMatch = /^\/api\/admin\/users\/([^/]+)\/send-password-reset$/.exec(pathname);
      if (adminResetMatch && request.method === 'POST') {
        const targetUserId = decodeURIComponent(adminResetMatch[1]);
        if (!UUID_RE.test(targetUserId)) {
          return jsonResponse({ ok: false, error: 'معرّف المستخدم غير صالح.' }, 400, request, env);
        }

        const verified = await verifySupabaseActor(request, env, fetchFn);
        if (!verified.ok) {
          return jsonResponse({ ok: false, code: verified.code, error: verified.error }, verified.status, request, env);
        }

        // Refuse students strictly from DB role
        if (verified.actor.role !== 'admin') {
          return jsonResponse(
            { ok: false, code: 'FORBIDDEN', error: 'صلاحية الأدمن مطلوبة لهذا الإجراء.' },
            403,
            request,
            env
          );
        }

        // Enforce Admin MFA (aal2) strictly on the server
        if (verified.actor.aal !== 'aal2') {
          return jsonResponse(
            {
              ok: false,
              code: 'MFA_REQUIRED',
              error: 'يجب تفعيل وتأكيد التحقق بخطوتين (MFA) لحساب الأدمن قبل تنفيذ هذا الإجراء.',
            },
            403,
            request,
            env
          );
        }

        const now = nowFn();
        const adminLimit = rateLimiter.check(
          `admin-reset:actor:${verified.actor.userId}`,
          5,
          60 * 60 * 1000,
          now
        );
        if (!adminLimit.allowed) {
          return jsonResponse(
            { ok: false, code: 'RATE_LIMITED', error: 'تجاوزت الحد المسموح لإرسال روابط إعادة التعيين في الساعة.' },
            429,
            request,
            env
          );
        }

        const targetLimit = rateLimiter.check(
          `admin-reset:target:${targetUserId}`,
          2,
          60 * 60 * 1000,
          now
        );
        if (!targetLimit.allowed) {
          return jsonResponse(
            { ok: false, code: 'RATE_LIMITED', error: 'تم إرسال رابط إعادة تعيين لهذا المستخدم مؤخراً.' },
            429,
            request,
            env
          );
        }

        const supabaseBase = normalizeExactOrigin(env.SUPABASE_URL);
        if (!supabaseBase || !env.SUPABASE_SERVICE_ROLE_KEY) {
          return jsonResponse({ ok: false, error: 'إعدادات الخادم غير مكتملة.' }, 500, request, env);
        }

        // Look up the user's immutable registered email directly from Supabase Auth Admin API
        const targetRes = await fetchFn(
          `${supabaseBase}/auth/v1/admin/users/${encodeURIComponent(targetUserId)}`,
          {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
              apikey: env.SUPABASE_SERVICE_ROLE_KEY,
            },
          }
        );

        if (!targetRes.ok) {
          return jsonResponse({ ok: false, error: 'لم يتم العثور على المستخدم.' }, 404, request, env);
        }

        const targetUser = (await targetRes.json()) as { id?: string; email?: string };
        if (!targetUser.email) {
          return jsonResponse({ ok: false, error: 'لا يوجد بريد إلكتروني مسجّل لهذا الحساب.' }, 400, request, env);
        }

        // Send built-in Supabase recovery email to the user's registered email ONLY
        const redirectTo = buildSafeRedirectUrl(env, '/reset-password');
        const recoverRes = await fetchFn(`${supabaseBase}/auth/v1/recover`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: env.SUPABASE_ANON_KEY || env.SUPABASE_SERVICE_ROLE_KEY,
          },
          body: JSON.stringify({
            email: targetUser.email,
            redirect_to: redirectTo,
          }),
        });

        if (!recoverRes.ok) {
          return jsonResponse(
            { ok: false, error: 'تعذر إرسال رابط إعادة تعيين كلمة السر حالياً.' },
            502,
            request,
            env
          );
        }

        // Record immutable audit log entry showing WHO triggered the reset link
        await fetchFn(`${supabaseBase}/rest/v1/audit_logs`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
            apikey: env.SUPABASE_SERVICE_ROLE_KEY,
            Prefer: 'return=minimal',
          },
          body: JSON.stringify({
            actor_id: verified.actor.userId,
            action: 'ADMIN_SENT_PASSWORD_RESET',
            target_type: 'user',
            target_id: targetUserId,
            metadata: {
              ip: getClientIp(request),
            },
          }),
        });

        return jsonResponse(
          { ok: true, message: 'تم إرسال رابط إعادة تعيين كلمة السر إلى البريد المسجّل للمستخدم.' },
          200,
          request,
          env
        );
      }

      // NO general /api/send-email endpoint exists — all other /api/* paths return 404
      return jsonResponse({ ok: false, error: 'Not Found' }, 404, request, env);
    },
  };
}

export default createWorkerHandler();
