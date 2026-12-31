import { extractGoogleDriveFileId } from '../../src/lib/safeUrl';
import {
  handleAiExplainQuestion,
  handleAiExtractQuestions,
  handleAiExtractStudyGuide,
  handleAiGradeEssayInstant,
  handleAiGradeEssays,
  handleAiRefineDefinition,
  handleAiSupportChat,
  handleAiTranslateQuestion,
} from './ai';
import { handleGuestExam } from './guestExam';
import { readJsonObject, RequestError } from './request';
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

const NEUTRAL_FORGOT_PASSWORD_MESSAGE =
  'إذا كان هذا البريد الإلكتروني مسجلاً لدينا، فستصلك رسالة تحتوي على رابط ورمز إعادة تعيين كلمة السر خلال دقائق.';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GDRIVE_ID_STRICT_RE = /^[A-Za-z0-9_-]{10,80}$/;

function formatDriveBytesLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  return `${Math.max(1, Math.round(bytes / (1024 * 1024)))} MB`;
}

function cleanSuggestedDriveTitle(rawFilename: string): string {
  const withoutExt = rawFilename
    .trim()
    .replace(/\.(mp4|mkv|webm|mov|avi|m4v|pdf|pptx?|docx?|xlsx?|png|jpe?g|webp)$/i, '');
  return withoutExt.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180);
}

function parseContentDispositionFilename(header: string | null): string | null {
  if (!header) return null;
  const star = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(header);
  if (star?.[1]) {
    try {
      return decodeURIComponent(star[1].trim().replace(/^"|"$/g, ''));
    } catch {
      return star[1].trim().replace(/^"|"$/g, '');
    }
  }
  const plain = /filename\s*=\s*"([^"]+)"|filename\s*=\s*([^;]+)/i.exec(header);
  const raw = (plain?.[1] ?? plain?.[2] ?? '').trim();
  return raw || null;
}

