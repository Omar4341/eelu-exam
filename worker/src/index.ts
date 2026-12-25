import {
  handleAiExtractQuestions,
  handleAiSupportChat,
  handleAiTranslateQuestion,
} from './ai';
import { handleFileDownload, handleFileUpload } from './files';
import { sendGmailSmtp, type EmailMessage, type GmailSmtpConfig } from './gmailSmtp';
import {
  checkSocBan,
  deriveDeviceLabel,
  handleSocEventIngest,
  handleSocSyncAuthBan,
  ingestServerSocEvent,
  runScheduledSocCleanup,
} from './soc';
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
  verifyTurnstileTokenOnce,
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
          if (pathname.startsWith('/assets/')) {
            headers.set('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (/\.(png|jpe?g|webp|svg|ico|woff2?)$/i.test(pathname)) {
            headers.set('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
          } else {
            headers.set('Cache-Control', 'no-cache');
          }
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

      // 3b. Enforce active IP bans at the edge for all `/api/*` endpoints
      const edgeCfIp = getTrustedCloudflareIp(request);
      if (edgeCfIp) {
        const ipBan = await checkSocBan({ ip: edgeCfIp }, env, fetchFn);
        if (ipBan.banned) {
          return jsonResponse(
            {
              ok: false,
              code: 'BANNED',
              error: 'تم تقييد الوصول من هذا العنوان من قِبل إدارة الأمان.',
            },
            403,
            request,
            env
          );
        }
      }

      const rateLimiter = rateLimiterFactory(env, fetchFn);
      const pepper = env.RATE_LIMIT_PEPPER ?? '';

      // 4. Public "Forgot Password"
      // - Persistent cross-isolate hashed rate limits (IP & email) in Postgres (`consume_rate_limit`)
      // - Verifies Turnstile ONCE in the Worker (because Supabase GoTrue `verifyCaptcha` skips CAPTCHA
      //   when `Authorization: Bearer <service_role>` is sent, which is required for `Sb-Forwarded-For`!).
      // - Direct browser calls with `anon` key remain protected by Supabase Auth's own Turnstile check.
      // - If Turnstile fails, returns 400 immediately and NEVER calls `/auth/v1/recover` (zero email sent).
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

        // Verify Turnstile ONCE here before touching Supabase `/auth/v1/recover`
        const captchaCheck = await verifyTurnstileTokenOnce(
          body.turnstileToken,
          cfIp,
          env,
          fetchFn
        );
        if (!captchaCheck.ok) {
          return jsonResponse(
            { ok: false, code: captchaCheck.code, error: captchaCheck.error },
            captchaCheck.status,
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
              // service_role is required so Supabase Auth trusts Sb-Forwarded-For (per-user IP rate limits).
              // GoTrue bypasses its own verifyCaptcha for service_role, so Turnstile was verified ONCE above.
              apikey: env.SUPABASE_SERVICE_ROLE_KEY,
              Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
            };
            if (cfIp) {
              recoverHeaders['Sb-Forwarded-For'] = cfIp;
            }

            const recoverRes = await fetchFn(`${supabaseBase}/auth/v1/recover`, {
              method: 'POST',
              headers: recoverHeaders,
              body: JSON.stringify({
                email: normalizedEmail,
                redirect_to: redirectTo,
              }),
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
            { user: env.GMAIL_USER, appPassword: env.GMAIL_APP_PASSWORD, fromName: 'إتقان — ETQAN' },
            {
              to: verified.actor.email,
              subject: 'تنبيه أمني: تم تغيير كلمة سر حسابك في إتقان (ETQAN)',
              text: `تم تغيير كلمة السر لحسابك في إتقان (ETQAN) وتم تسجيل خروج جميع الأجهزة الأخرى تلقائياً.\nإذا لم تكن أنت من قام بذلك، يرجى إعادة تعيين كلمة السر فوراً عبر: ${safeAppLink}`,
              html: `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;line-height:1.8;">
                <h3>تنبيه أمني — إتقان (ETQAN)</h3>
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
          void ingestServerSocEvent(
            {
              action: 'permission_denied',
              result: 'blocked',
              severity: 'high',
              summary: 'محاولة غير مصرح بها لإرسال رابط إعادة تعيين كلمة السر من حساب غير أدمن',
              userId: verified.actor.userId,
              actorEmail: verified.actor.email,
              ipAddress: getTrustedCloudflareIp(request),
              deviceInfo: deriveDeviceLabel(request),
              metadata: { endpoint: '/api/admin/users/:id/send-password-reset' },
            },
            env,
            fetchFn
          );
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
          { user: env.GMAIL_USER, appPassword: env.GMAIL_APP_PASSWORD, fromName: 'إتقان — ETQAN' },
          {
            to: targetUser.email,
            subject: 'إعادة تعيين كلمة السر — إتقان (ETQAN)',
            text: `طلب أدمن المنصة إرسال رابط إعادة تعيين كلمة السر لحسابك في إتقان (ETQAN).\nافتح الرابط التالي لتعيين كلمة سر جديدة (صالح لمرة واحدة ولمدة قصيرة):\n${scannerSafeUrl}${
              emailOtp ? `\nأو استخدم رمز التحقق في صفحة إعادة التعيين: ${emailOtp}` : ''
            }\nإذا لم تطلب ذلك تجاهل هذه الرسالة.`,
            html: `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;line-height:1.8;">
              <h2>إعادة تعيين كلمة السر — إتقان (ETQAN)</h2>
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

      // 7. Public Guest Single-Question Check (Rate-Limited + allow_guest=true ONLY, never exposes question_keys table)
      const guestCheckMatch = /^\/api\/public\/exams\/([^/]+)\/check-answer$/.exec(pathname);
      if (guestCheckMatch && request.method === 'POST') {
        const examId = decodeURIComponent(guestCheckMatch[1]);
        if (!UUID_RE.test(examId)) {
          return jsonResponse({ ok: false, error: 'معرّف الاختبار غير صالح.' }, 400, request, env);
        }

        const cfIp = getTrustedCloudflareIp(request) ?? 'unknown';
        const ipHash = await hashRateLimitKey('guest:check:ip', cfIp, pepper);
        const rl = await rateLimiter.consume(ipHash, 40, 60);
        if (rl.storageError) {
          return jsonResponse({ ok: false, code: 'SERVICE_UNAVAILABLE', error: 'الخدمة غير متاحة مؤقتاً.' }, 503, request, env);
        }
        if (!rl.allowed) {
          return jsonResponse(
            { ok: false, code: 'RATE_LIMITED', error: 'محاولات كثيرة جداً في وضع الزائر. يرجى الانتظار قليلاً.' },
            429,
            request,
            env,
            { 'Retry-After': String(rl.retryAfterSec) }
          );
        }

        let body: { questionId?: string; payload?: Record<string, unknown> };
        try {
          body = (await request.json()) as { questionId?: string; payload?: Record<string, unknown> };
        } catch {
          return jsonResponse({ ok: false, error: 'بيانات الطلب غير صالحة.' }, 400, request, env);
        }

        const questionId = String(body.questionId ?? '').trim();
        if (!UUID_RE.test(questionId) || !body.payload || typeof body.payload !== 'object') {
          return jsonResponse({ ok: false, error: 'بيانات السؤال أو الإجابة غير صالحة.' }, 400, request, env);
        }

        const supabaseBase = normalizeExactOrigin(env.SUPABASE_URL);
        if (!supabaseBase || !env.SUPABASE_SERVICE_ROLE_KEY) {
          return jsonResponse({ ok: false, error: 'إعدادات الخادم غير مكتملة.' }, 500, request, env);
        }

        const authHeaders = {
          Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
          apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        };

        // Verify exam is published AND allow_guest=true AND its folder is active + allow_guest=true
        const examRes = await fetchFn(
          `${supabaseBase}/rest/v1/exams?id=eq.${encodeURIComponent(examId)}&select=id,is_published,allow_guest,allow_instant_check,folder_id&limit=1`,
          { method: 'GET', headers: authHeaders }
        );
        if (!examRes.ok) {
          return jsonResponse({ ok: false, error: 'تعذر التحقق من الاختبار.' }, 502, request, env);
        }
        const examRows = (await examRes.json()) as Array<{
          id: string;
          is_published: boolean;
          allow_guest: boolean;
          allow_instant_check?: boolean;
          folder_id: string;
        }>;
        const exam = examRows[0];
        if (!exam || !exam.is_published || !exam.allow_guest) {
          return jsonResponse(
            { ok: false, code: 'FORBIDDEN', error: 'هذا الاختبار غير متاح في وضع الزائر.' },
            403,
            request,
            env
          );
        }

        const folderRes = await fetchFn(
          `${supabaseBase}/rest/v1/folders?id=eq.${encodeURIComponent(exam.folder_id)}&select=id,is_archived,allow_guest&limit=1`,
          { method: 'GET', headers: authHeaders }
        );
        const folderRows = folderRes.ok
          ? ((await folderRes.json()) as Array<{ is_archived: boolean; allow_guest: boolean }>)
          : [];
        if (!folderRows[0] || folderRows[0].is_archived || !folderRows[0].allow_guest) {
          return jsonResponse(
            { ok: false, code: 'FORBIDDEN', error: 'مجلد هذا الاختبار غير متاح في وضع الزائر.' },
            403,
            request,
            env
          );
        }

        // Verify question belongs to this exact exam and is objective (not archived, not essay)
        const qRes = await fetchFn(
          `${supabaseBase}/rest/v1/questions?id=eq.${encodeURIComponent(questionId)}&exam_id=eq.${encodeURIComponent(examId)}&archived_at=is.null&select=id,question_type&limit=1`,
          { method: 'GET', headers: authHeaders }
        );
        const qRows = qRes.ok
          ? ((await qRes.json()) as Array<{ id: string; question_type: string }>)
          : [];
        const q = qRows[0];
        if (!q || q.question_type === 'essay') {
          return jsonResponse({ ok: false, error: 'السؤال غير متاح للتحقق التلقائي.' }, 404, request, env);
        }

        const keyRes = await fetchFn(
          `${supabaseBase}/rest/v1/question_keys?question_id=eq.${encodeURIComponent(questionId)}&select=correct_answer,accepted_answers,explanation&limit=1`,
          { method: 'GET', headers: authHeaders }
        );
        const keyRows = keyRes.ok
          ? ((await keyRes.json()) as Array<{
              correct_answer: unknown;
              accepted_answers?: string[] | null;
              explanation?: string | null;
            }>)
          : [];
        const key = keyRows[0];
        if (!key) {
          return jsonResponse({ ok: false, error: 'مفتاح التصحيح غير متاح.' }, 404, request, env);
        }

        const payload = body.payload;
        let isCorrect = false;
        if (q.question_type === 'single_choice') {
          isCorrect =
            typeof payload.optionId === 'string' &&
            payload.optionId.length > 0 &&
            payload.optionId === key.correct_answer;
        } else if (q.question_type === 'true_false') {
          isCorrect = typeof payload.value === 'boolean' && payload.value === key.correct_answer;
        } else if (q.question_type === 'fill_blank') {
          const normInput = String(payload.text ?? '').trim().toLowerCase();
          const accepted = [
            ...(typeof key.correct_answer === 'string' ? [key.correct_answer] : []),
            ...(Array.isArray(key.accepted_answers) ? key.accepted_answers : []),
          ].map((s) => String(s).trim().toLowerCase());
          isCorrect = normInput.length > 0 && accepted.includes(normInput);
        } else if (q.question_type === 'multiple_choice') {
          const got = Array.isArray(payload.optionIds)
            ? [...new Set(payload.optionIds.map(String))].sort()
            : [];
          const exp = Array.isArray(key.correct_answer)
            ? [...new Set(key.correct_answer.map(String))].sort()
            : [];
          isCorrect = got.length === exp.length && got.every((v, i) => v === exp[i]);
        } else if (q.question_type === 'matching') {
          const gotPairs = (payload.pairs ?? {}) as Record<string, string>;
          const expPairs = (key.correct_answer ?? {}) as Record<string, string>;
          const keys = Object.keys(expPairs);
          isCorrect =
            keys.length > 0 &&
            keys.length === Object.keys(gotPairs).length &&
            keys.every((k) => gotPairs[k] === expPairs[k]);
        }

        return jsonResponse(
          {
            ok: true,
            feedback: {
              isCorrect,
              correctAnswer: key.correct_answer,
              explanation: key.explanation ?? undefined,
            },
          },
          200,
          request,
          env
        );
      }

      // 8. Step 3: Private R2 File Upload & Ownership-Checked Download
      if (pathname === '/api/files/upload' && request.method === 'POST') {
        return handleFileUpload(request, env, rateLimiter, fetchFn);
      }

      const fileDownloadMatch = /^\/api\/files\/([^/]+)$/.exec(pathname);
      if (fileDownloadMatch && request.method === 'GET') {
        return handleFileDownload(fileDownloadMatch[1], request, env, rateLimiter, fetchFn);
      }

      // 9. Step 4: Admin Ticket-Reply Link-Only Email Notification
      // - Strictly requires verified admin (`role='admin'` from DB + MFA `aal2`)
      // - Persistent cross-isolate hashed rate limits (per admin & per ticket)
      // - Sends a clean Arabic LINK-ONLY email via internal Gmail SMTPS (NEVER includes message body or attachments)
      const ticketNotifyMatch = /^\/api\/tickets\/([^/]+)\/notify-reply$/.exec(pathname);
      if (ticketNotifyMatch && request.method === 'POST') {
        const ticketId = decodeURIComponent(ticketNotifyMatch[1]);
        if (!UUID_RE.test(ticketId)) {
          return jsonResponse({ ok: false, error: 'معرّف التذكرة غير صالح.' }, 400, request, env);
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
          void ingestServerSocEvent(
            {
              action: 'permission_denied',
              result: 'blocked',
              severity: 'high',
              summary: 'محاولة غير مصرح بها لإرسال إشعار بريد لتذكرة من حساب غير أدمن',
              userId: verified.actor.userId,
              actorEmail: verified.actor.email,
              ipAddress: getTrustedCloudflareIp(request),
              deviceInfo: deriveDeviceLabel(request),
              metadata: { endpoint: '/api/tickets/:id/notify-reply', ticket_id: ticketId },
            },
            env,
            fetchFn
          );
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
              error: 'يجب تفعيل وتأكيد التحقق بخطوتين (MFA) لحساب الأدمن قبل إرسال إشعارات البريد.',
            },
            403,
            request,
            env
          );
        }

        const adminRlHash = await hashRateLimitKey('tickets:notify:admin', verified.actor.userId, pepper);
        const adminRl = await rateLimiter.consume(adminRlHash, 30, 900);
        if (adminRl.storageError) {
          return jsonResponse({ ok: false, code: 'SERVICE_UNAVAILABLE', error: 'الخدمة غير متاحة مؤقتاً.' }, 503, request, env);
        }
        if (!adminRl.allowed) {
          return jsonResponse(
            { ok: false, code: 'RATE_LIMITED', error: 'تم تجاوز حد إرسال إشعارات التذاكر مؤقتاً.' },
            429,
            request,
            env,
            { 'Retry-After': String(adminRl.retryAfterSec) }
          );
        }

        const ticketRlHash = await hashRateLimitKey('tickets:notify:ticket', ticketId, pepper);
        const ticketRl = await rateLimiter.consume(ticketRlHash, 3, 600);
        if (ticketRl.storageError) {
          return jsonResponse({ ok: false, code: 'SERVICE_UNAVAILABLE', error: 'الخدمة غير متاحة مؤقتاً.' }, 503, request, env);
        }
        if (!ticketRl.allowed) {
          return jsonResponse(
            { ok: false, code: 'RATE_LIMITED', error: 'تم إرسال إشعار بريد لهذه التذكرة مؤخراً.' },
            429,
            request,
            env,
            { 'Retry-After': String(ticketRl.retryAfterSec) }
          );
        }

        const supabaseBase = normalizeExactOrigin(env.SUPABASE_URL);
        if (!supabaseBase || !env.SUPABASE_SERVICE_ROLE_KEY) {
          return jsonResponse({ ok: false, error: 'إعدادات الخادم غير مكتملة.' }, 500, request, env);
        }

        const serviceHeaders = {
          Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
          apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        };

        const ticketRes = await fetchFn(
          `${supabaseBase}/rest/v1/tickets?id=eq.${encodeURIComponent(ticketId)}&select=id,ticket_number,user_id&limit=1`,
          { method: 'GET', headers: serviceHeaders }
        );
        if (!ticketRes.ok) {
          return jsonResponse({ ok: false, error: 'تعذر التحقق من بيانات التذكرة.' }, 502, request, env);
        }
        const ticketRows = (await ticketRes.json()) as Array<{
          id: string;
          ticket_number?: string;
          user_id: string;
        }>;
        const ticket = ticketRows[0];
        if (!ticket) {
          return jsonResponse({ ok: false, error: 'التذكرة غير موجودة.' }, 404, request, env);
        }

        // Verify an admin message actually exists on this ticket before sending email
        const msgRes = await fetchFn(
          `${supabaseBase}/rest/v1/ticket_messages?ticket_id=eq.${encodeURIComponent(ticketId)}&sender_role=eq.admin&select=id&limit=1`,
          { method: 'GET', headers: serviceHeaders }
        );
        const msgRows = msgRes.ok ? ((await msgRes.json()) as Array<{ id: string }>) : [];
        if (msgRows.length === 0) {
          return jsonResponse(
            { ok: false, code: 'NO_ADMIN_REPLY', error: 'لا يوجد رد من الأدمن على هذه التذكرة بعد.' },
            400,
            request,
            env
          );
        }

        if (ticket.user_id === verified.actor.userId) {
          return jsonResponse({ ok: true, emailSent: false }, 200, request, env);
        }

        if (!env.GMAIL_USER || !env.GMAIL_APP_PASSWORD) {
          return jsonResponse({ ok: true, emailSent: false }, 200, request, env);
        }

        const targetRes = await fetchFn(
          `${supabaseBase}/auth/v1/admin/users/${encodeURIComponent(ticket.user_id)}`,
          { method: 'GET', headers: serviceHeaders }
        );
        if (!targetRes.ok) {
          return jsonResponse({ ok: true, emailSent: false }, 200, request, env);
        }
        const targetUser = (await targetRes.json()) as { email?: string };
        if (!targetUser.email) {
          return jsonResponse({ ok: true, emailSent: false }, 200, request, env);
        }

        const safeTicketNumber = (ticket.ticket_number || 'TKT').replace(/[\r\n<>"]/g, '').slice(0, 32);
        const ticketsUrl = buildSafeRedirectUrl(env, '/tickets');

        const mailResult = await sendEmailFn(
          { user: env.GMAIL_USER, appPassword: env.GMAIL_APP_PASSWORD, fromName: 'إتقان — ETQAN' },
          {
            to: targetUser.email,
            subject: `رد جديد على تذكرتك #${safeTicketNumber} — إتقان (ETQAN)`,
            text: `مرحباً،\nتم إضافة رد جديد من الدعم الفني على تذكرتك رقم #${safeTicketNumber} في منصة إتقان (ETQAN).\nلعرض الرد ومتابعة المحادثة بأمان، يرجى الدخول إلى صفحة التذاكر:\n${ticketsUrl}`,
            html: `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;line-height:1.8;">
              <h2>رد جديد على تذكرتك #${safeTicketNumber}</h2>
              <p>أضاف فريق الدعم الفني في <strong>إتقان (ETQAN)</strong> رداً جديداً على تذكرتك.</p>
              <p>
                <a href="${ticketsUrl}" style="display:inline-block;padding:12px 20px;background:#0861C5;color:#fff;text-decoration:none;border-radius:10px;font-weight:bold;">
                  عرض الرد داخل المنصة
                </a>
              </p>
              <p style="color:#64748b;font-size:12px;">حفاظاً على خصوصيتك، لا يتم إرسال محتوى الرسائل أو المرفقات عبر البريد الإلكتروني.</p>
            </div>`,
          }
        );

        return jsonResponse({ ok: true, emailSent: mailResult.ok }, 200, request, env);
      }

      // 10. Step 6: Server-Side SOC Telemetry Ingestion & Auth-Ban Sync
      if (pathname === '/api/soc/events' && request.method === 'POST') {
        return handleSocEventIngest(request, env, rateLimiter, fetchFn);
      }

      const socAuthBanMatch = /^\/api\/soc\/users\/([^/]+)\/auth-ban$/.exec(pathname);
      if (socAuthBanMatch && request.method === 'POST') {
        return handleSocSyncAuthBan(
          decodeURIComponent(socAuthBanMatch[1]),
          request,
          env,
          rateLimiter,
          fetchFn
        );
      }

      // 11. Step 6.5: Server-Side Google AI Studio (Gemini) Endpoints
      // - API key strictly in Worker secret (`GEMINI_API_KEY`)
      // - System prompts hardcoded on server, NEVER exposes model names or token counts
      if (pathname === '/api/ai/support-chat' && request.method === 'POST') {
        return handleAiSupportChat(request, env, rateLimiter, fetchFn);
      }
      if (pathname === '/api/ai/translate-question' && request.method === 'POST') {
        return handleAiTranslateQuestion(request, env, rateLimiter, fetchFn);
      }
      if (pathname === '/api/ai/extract-questions' && request.method === 'POST') {
        return handleAiExtractQuestions(request, env, rateLimiter, fetchFn);
      }

      // NO general /api/send-email endpoint exists
      return jsonResponse({ ok: false, error: 'Not Found' }, 404, request, env);
    },

    async scheduled(
      _controller: { scheduledTime?: number; cron?: string },
      env: WorkerEnv,
      ctx?: { waitUntil(promise: Promise<unknown>): void }
    ): Promise<void> {
      const cleanupPromise = runScheduledSocCleanup(env, fetchFn);
      if (ctx?.waitUntil) {
        ctx.waitUntil(cleanupPromise);
      } else {
        await cleanupPromise;
      }
    },
  };
}

export default createWorkerHandler();
