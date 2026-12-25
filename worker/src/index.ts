import { sendGmailSmtp, type EmailMessage, type GmailSmtpConfig } from './gmailSmtp';
import {
  buildApiHeaders,
  buildCspHeader,
  buildSafeRedirectUrl,
  createSupabaseRateLimiter,
  getClientIp,
  getTrustedCloudflareIp,
  hashRateLimitKey,
  isAllowedOrigin,
  jsonResponse,
  normalizeExactOrigin,
  verifySupabaseActor,
  type RateLimiterStore,
  type WorkerEnv,
} from './security';

export const NEUTRAL_FORGOT_PASSWORD_MESSAGE =
  'إذا كان هذا البريد الإلكتروني مسجلاً لدينا، فستصلك رسالة تحتوي على رابط ورمز إعادة تعيين كلمة السر خلال دقائق.';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface WorkerDeps {
  fetchFn?: typeof fetch;
  /** Optional test override; in Staging/Production defaults to persistent Postgres `consume_rate_limit` */
  rateLimiterFactory?: (env: WorkerEnv, fetchFn: typeof fetch) => RateLimiterStore;
  sendEmailFn?: (
    config: GmailSmtpConfig,
    msg: EmailMessage
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
}

export function createWorkerHandler(deps: WorkerDeps = {}) {
  const fetchFn = deps.fetchFn ?? fetch;
  const rateLimiterFactory =
    deps.rateLimiterFactory ?? ((env, f) => createSupabaseRateLimiter(env, f));
  const sendEmailFn = deps.sendEmailFn ?? sendGmailSmtp;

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

      // 2. Strict Origin enforcement (NEVER allows wildcard *.workers.dev; localhost ONLY on staging)
      const requestOrigin = request.headers.get('Origin');
      if (requestOrigin && !isAllowedOrigin(requestOrigin, env)) {
        return new Response(JSON.stringify({ ok: false, error: 'Origin not allowed' }), {
          status: 403,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
          },
        });
      }

      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: buildApiHeaders(request, env) });
      }

      // 3. Health check (no secrets, no internal details)
      if (pathname === '/api/health' && request.method === 'GET') {
        return jsonResponse({ ok: true, env: env.ENVIRONMENT ?? 'staging' }, 200, request, env);
      }

      const rateLimiter = rateLimiterFactory(env, fetchFn);
      const pepper = env.RATE_LIMIT_PEPPER ?? '';

      // 4. Public "Forgot Password"
      // - Persistent cross-isolate hashed rate limits (IP & email) in Postgres (`consume_rate_limit`)
      // - Passes Turnstile captcha_token straight to Supabase (NEVER verifies it twice!)
      // - Sends `Sb-Forwarded-For: <CF-Connecting-IP>` with service_role key so Supabase rate-limits
      //   each end-user by their real IP instead of lumping all users under one Worker IP!
      // - ALWAYS returns the exact same neutral message whether the email exists or not.
      if (pathname === '/api/auth/forgot-password' && request.method === 'POST') {
        const cfIp = getTrustedCloudflareIp(request);
        const ipForLimit = cfIp ?? 'unknown';

        const ipHash = await hashRateLimitKey('forgot:ip', ipForLimit, pepper);
        const ipLimit = await rateLimiter.consume(ipHash, 3, 3600);
        if (ipLimit.storageError) {
          return jsonResponse(
            { ok: false, code: 'SERVICE_UNAVAILABLE', error: 'الخدمة غير متاحة مؤقتاً. حاول بعد قليل.' },
            503,
            request,
            env
          );
        }
        if (!ipLimit.allowed) {
          return jsonResponse(
            {
              ok: false,
              code: 'RATE_LIMITED',
              error: 'تم تجاوز عدد محاولات إعادة التعيين المسموح به. يرجى الانتظار والمحاولة لاحقاً.',
            },
            429,
            request,
            env,
            { 'Retry-After': String(ipLimit.retryAfterSec) }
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

        if (env.TURNSTILE_REQUIRED === 'true' && !body.turnstileToken?.trim()) {
          return jsonResponse(
            { ok: false, code: 'CAPTCHA_FAILED', error: 'يرجى إتمام التحقق الأمني أولاً.' },
            400,
            request,
            env
          );
        }

        const emailHash = await hashRateLimitKey('forgot:email', normalizedEmail, pepper);
        const emailLimit = await rateLimiter.consume(emailHash, 3, 3600);
        if (emailLimit.storageError) {
          return jsonResponse(
            { ok: false, code: 'SERVICE_UNAVAILABLE', error: 'الخدمة غير متاحة مؤقتاً.' },
            503,
            request,
            env
          );
        }
        if (!emailLimit.allowed) {
          return jsonResponse(
            {
              ok: false,
              code: 'RATE_LIMITED',
              error: 'تم إرسال عدة طلبات لهذا البريد مؤخراً. يرجى الانتظار قبل المحاولة مجدداً.',
            },
            429,
            request,
            env,
            { 'Retry-After': String(emailLimit.retryAfterSec) }
          );
        }

        const supabaseBase = normalizeExactOrigin(env.SUPABASE_URL);
        if (supabaseBase && env.SUPABASE_SERVICE_ROLE_KEY) {
          try {
            const redirectTo = buildSafeRedirectUrl(env, '/reset-password');
            const recoverHeaders: Record<string, string> = {
              'Content-Type': 'application/json',
              // Service-role key is required so Supabase Auth trusts Sb-Forwarded-For (IP Address Forwarding)
              apikey: env.SUPABASE_SERVICE_ROLE_KEY,
              Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
            };
            if (cfIp) {
              recoverHeaders['Sb-Forwarded-For'] = cfIp;
            }

            const recoverBody: Record<string, unknown> = {
              email: normalizedEmail,
              redirect_to: redirectTo,
            };
            if (body.turnstileToken?.trim()) {
              // Pass single-use captcha token directly to Supabase (verified once by Supabase Auth)
              recoverBody.gotrue_meta_security = {
                captcha_token: body.turnstileToken.trim(),
              };
            }

            const recoverRes = await fetchFn(`${supabaseBase}/auth/v1/recover`, {
              method: 'POST',
              headers: recoverHeaders,
              body: JSON.stringify(recoverBody),
            });

            if (recoverRes.status === 429) {
              return jsonResponse(
                {
                  ok: false,
                  code: 'RATE_LIMITED',
                  error: 'تم تجاوز الحد المسموح للطلبات. يرجى الانتظار والمحاولة لاحقاً.',
                },
                429,
                request,
                env
              );
            }

            if (recoverRes.status === 400) {
              const errJson = (await recoverRes.json().catch(() => ({}))) as {
                error_code?: string;
                msg?: string;
              };
              const msg = `${errJson.error_code ?? ''} ${errJson.msg ?? ''}`.toLowerCase();
              if (msg.includes('captcha')) {
                return jsonResponse(
                  { ok: false, code: 'CAPTCHA_FAILED', error: 'فشل التحقق الأمني، يرجى إعادة المحاولة.' },
                  400,
                  request,
                  env
                );
              }
            }
          } catch {
            // Swallow lookup/account existence errors to preserve neutral response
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

      // 5. Authenticated "Password Changed" Security Alert (ONLY emails caller's own verified email)
      if (pathname === '/api/auth/password-changed-alert' && request.method === 'POST') {
        const verified = await verifySupabaseActor(request, env, fetchFn);
        if (!verified.ok) {
          return jsonResponse(
            { ok: false, code: verified.code, error: verified.error },
            verified.status,
            request,
            env
          );
        }

        const alertKeyHash = await hashRateLimitKey('pw-alert:user', verified.actor.userId, pepper);
        const rl = await rateLimiter.consume(alertKeyHash, 5, 3600);
        if (rl.storageError) {
          return jsonResponse({ ok: false, code: 'SERVICE_UNAVAILABLE', error: 'الخدمة غير متاحة مؤقتاً.' }, 503, request, env);
        }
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

      // 6. Admin-Only "Send Password Reset Link"
      // - Verified Admin from Postgres `user_roles` + Server-enforced MFA (`aal2`)
      // - Persistent hashed atomic rate limits (5/hr/admin, 2/hr/target)
      // - Uses Supabase Admin `generate_link` (bypasses Turnstile cleanly) to get `hashed_token`,
      //   builds OUR scanner-safe `/reset-password?token_hash=...&type=recovery` link,
      //   and sends it ONLY via internal Gmail SMTPS to the user's registered email.
      // - NEVER returns or logs the reset link or token anywhere!
      const adminResetMatch = /^\/api\/admin\/users\/([^/]+)\/send-password-reset$/.exec(pathname);
      if (adminResetMatch && request.method === 'POST') {
        const targetUserId = decodeURIComponent(adminResetMatch[1]);
        if (!UUID_RE.test(targetUserId)) {
          return jsonResponse({ ok: false, error: 'معرّف المستخدم غير صالح.' }, 400, request, env);
        }

        const verified = await verifySupabaseActor(request, env, fetchFn);
        if (!verified.ok) {
          return jsonResponse(
            { ok: false, code: verified.code, error: verified.error },
            verified.status,
            request,
            env
          );
        }

        if (verified.actor.role !== 'admin') {
          return jsonResponse(
            { ok: false, code: 'FORBIDDEN', error: 'صلاحية الأدمن مطلوبة لهذا الإجراء.' },
            403,
            request,
            env
          );
        }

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

        const adminHash = await hashRateLimitKey('admin-reset:actor', verified.actor.userId, pepper);
        const adminLimit = await rateLimiter.consume(adminHash, 5, 3600);
        if (adminLimit.storageError) {
          return jsonResponse({ ok: false, code: 'SERVICE_UNAVAILABLE', error: 'الخدمة غير متاحة مؤقتاً.' }, 503, request, env);
        }
        if (!adminLimit.allowed) {
          return jsonResponse(
            { ok: false, code: 'RATE_LIMITED', error: 'تجاوزت الحد المسموح لإرسال روابط إعادة التعيين في الساعة.' },
            429,
            request,
            env,
            { 'Retry-After': String(adminLimit.retryAfterSec) }
          );
        }

        const targetHash = await hashRateLimitKey('admin-reset:target', targetUserId, pepper);
        const targetLimit = await rateLimiter.consume(targetHash, 2, 3600);
        if (targetLimit.storageError) {
          return jsonResponse({ ok: false, code: 'SERVICE_UNAVAILABLE', error: 'الخدمة غير متاحة مؤقتاً.' }, 503, request, env);
        }
        if (!targetLimit.allowed) {
          return jsonResponse(
            { ok: false, code: 'RATE_LIMITED', error: 'تم إرسال رابط إعادة تعيين لهذا المستخدم مؤخراً.' },
            429,
            request,
            env,
            { 'Retry-After': String(targetLimit.retryAfterSec) }
          );
        }

        const supabaseBase = normalizeExactOrigin(env.SUPABASE_URL);
        if (!supabaseBase || !env.SUPABASE_SERVICE_ROLE_KEY) {
          return jsonResponse({ ok: false, error: 'إعدادات الخادم غير مكتملة.' }, 500, request, env);
        }
        if (!env.GMAIL_USER || !env.GMAIL_APP_PASSWORD) {
          return jsonResponse(
            { ok: false, code: 'SMTP_NOT_CONFIGURED', error: 'إعدادات إرسال البريد غير مهيأة على الخادم.' },
            503,
            request,
            env
          );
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
          return jsonResponse(
            { ok: false, error: 'لا يوجد بريد إلكتروني مسجّل لهذا الحساب.' },
            400,
            request,
            env
          );
        }

        // Generate single-use recovery token_hash via Supabase Admin generate_link (never exposed to caller!)
        const redirectTo = buildSafeRedirectUrl(env, '/reset-password');
        const linkRes = await fetchFn(`${supabaseBase}/auth/v1/admin/generate_link`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
            apikey: env.SUPABASE_SERVICE_ROLE_KEY,
          },
          body: JSON.stringify({
            type: 'recovery',
            email: targetUser.email,
            redirect_to: redirectTo,
          }),
        });

        if (!linkRes.ok) {
          return jsonResponse(
            { ok: false, error: 'تعذر إنشاء رابط إعادة تعيين كلمة السر حالياً.' },
            502,
            request,
            env
          );
        }

        const linkData = (await linkRes.json()) as {
          hashed_token?: string;
          email_otp?: string;
          properties?: { hashed_token?: string; email_otp?: string };
        };
        const hashedToken = linkData.hashed_token ?? linkData.properties?.hashed_token ?? '';
        const emailOtp = linkData.email_otp ?? linkData.properties?.email_otp ?? '';
        if (!hashedToken) {
          return jsonResponse(
            { ok: false, error: 'تعذر تجهيز رمز إعادة التعيين.' },
            502,
            request,
            env
          );
        }

        // Build OUR scanner-safe reset page URL with token_hash (scanners opening it do NOT consume the token!)
        const scannerSafeUrl = `${redirectTo}?token_hash=${encodeURIComponent(hashedToken)}&type=recovery`;

        const mailResult = await sendEmailFn(
          { user: env.GMAIL_USER, appPassword: env.GMAIL_APP_PASSWORD, fromName: 'EELU EXAMS' },
          {
            to: targetUser.email,
            subject: 'إعادة تعيين كلمة السر — EELU EXAMS',
            text: `طلب أدمن المنصة إرسال رابط إعادة تعيين كلمة السر لحسابك في EELU EXAMS.\nافتح الرابط التالي لتعيين كلمة سر جديدة (صالح لمرة واحدة ولمدة قصيرة):\n${scannerSafeUrl}${
              emailOtp ? `\nأو استخدم رمز التحقق في صفحة إعادة التعيين: ${emailOtp}` : ''
            }\nإذا لم تطلب ذلك تجاهل هذه الرسالة.`,
            html: `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;line-height:1.8;">
              <h2>إعادة تعيين كلمة السر — EELU EXAMS</h2>
              <p>تم إرسال رابط إعادة تعيين كلمة السر لحسابك بناءً على طلب الدعم الفني.</p>
              <p>
                <a href="${scannerSafeUrl}" style="display:inline-block;padding:12px 20px;background:#0861C5;color:#fff;text-decoration:none;border-radius:10px;font-weight:bold;">
                  تعيين كلمة سر جديدة
                </a>
              </p>
              ${
                emailOtp
                  ? `<p>أو أدخل رمز التحقق يدوياً في صفحة إعادة التعيين: <strong dir="ltr">${emailOtp}</strong></p>`
                  : ''
              }
              <p style="color:#64748b;font-size:12px;">الرابط والرمز صالحان لمرة واحدة ولمدة قصيرة. لن يتغير حسابك إلا بعد إدخال كلمة السر الجديدة وتأكيدها بنفسك.</p>
            </div>`,
          }
        );

        if (!mailResult.ok) {
          return jsonResponse(
            { ok: false, error: 'تعذر إرسال بريد إعادة تعيين كلمة السر حالياً.' },
            502,
            request,
            env
          );
        }

        // Write immutable audit log — NEVER logs the link, token_hash, OTP, or email!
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

        // NEVER return the reset link or token in the response
        return jsonResponse(
          { ok: true, message: 'تم إرسال رابط إعادة تعيين كلمة السر إلى البريد المسجّل للمستخدم.' },
          200,
          request,
          env
        );
      }

      // NO general /api/send-email endpoint exists
      return jsonResponse({ ok: false, error: 'Not Found' }, 404, request, env);
    },
  };
}

export default createWorkerHandler();