function normalizeHtmlSizeToken(raw: string): string | null {
  const m = /^\s*([0-9]+(?:[.,][0-9]+)?)\s*([KMGTP])?B?\s*$/i.exec(raw);
  if (!m) return null;
  const num = Number(m[1].replace(',', ''));
  if (!Number.isFinite(num) || num <= 0) return null;
  const unit = (m[2] ?? '').toUpperCase();
  if (unit === 'G') return `${num.toFixed(num < 10 ? 2 : 1)} GB`;
  if (unit === 'M') return `${Math.max(1, Math.round(num))} MB`;
  if (unit === 'K') return `${Math.max(1, Math.round(num))} KB`;
  return formatDriveBytesLabel(num);
}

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

  const routes = {
    async fetch(request: Request, env: WorkerEnv): Promise<Response> {
      const url = new URL(request.url);
      const pathname = url.pathname;
      const isLocalHost = url.hostname === 'localhost' || url.hostname === '127.0.0.1';

      // 0. Enforce HTTPS with permanent 301 redirect for all non-local plaintext requests (I2)
      if (url.protocol === 'http:' && !isLocalHost) {
        url.protocol = 'https:';
        return new Response(null, {
          status: 301,
          headers: {
            Location: url.toString(),
            'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
            'Cache-Control': 'no-store',
          },
        });
      }

      // 1. Non-API requests serve the built React SPA via Cloudflare Workers Static Assets
      if (!pathname.startsWith('/api/')) {
        if (env.ASSETS) {
          const assetRes = await env.ASSETS.fetch(request);
          const contentType = (assetRes.headers.get('Content-Type') ?? '').toLowerCase();
          const isStaticAssetPath =
            pathname.startsWith('/assets/') ||
            /\.(js|mjs|css|map|png|jpe?g|webp|svg|ico|woff2?|ttf|eot)$/i.test(pathname);

          // CRITICAL: Never serve SPA HTML fallback (text/html) for missing JS/CSS/font assets,
          // and NEVER cache a missing asset as `immutable` (which poisons browser/edge caches for 1 year).
          if (isStaticAssetPath && (assetRes.status === 404 || contentType.includes('text/html'))) {
            return new Response('Asset Not Found', {
              status: 404,
              headers: {
                'Content-Type': 'text/plain; charset=utf-8',
                'Cache-Control': 'no-store',
                'X-Content-Type-Options': 'nosniff',
                'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
                'Cross-Origin-Opener-Policy': 'same-origin',
                'Cross-Origin-Resource-Policy': 'same-origin',
              },
            });
          }

          const headers = new Headers(assetRes.headers);
          headers.set('Content-Security-Policy', buildCspHeader(env));
          headers.set('X-Content-Type-Options', 'nosniff');
          headers.set('X-Frame-Options', 'DENY');
          headers.set('Referrer-Policy', pathname === '/reset-password' ? 'no-referrer' : 'strict-origin-when-cross-origin');
          headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
          headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
          headers.set('Cross-Origin-Opener-Policy', 'same-origin');
          headers.set('Cross-Origin-Resource-Policy', 'same-origin');
          if (pathname === '/reset-password') {
            headers.set('Cache-Control', 'no-store');
          } else if (pathname.startsWith('/assets/') || /\.(png|jpe?g|webp|svg|ico|woff2?)$/i.test(pathname)) {
            headers.set('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (pathname === '/theme-init.js') {
            headers.set('Cache-Control', 'public, max-age=2592000');
          } else if (pathname === '/robots.txt' || pathname === '/llms.txt') {
            headers.set('Cache-Control', 'public, max-age=86400');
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
        return jsonResponse({ ok: false, error: 'Origin not allowed' }, 403, request, env);
      }

      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: buildApiHeaders(request, env) });
      }

      // 3. Health check (no secrets, no internal details)
      if (pathname === '/api/health' && request.method === 'GET') {
        return jsonResponse({ ok: true }, 200, request, env);
      }

      // 3a. Public Guest Catalog Teaser (strictly aggregate counts + locked root subject names ONLY;
      // NEVER exposes URLs, questions, answer keys, draft exams, or student records)
      if (pathname === '/api/public/catalog-teaser' && request.method === 'GET') {
        const teaserIp = getTrustedCloudflareIp(request) ?? 'unknown';
        const rlStore = rateLimiterFactory(env, fetchFn);
        const rlHash = await hashRateLimitKey('public:catalog-teaser', teaserIp, env.RATE_LIMIT_PEPPER ?? '');
        const rl = await rlStore.consume(rlHash, 60, 60);
        if (!rl.storageError && !rl.allowed) {
          return jsonResponse(
            { ok: false, code: 'RATE_LIMITED', error: 'تم تجاوز حد الطلبات. حاول لاحقاً.' },
            429,
            request,
            env,
            { 'Retry-After': String(rl.retryAfterSec) }
          );
        }

        const supabaseBase = normalizeExactOrigin(env.SUPABASE_URL);
        if (!supabaseBase || !env.SUPABASE_SERVICE_ROLE_KEY) {
          return jsonResponse({ ok: true, years: {}, lockedByFolder: {} }, 200, request, env);
        }
        const serviceHeaders = {
          apikey: env.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        };

        try {
          const [foldersRes, examsRes, resourcesRes] = await Promise.all([
            fetchFn(
              `${supabaseBase}/rest/v1/folders?is_archived=eq.false&select=id,parent_id,academic_year_id,title,code,icon,allow_guest,sort_order&order=sort_order.asc`,
              { method: 'GET', headers: serviceHeaders, redirect: 'manual' }
            ),
            fetchFn(
              `${supabaseBase}/rest/v1/exams?is_published=eq.true&select=id,folder_id,allow_guest`,
              { method: 'GET', headers: serviceHeaders, redirect: 'manual' }
            ),
            fetchFn(
              `${supabaseBase}/rest/v1/folder_resources?is_archived=eq.false&select=id,folder_id,allow_guest`,
              { method: 'GET', headers: serviceHeaders, redirect: 'manual' }
            ),
          ]);

          const folders = foldersRes.ok
            ? ((await foldersRes.json()) as Array<{
                id: string;
                parent_id: string | null;
                academic_year_id: number;
                title: string;
                code?: string | null;
                icon?: string | null;
                allow_guest?: boolean;
              }>)
            : [];
          const exams = examsRes.ok
            ? ((await examsRes.json()) as Array<{
                id: string;
                folder_id: string;
                allow_guest?: boolean;
              }>)
            : [];
          const resources = resourcesRes.ok
            ? ((await resourcesRes.json()) as Array<{
                id: string;
                folder_id: string;
                allow_guest?: boolean;
              }>)
            : [];

          const folderById = new Map(folders.map((f) => [f.id, f]));
          const rootIdOf = (folderId: string): string => {
            let curr = folderById.get(folderId);
            const seen = new Set<string>();
            while (curr?.parent_id && folderById.has(curr.parent_id) && !seen.has(curr.id)) {
              seen.add(curr.id);
              curr = folderById.get(curr.parent_id);
            }
            return curr?.id ?? folderId;
          };

          const rootExams = new Map<string, number>();
          const rootResources = new Map<string, number>();
          const rootSubfolders = new Map<string, number>();

          for (const f of folders) {
            if (f.parent_id) {
              const rId = rootIdOf(f.id);
              rootSubfolders.set(rId, (rootSubfolders.get(rId) ?? 0) + 1);
            }
          }
          for (const e of exams) {
            if (!folderById.has(e.folder_id)) continue;
            const rId = rootIdOf(e.folder_id);
            rootExams.set(rId, (rootExams.get(rId) ?? 0) + 1);
          }
          for (const r of resources) {
            if (!folderById.has(r.folder_id)) continue;
            const rId = rootIdOf(r.folder_id);
            rootResources.set(rId, (rootResources.get(rId) ?? 0) + 1);
          }

          const years: Record<
            number,
            {
              totalSubjects: number;
              guestSubjects: number;
              totalExams: number;
              totalResources: number;
              lockedSubjects: Array<{
                id: string;
                title: string;
                code?: string;
                icon: string;
                examsCount: number;
                resourcesCount: number;
                subfoldersCount: number;
              }>;
            }
          > = {};

          for (const f of folders) {
            if (f.parent_id) continue;
            const yr = Number(f.academic_year_id);
            if (!Number.isInteger(yr) || yr < 1 || yr > 6) continue;
            if (!years[yr]) {
              years[yr] = {
                totalSubjects: 0,
                guestSubjects: 0,
                totalExams: 0,
                totalResources: 0,
                lockedSubjects: [],
              };
            }
            const exCount = rootExams.get(f.id) ?? 0;
            const resCount = rootResources.get(f.id) ?? 0;
            const subCount = rootSubfolders.get(f.id) ?? 0;
            years[yr].totalSubjects += 1;
            if (f.allow_guest) years[yr].guestSubjects += 1;
            years[yr].totalExams += exCount;
            years[yr].totalResources += resCount;
            if (!f.allow_guest) {
              years[yr].lockedSubjects.push({
                id: f.id,
                title: String(f.title ?? '').slice(0, 120),
                ...(f.code ? { code: String(f.code).slice(0, 32) } : {}),
                icon: typeof f.icon === 'string' && f.icon ? f.icon.slice(0, 24) : 'book',
                examsCount: exCount,
                resourcesCount: resCount,
                subfoldersCount: subCount,
              });
            }
          }

          // For guest-open folders, count direct hidden children so guests know extra members-only content exists
          const lockedByFolder: Record<
            string,
            { subfolders: number; exams: number; resources: number }
          > = {};
          const ensureLockedEntry = (fid: string) => {
            if (!lockedByFolder[fid]) {
              lockedByFolder[fid] = { subfolders: 0, exams: 0, resources: 0 };
            }
            return lockedByFolder[fid];
          };
          for (const f of folders) {
            if (f.parent_id && !f.allow_guest && folderById.get(f.parent_id)?.allow_guest) {
              ensureLockedEntry(f.parent_id).subfolders += 1;
            }
          }
          for (const e of exams) {
            if (!e.allow_guest && folderById.get(e.folder_id)?.allow_guest) {
              ensureLockedEntry(e.folder_id).exams += 1;
            }
          }
          for (const r of resources) {
            if (!r.allow_guest && folderById.get(r.folder_id)?.allow_guest) {
              ensureLockedEntry(r.folder_id).resources += 1;
            }
          }

          return jsonResponse(
            { ok: true, years, lockedByFolder },
            200,
            request,
            env,
            { 'Cache-Control': 'public, max-age=60' }
          );
        } catch {
          return jsonResponse({ ok: true, years: {}, lockedByFolder: {} }, 200, request, env);
        }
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

        const body = await readJsonObject(request, 8192);
        const normalizedEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        if (normalizedEmail.length > 254 || !SIMPLE_EMAIL_RE.test(normalizedEmail)) {
          return jsonResponse({ ok: false, error: 'يرجى إدخال بريد إلكتروني صحيح.' }, 400, request, env);
        }

        // Verify Turnstile ONCE BEFORE consuming the reset quota (L5):
        // Failed captcha checks use a separate generous anti-flood bucket so they never burn reset slots.
        const captchaCheck = await verifyTurnstileTokenOnce(
          typeof body.turnstileToken === 'string' && body.turnstileToken.length <= 2048 ? body.turnstileToken : undefined,
          cfIp,
          env,
          fetchFn
        );
        if (!captchaCheck.ok) {
          const failHash = await hashRateLimitKey('forgot:captcha-fail:ip', ipForLimit, pepper);
          const failLimit = await rateLimiter.consume(failHash, 30, 3600);
          if (!failLimit.storageError && !failLimit.allowed) {
            return jsonResponse(
              {
                ok: false,
                code: 'RATE_LIMITED',
                error: 'تم تجاوز عدد محاولات التحقق الأمني المسموح بها. يرجى الانتظار والمحاولة لاحقاً.',
              },
              429,
              request,
              env,
              {
                'Retry-After': String(failLimit.retryAfterSec),
                'X-RateLimit-Remaining': '0',
              }
            );
          }
          const extraHeaders: Record<string, string> = {};
          if (!failLimit.storageError) {
            extraHeaders['X-RateLimit-Remaining'] = String(failLimit.remaining);
            if (failLimit.remaining <= 5) {
              extraHeaders['Retry-After'] = String(Math.max(1, failLimit.retryAfterSec || 60));
            }
          }
          return jsonResponse(
            { ok: false, code: captchaCheck.code, error: captchaCheck.error },
            captchaCheck.status,
            request,
            env,
            extraHeaders
          );
        }

        // Post-Turnstile reset budget: 10/hour per trusted Cloudflare IP (never X-Forwarded-For)
        const ipHash = await hashRateLimitKey('forgot:ip', ipForLimit, pepper);
        const ipLimit = await rateLimiter.consume(ipHash, 10, 3600);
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
            {
              'Retry-After': String(ipLimit.retryAfterSec),
              'X-RateLimit-Remaining': '0',
            }
          );
        }

        // Per-email budget: 3/hour; still returns neutral 200 so account existence cannot be enumerated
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
        const neutral = () =>
          jsonResponse(
            { ok: true, message: NEUTRAL_FORGOT_PASSWORD_MESSAGE },
            200,
            request,
            env,
            { 'X-RateLimit-Remaining': String(ipLimit.remaining) }
          );
        if (!emailLimit.allowed) return neutral();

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
            // Never surface GoTrue 429/4xx to clients (prevents L2 enumeration oracle)
            if (recoverRes.status === 429) {
              console.warn('[auth/forgot-password] Upstream GoTrue email rate limit reached (429)');
            }
          } catch {
            // Swallow lookup/account existence errors to preserve neutral response
          }
        }

        return neutral();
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
        const verified = await verifySupabaseActor(request, env, fetchFn);
        if (!verified.ok) {
          return jsonResponse(
            { ok: false, code: verified.code, error: verified.error },
            verified.status,
            request,
            env
          );
        }

        const targetUserId = decodeURIComponent(adminResetMatch[1]);
        if (!UUID_RE.test(targetUserId)) {
          return jsonResponse({ ok: false, error: 'معرّف المستخدم غير صالح.' }, 400, request, env);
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

      const guestRoute = /^\/api\/public\/exams\/([^/]+)\/(check-answer|grade)$/.exec(pathname);
      if (guestRoute && request.method === 'POST') {
        return handleGuestExam(request, env, guestRoute[1], guestRoute[2] === 'grade', rateLimiter, fetchFn);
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
        const verified = await verifySupabaseActor(request, env, fetchFn);
        if (!verified.ok) {
          return jsonResponse(
            { ok: false, code: verified.code, error: verified.error },
            verified.status,
            request,
            env
          );
        }

        const ticketId = decodeURIComponent(ticketNotifyMatch[1]);
        if (!UUID_RE.test(ticketId)) {
          return jsonResponse({ ok: false, error: 'معرّف التذكرة غير صالح.' }, 400, request, env);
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
      if (pathname === '/api/ai/explain-question' && request.method === 'POST') {
        return handleAiExplainQuestion(request, env, rateLimiter, fetchFn);
      }
      if (pathname === '/api/ai/extract-questions' && request.method === 'POST') {
        return handleAiExtractQuestions(request, env, rateLimiter, fetchFn);
      }
      if (pathname === '/api/ai/extract-study-guide' && request.method === 'POST') {
        return handleAiExtractStudyGuide(request, env, rateLimiter, fetchFn);
      }
      if (pathname === '/api/ai/refine-definition' && request.method === 'POST') {
        return handleAiRefineDefinition(request, env, rateLimiter, fetchFn);
      }

      const aiGradeMatch = /^\/api\/attempts\/([^/]+)\/grade-ai-essays$/.exec(pathname);
      if (aiGradeMatch && request.method === 'POST') {
        return handleAiGradeEssays(
          decodeURIComponent(aiGradeMatch[1]),
          request,
          env,
          rateLimiter,
          fetchFn
        );
      }

      const aiInstantEssayMatch = /^\/api\/attempts\/([^/]+)\/grade-essay-instant$/.exec(pathname);
      if (aiInstantEssayMatch && request.method === 'POST') {
        return handleAiGradeEssayInstant(
          decodeURIComponent(aiInstantEssayMatch[1]),
          request,
          env,
          rateLimiter,
          fetchFn
        );
      }

      // 12. Admin-only Google Drive public file metadata helper (auto file size + clean filename)
      if (pathname === '/api/admin/drive-meta' && request.method === 'POST') {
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
            { ok: false, code: 'MFA_REQUIRED', error: 'يتطلب التحقق بخطوتين (MFA) لحساب الأدمن.' },
            403,
            request,
            env
          );
        }

        const rlHash = await hashRateLimitKey('admin:drive-meta', verified.actor.userId, pepper);
        const rl = await rateLimiter.consume(rlHash, 30, 60);
        if (!rl.storageError && !rl.allowed) {
          return jsonResponse(
            { ok: false, code: 'RATE_LIMITED', error: 'تم تجاوز حد الاستعلام في الدقيقة.' },
            429,
            request,
            env,
            { 'Retry-After': String(rl.retryAfterSec) }
          );
        }

        const body = await readJsonObject(request, 2048);
        const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
        const rawId = typeof body.fileId === 'string' ? body.fileId.trim() : '';
        const fileId =
          (rawId && GDRIVE_ID_STRICT_RE.test(rawId) ? rawId : null) ??
          extractGoogleDriveFileId(rawUrl);

        if (!fileId) {
          return jsonResponse(
            { ok: false, code: 'INVALID_DRIVE_URL', error: 'رابط Google Drive غير صالح.' },
            400,
            request,
            env
          );
        }

        const targetUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`;
        let sizeBytes: number | null = null;
        let sizeLabel: string | null = null;
        let suggestedTitle: string | null = null;

        try {
          const headRes = await fetchFn(targetUrl, {
            method: 'HEAD',
            redirect: 'manual',
          });
          const clRaw = headRes.headers.get('content-length');
          const cl = clRaw ? Number(clRaw) : NaN;
          const ct = (headRes.headers.get('content-type') ?? '').toLowerCase();
          const cdName = parseContentDispositionFilename(headRes.headers.get('content-disposition'));
          if (cdName) {
            suggestedTitle = cleanSuggestedDriveTitle(cdName) || null;
          }
          if (headRes.ok && !ct.includes('text/html') && Number.isFinite(cl) && cl > 0) {
            sizeBytes = cl;
            sizeLabel = formatDriveBytesLabel(cl);
          } else if (headRes.ok && ct.includes('text/html')) {
            // Large files (>100MB) sometimes return a virus-scan confirmation HTML page with filename + size
            const getRes = await fetchFn(targetUrl, { method: 'GET', redirect: 'manual' });
            const html = (await getRes.text()).slice(0, 12000);
            const linkMatch = /<span[^>]*class="uc-name-size"[^>]*>\s*<a[^>]*>([^<]+)<\/a>\s*\(([^)]+)\)/i.exec(html);
            if (linkMatch) {
              if (!suggestedTitle && linkMatch[1]) {
                suggestedTitle = cleanSuggestedDriveTitle(linkMatch[1]) || null;
              }
              if (linkMatch[2]) {
                sizeLabel = normalizeHtmlSizeToken(linkMatch[2]);
              }
            }
          }
        } catch {
          // Non-fatal: admin can still enter size/title manually
        }

        return jsonResponse(
          {
            ok: true,
            fileId,
            sizeBytes,
            sizeLabel,
            suggestedTitle,
          },
          200,
          request,
          env
        );
      }

      // NO general /api/send-email endpoint exists
      return jsonResponse({ ok: false, error: 'Not Found' }, 404, request, env);
    },
  };

  return {
    async fetch(request: Request, env: WorkerEnv): Promise<Response> {
      try {
        return await routes.fetch(request, env);
      } catch (error) {
        if (error instanceof RequestError) {
          const message = error.status === 413 ? 'حجم الطلب أكبر من المسموح.' : 'بيانات الطلب غير صالحة.';
          return jsonResponse({ ok: false, code: 'INVALID_REQUEST', error: message }, error.status, request, env);
        }
        return jsonResponse({ ok: false, code: 'SERVICE_UNAVAILABLE', error: 'الخدمة غير متاحة مؤقتًا. حاول مرة أخرى.' }, 503, request, env);
      }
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
