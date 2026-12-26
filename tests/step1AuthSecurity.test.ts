import { describe, expect, it, vi } from 'vitest';
import { executePasswordReset } from '../src/services/authService';
import { validateEmailFields, type EmailMessage } from '../worker/src/gmailSmtp';
import { createWorkerHandler } from '../worker/src/index';
import {
  buildCspHeader,
  hashRateLimitKey,
  InMemoryTestRateLimiter,
  isAllowedOrigin,
  normalizeExactOrigin,
  verifySupabaseActor,
  type WorkerEnv,
} from '../worker/src/security';
import {
  assertSafeStagingTarget,
  extractProductionSupabaseUrlFromWrangler,
} from './stagingTargetGuard';

function makeFakeJwt(payload: Record<string, unknown>): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = btoa(JSON.stringify(payload))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `${header}.${body}.fakesig`;
}

const STAGING_ENV: WorkerEnv = {
  ENVIRONMENT: 'staging',
  APP_ORIGIN: 'https://etqan-staging.example-user.workers.dev',
  SUPABASE_URL: 'https://stagingprojref.supabase.co',
  SUPABASE_ANON_KEY: 'public-anon-test-key',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-secret',
  RATE_LIMIT_PEPPER: 'test-pepper',
  TURNSTILE_SECRET_KEY: 'test-turnstile-secret',
  TURNSTILE_REQUIRED: 'true',
  GMAIL_USER: 'etqan.noreply@gmail.com',
  GMAIL_APP_PASSWORD: 'test-app-password',
  ALLOW_LOCALHOST: 'true',
};

const PROD_ENV: WorkerEnv = {
  ...STAGING_ENV,
  ENVIRONMENT: 'production',
  APP_ORIGIN: 'https://etqan.example-user.workers.dev',
  SUPABASE_URL: 'https://prodprojref.supabase.co',
  ALLOW_LOCALHOST: 'false',
};

const STUDENT_ID = '11111111-1111-4111-8111-111111111111';
const ADMIN_ID = '22222222-2222-4222-8222-222222222222';
const TARGET_STUDENT_ID = '33333333-3333-4333-8333-333333333333';

describe('Step 1 Security — Origin, CSP, No-Wildcard & Staging Guard Rules', () => {
  it('strictly rejects wildcard *.workers.dev and * in origin checks and CSP', () => {
    expect(normalizeExactOrigin('https://*.workers.dev')).toBeNull();
    expect(normalizeExactOrigin('*')).toBeNull();
    expect(isAllowedOrigin('https://*.workers.dev', STAGING_ENV)).toBe(false);
    expect(isAllowedOrigin('https://evil.example-user.workers.dev', STAGING_ENV)).toBe(false);
    expect(isAllowedOrigin(STAGING_ENV.APP_ORIGIN, STAGING_ENV)).toBe(true);

    const csp = buildCspHeader(STAGING_ENV);
    expect(csp.split('; ').find(directive => directive.startsWith('img-src ')))
      .toBe("img-src 'self' data: blob: https://lh3.googleusercontent.com https://i.ytimg.com");
    expect(csp).toContain('https://stagingprojref.supabase.co');
    expect(csp).toContain('https://challenges.cloudflare.com');
    expect(csp).not.toContain('*.workers.dev');
    expect(csp).not.toContain('*.supabase.co');
  });

  it('checks the expiry of a verified session before requesting its role', async () => {
    const now = Math.floor(Date.now() / 1000);
    const verify = vi.fn(async (url: RequestInfo | URL) => String(url).endsWith('/auth/v1/user')
      ? Response.json({ id: STUDENT_ID }) : Response.json([{ role: 'student' }]));
    const actor = (exp: number | string) => verifySupabaseActor(new Request(STAGING_ENV.APP_ORIGIN, {
      headers: { Authorization: 'Bearer ' + makeFakeJwt({ sub: STUDENT_ID, aal: 'aal1', exp }) },
    }), STAGING_ENV, verify);
    for (const exp of [now - 3600, now, 0, 'not-a-time']) {
      expect(await actor(exp)).toMatchObject({ ok: false, status: 401, code: 'INVALID_SESSION' });
    }
    expect(verify).toHaveBeenCalledTimes(4);
    expect(await actor(now + 3600)).toMatchObject({ ok: true, actor: { role: 'student' } });
    expect(verify).toHaveBeenCalledTimes(6);
  });

  it('allows localhost on staging ONLY and refuses localhost on production', () => {
    expect(isAllowedOrigin('http://localhost:5173', STAGING_ENV)).toBe(true);
    expect(isAllowedOrigin('http://localhost:5173', PROD_ENV)).toBe(false);
    expect(isAllowedOrigin('http://localhost:5173', { ...PROD_ENV, ALLOW_LOCALHOST: 'true' })).toBe(
      false
    );
  });

  it('refuses running staging integration tests against production targets', () => {
    expect(() =>
      assertSafeStagingTarget({
        allowRun: 'true',
        projectEnv: 'production',
        stagingUrl: 'https://abc.supabase.co',
      })
    ).toThrow(/REFUSED/);

    expect(() =>
      assertSafeStagingTarget({
        allowRun: 'true',
        projectEnv: 'staging',
        nodeEnv: 'production',
        stagingUrl: 'https://abc.supabase.co',
      })
    ).toThrow(/REFUSED/);

    expect(() =>
      assertSafeStagingTarget({
        allowRun: 'true',
        projectEnv: 'staging',
        stagingUrl: 'https://myprodref.supabase.co',
        productionUrlFromConfig: 'https://myprodref.supabase.co',
      })
    ).toThrow(/REFUSED/);

    const sampleWrangler = `
[env.staging.vars]
SUPABASE_URL = "https://stg123.supabase.co"
[env.production.vars]
SUPABASE_URL = "https://prd999.supabase.co"
`;
    expect(extractProductionSupabaseUrlFromWrangler(sampleWrangler)).toBe(
      'https://prd999.supabase.co'
    );

    expect(
      assertSafeStagingTarget({
        allowRun: 'true',
        projectEnv: 'staging',
        stagingUrl: 'https://stg123.supabase.co',
        productionUrlFromConfig: 'https://prd999.supabase.co',
      }).ok
    ).toBe(true);
  });

  it('hashes rate-limit keys with SHA-256 and never stores raw emails or IPs', async () => {
    const h = await hashRateLimitKey('forgot:email', 'Student@Etqan.app', 'pep');
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).not.toContain('student');
    expect(h).not.toContain('etqan');
  });

  it('rejects SMTP header injection attempts', () => {
    const res = validateEmailFields({
      to: 'student@etqan.app\r\nBcc: attacker@evil.com',
      subject: 'Hello',
      text: 'Body',
    });
    expect(res.ok).toBe(false);
  });
});

describe('Step 1 Security — Worker Auth, Admin generate_link Reset & Single-Check Turnstile', () => {
  it('does NOT expose any general send-email endpoint', async () => {
    const handler = createWorkerHandler({
      rateLimiterFactory: () => new InMemoryTestRateLimiter(),
    });
    for (const path of ['/api/send-email', '/api/email', '/api/mail', '/api/admin/send-email']) {
      const req = new Request(`${STAGING_ENV.APP_ORIGIN}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: 'victim@example.com', subject: 'spam', text: 'spam' }),
      });
      const res = await handler.fetch(req, STAGING_ENV);
      expect(res.status).toBe(404);
    }
  });

  it('refuses a student calling the admin password reset endpoint (403 Forbidden)', async () => {
    const generateLinkSpy = vi.fn();
    const sendEmailSpy = vi.fn();
    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith('/auth/v1/user')) {
        return new Response(JSON.stringify({ id: STUDENT_ID, email: 'student@etqan.app' }), {
          status: 200,
        });
      }
      if (url.includes('/rest/v1/user_roles')) {
        return new Response(JSON.stringify([{ role: 'student' }]), { status: 200 });
      }
      if (url.includes('generate_link')) {
        generateLinkSpy();
      }
      return new Response('unexpected', { status: 500 });
    };

    const handler = createWorkerHandler({
      fetchFn: fakeFetch,
      rateLimiterFactory: () => new InMemoryTestRateLimiter(),
      sendEmailFn: sendEmailSpy,
    });
    const studentJwt = makeFakeJwt({ sub: STUDENT_ID, aal: 'aal2' });
    const req = new Request(
      `${STAGING_ENV.APP_ORIGIN}/api/admin/users/${TARGET_STUDENT_ID}/send-password-reset`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${studentJwt}`,
          Origin: STAGING_ENV.APP_ORIGIN,
        },
      }
    );

    const res = await handler.fetch(req, STAGING_ENV);
    expect(res.status).toBe(403);
    const body = (await res.json()) as { ok: boolean; code: string };
    expect(body.ok).toBe(false);
    expect(body.code).toBe('FORBIDDEN');
    expect(generateLinkSpy).not.toHaveBeenCalled();
    expect(sendEmailSpy).not.toHaveBeenCalled();
  });

  it('refuses an admin without MFA (aal1) calling the admin password reset endpoint (403 MFA_REQUIRED)', async () => {
    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith('/auth/v1/user')) {
        return new Response(JSON.stringify({ id: ADMIN_ID, email: 'admin@etqan.app' }), {
          status: 200,
        });
      }
      if (url.includes('/rest/v1/user_roles')) {
        return new Response(JSON.stringify([{ role: 'admin' }]), { status: 200 });
      }
      return new Response('unexpected', { status: 500 });
    };

    const handler = createWorkerHandler({
      fetchFn: fakeFetch,
      rateLimiterFactory: () => new InMemoryTestRateLimiter(),
    });
    const adminAal1Jwt = makeFakeJwt({ sub: ADMIN_ID, aal: 'aal1' });
    const req = new Request(
      `${STAGING_ENV.APP_ORIGIN}/api/admin/users/${TARGET_STUDENT_ID}/send-password-reset`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminAal1Jwt}` },
      }
    );

    const res = await handler.fetch(req, STAGING_ENV);
    expect(res.status).toBe(403);
    const body = (await res.json()) as { code: string };
    expect(body.code).toBe('MFA_REQUIRED');
  });

  it('uses admin generate_link to email a scanner-safe token_hash link, NEVER returns or logs the link, and rate limits persistently', async () => {
    const sentEmails: EmailMessage[] = [];
    const auditPayloads: Array<Record<string, unknown>> = [];
    const SECRET_HASHED_TOKEN = 'secret-one-time-recovery-hash-999';
    const testLimiter = new InMemoryTestRateLimiter();

    const fakeFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith('/auth/v1/user')) {
        return new Response(JSON.stringify({ id: ADMIN_ID, email: 'admin@etqan.app' }), {
          status: 200,
        });
      }
      if (url.includes('/rest/v1/user_roles')) {
        return new Response(JSON.stringify([{ role: 'admin' }]), { status: 200 });
      }
      if (url.includes(`/auth/v1/admin/users/${TARGET_STUDENT_ID}`)) {
        return new Response(
          JSON.stringify({ id: TARGET_STUDENT_ID, email: 'registered.student@etqan.app' }),
          { status: 200 }
        );
      }
      if (url.endsWith('/auth/v1/admin/generate_link')) {
        const payload = JSON.parse(String(init?.body ?? '{}')) as { email?: string; type?: string };
        expect(payload.type).toBe('recovery');
        expect(payload.email).toBe('registered.student@etqan.app');
        return new Response(
          JSON.stringify({
            properties: { hashed_token: SECRET_HASHED_TOKEN, email_otp: '654321' },
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/rest/v1/audit_logs')) {
        auditPayloads.push(JSON.parse(String(init?.body ?? '{}')));
        return new Response('', { status: 201 });
      }
      return new Response('unexpected', { status: 500 });
    };

    const handler = createWorkerHandler({
      fetchFn: fakeFetch,
      rateLimiterFactory: () => testLimiter,
      sendEmailFn: async (_cfg, msg) => {
        sentEmails.push(msg);
        return { ok: true };
      },
    });
    const adminAal2Jwt = makeFakeJwt({ sub: ADMIN_ID, aal: 'aal2' });

    const makeReq = () =>
      new Request(
        `${STAGING_ENV.APP_ORIGIN}/api/admin/users/${TARGET_STUDENT_ID}/send-password-reset`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${adminAal2Jwt}`,
            'Content-Type': 'application/json',
            'CF-Connecting-IP': '203.0.113.10',
          },
          body: JSON.stringify({ email: 'attacker@evil.com' }),
        }
      );

    const res1 = await handler.fetch(makeReq(), STAGING_ENV);
    expect(res1.status).toBe(200);
    const res1RawText = await res1.text();

    // NEVER return token_hash, OTP, or reset link in response!
    expect(res1RawText).not.toContain(SECRET_HASHED_TOKEN);
    expect(res1RawText).not.toContain('token_hash');
    expect(res1RawText).not.toContain('654321');

    // Email went to DB-registered email with OUR scanner-safe /reset-password?token_hash=... link
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0].to).toBe('registered.student@etqan.app');
    expect(sentEmails[0].text).toContain(
      `${STAGING_ENV.APP_ORIGIN}/reset-password?token_hash=${SECRET_HASHED_TOKEN}&type=recovery`
    );

    // Audit log records WHO did it, and NEVER logs token_hash or reset link!
    const auditSerialized = JSON.stringify(auditPayloads[0]);
    expect(auditPayloads[0]?.actor_id).toBe(ADMIN_ID);
    expect(auditPayloads[0]?.action).toBe('ADMIN_SENT_PASSWORD_RESET');
    expect(auditSerialized).not.toContain(SECRET_HASHED_TOKEN);
    expect(auditSerialized).not.toContain('token_hash');

    // Rate-limit keys were SHA-256 hashed
    expect(testLimiter.seenHashes.every((h) => /^[0-9a-f]{64}$/.test(h))).toBe(true);

    // 2nd succeeds, 3rd for same target within 1h is rate limited (429)
    expect((await handler.fetch(makeReq(), STAGING_ENV)).status).toBe(200);
    expect((await handler.fetch(makeReq(), STAGING_ENV)).status).toBe(429);
  });

  it('rejects forgot-password with a fake captcha token (400 CAPTCHA_FAILED) and NEVER calls /auth/v1/recover (sends no email)', async () => {
    const recoverSpy = vi.fn();
    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('turnstile/v0/siteverify')) {
        return new Response(
          JSON.stringify({ success: false, 'error-codes': ['invalid-input-response'] }),
          { status: 200 }
        );
      }
      if (url.endsWith('/auth/v1/recover')) {
        recoverSpy();
        return new Response(JSON.stringify({}), { status: 200 });
      }
      return new Response('unexpected', { status: 500 });
    };

    const handler = createWorkerHandler({
      fetchFn: fakeFetch,
      rateLimiterFactory: () => new InMemoryTestRateLimiter(),
    });

    const res = await handler.fetch(
      new Request(`${STAGING_ENV.APP_ORIGIN}/api/auth/forgot-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '198.51.100.55',
        },
        body: JSON.stringify({
          email: 'known.student@etqan.app',
          turnstileToken: 'fake-captcha-token',
        }),
      }),
      STAGING_ENV
    );

    expect(res.status).toBe(400);
    const body = (await res.json()) as { ok: boolean; code: string };
    expect(body.ok).toBe(false);
    expect(body.code).toBe('CAPTCHA_FAILED');
    expect(recoverSpy).not.toHaveBeenCalled();

    // Also fails closed (503) if TURNSTILE_REQUIRED=true and secret is missing
    const misconfigRes = await handler.fetch(
      new Request(`${STAGING_ENV.APP_ORIGIN}/api/auth/forgot-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '198.51.100.56',
        },
        body: JSON.stringify({
          email: 'known.student@etqan.app',
          turnstileToken: 'anything',
        }),
      }),
      { ...STAGING_ENV, TURNSTILE_SECRET_KEY: undefined }
    );
    expect(misconfigRes.status).toBe(503);
    expect(recoverSpy).not.toHaveBeenCalled();
  });

  it('verifies Turnstile ONCE in the Worker, forwards Sb-Forwarded-For with service_role (no double captcha), returns identical response for known/unknown emails, and rate limits', async () => {
    const turnstileSiteVerifySpy = vi.fn();
    const recoverCalls: Array<{
      headers: Record<string, string>;
      body: Record<string, unknown>;
    }> = [];
    const testLimiter = new InMemoryTestRateLimiter();

    const fakeFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.includes('turnstile/v0/siteverify')) {
        turnstileSiteVerifySpy();
        return new Response(
          JSON.stringify({
            success: true,
            hostname: 'etqan-staging.example-user.workers.dev',
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/auth/v1/recover')) {
        const headers = (init?.headers ?? {}) as Record<string, string>;
        const parsed = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        recoverCalls.push({ headers, body: parsed });
        if (parsed.email === 'unknown@nowhere.test') {
          return new Response(JSON.stringify({ error: 'User not found' }), { status: 400 });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }
      return new Response('unexpected', { status: 500 });
    };

    const handler = createWorkerHandler({
      fetchFn: fakeFetch,
      rateLimiterFactory: () => testLimiter,
    });

    const postForgot = (email: string, ip: string) =>
      handler.fetch(
        new Request(`${STAGING_ENV.APP_ORIGIN}/api/auth/forgot-password`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'CF-Connecting-IP': ip,
          },
          body: JSON.stringify({ email, turnstileToken: 'single-use-cf-token' }),
        }),
        STAGING_ENV
      );

    const knownRes = await postForgot('known.student@etqan.app', '198.51.100.1');
    const unknownRes = await postForgot('unknown@nowhere.test', '198.51.100.2');

    expect(knownRes.status).toBe(200);
    expect(unknownRes.status).toBe(200);
    expect(await knownRes.json()).toEqual(await unknownRes.json());
    expect(turnstileSiteVerifySpy).toHaveBeenCalledTimes(2); // Verified ONCE per request in Worker!

    // Real end-user IP forwarded via Sb-Forwarded-For + NOT double-sending captcha_token to GoTrue
    expect(recoverCalls[0].headers['Sb-Forwarded-For']).toBe('198.51.100.1');
    expect(recoverCalls[1].headers['Sb-Forwarded-For']).toBe('198.51.100.2');
    expect(recoverCalls[0].body.gotrue_meta_security).toBeUndefined();

    // Rate-limit keys are hashed (no raw IP or email stored)
    expect(testLimiter.seenHashes.every((h) => /^[0-9a-f]{64}$/.test(h))).toBe(true);

    // L5: 3 failed Turnstile attempts return 400 CAPTCHA_FAILED and do NOT consume the reset quota!
    const failIp = '198.51.100.77';
    const fakeFailFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.includes('turnstile/v0/siteverify')) {
        const bodyText = String(init?.body ?? '');
        const ok = bodyText.includes('valid-4th-token');
        return new Response(
          JSON.stringify(
            ok
              ? { success: true, hostname: 'etqan-staging.example-user.workers.dev' }
              : { success: false, 'error-codes': ['invalid-input-response'] }
          ),
          { status: 200 }
        );
      }
      if (url.endsWith('/auth/v1/recover')) {
        // Also simulate L2/L3 upstream GoTrue 429 — Worker MUST still map it to neutral 200
        return new Response(
          JSON.stringify({ code: 429, error_code: 'over_email_send_rate_limit' }),
          { status: 429 }
        );
      }
      return new Response('unexpected', { status: 500 });
    };
    const l5Limiter = new InMemoryTestRateLimiter();
    const l5Handler = createWorkerHandler({
      fetchFn: fakeFailFetch,
      rateLimiterFactory: () => l5Limiter,
    });
    for (let i = 0; i < 3; i++) {
      const failRes = await l5Handler.fetch(
        new Request(`${STAGING_ENV.APP_ORIGIN}/api/auth/forgot-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': failIp },
          body: JSON.stringify({ email: 'student1@etqan.app' }),
        }),
        STAGING_ENV
      );
      expect(failRes.status).toBe(400);
      expect(((await failRes.json()) as { code?: string }).code).toBe('CAPTCHA_FAILED');
    }
    // 4th request with a valid token MUST be accepted (200), NOT 429, even if upstream GoTrue returns 429!
    const fourthValid = await l5Handler.fetch(
      new Request(`${STAGING_ENV.APP_ORIGIN}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': failIp },
        body: JSON.stringify({ email: 'student1@etqan.app', turnstileToken: 'valid-4th-token' }),
      }),
      STAGING_ENV
    );
    expect(fourthValid.status).toBe(200);

    // 11th valid request from same IP within an hour returns 429 with Retry-After (limit raised to 10/hr/IP)
    for (let i = 0; i < 10; i++) {
      expect((await postForgot(`u${i}@etqan.app`, '198.51.100.9')).status).toBe(200);
    }
    const eleventhRes = await postForgot('u10@etqan.app', '198.51.100.9');
    expect(eleventhRes.status).toBe(429);
    expect(Number(eleventhRes.headers.get('Retry-After'))).toBeGreaterThan(0);
  });

  it('redirects plaintext http:// to https:// with 301 and applies full security headers on /api and HTML responses (I2, I3)', async () => {
    const worker = createWorkerHandler({
      rateLimiterFactory: () => new InMemoryTestRateLimiter(),
    });

    // I2: Plain HTTP redirects permanently to HTTPS (non-localhost)
    const httpRes = await worker.fetch(
      new Request('http://etqan-staging.example-user.workers.dev/welcome'),
      STAGING_ENV
    );
    expect(httpRes.status).toBe(301);
    expect(httpRes.headers.get('Location')).toBe('https://etqan-staging.example-user.workers.dev/welcome');

    // I3: /api/* carries HSTS, Permissions-Policy, and strict default-src 'none' CSP
    const apiRes = await worker.fetch(
      new Request(`${STAGING_ENV.APP_ORIGIN}/api/health`),
      STAGING_ENV
    );
    expect(apiRes.status).toBe(200);
    expect(apiRes.headers.get('Strict-Transport-Security')).toContain('preload');
    expect(apiRes.headers.get('Permissions-Policy')).toContain('camera=()');
    expect(apiRes.headers.get('Content-Security-Policy')).toBe("default-src 'none'; frame-ancestors 'none'");

    // I3: HTML carries COOP + CORP + HSTS preload
    const htmlRes = await worker.fetch(
      new Request(`${STAGING_ENV.APP_ORIGIN}/welcome`),
      { ...STAGING_ENV, ASSETS: { fetch: async () => new Response('<html></html>') } }
    );
    expect(htmlRes.headers.get('Cross-Origin-Opener-Policy')).toBe('same-origin');
    expect(htmlRes.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
    expect(htmlRes.headers.get('Strict-Transport-Security')).toContain('preload');
  });
});

describe('Step 1 Security — Single-Use / Expired Password Reset Link Behavior', () => {
  it('fails cleanly when a reset link is expired or already used', async () => {
    const updatePassword = vi.fn();
    const signOutOthers = vi.fn();
    const notifyPasswordChanged = vi.fn();

    const res = await executePasswordReset(
      { mode: 'token_hash', tokenHash: 'expired-or-used-hash', newPassword: 'NewStrongPassword123!' },
      {
        verifyOtp: async () => ({ error: { message: 'Email link is invalid or has expired' } }),
        updatePassword,
        signOutOthers,
        notifyPasswordChanged,
      }
    );

    expect(res.ok).toBe(false);
    expect(res.code).toBe('TOKEN_INVALID_OR_EXPIRED');
    expect(updatePassword).not.toHaveBeenCalled();
    expect(signOutOthers).not.toHaveBeenCalled();
    expect(notifyPasswordChanged).not.toHaveBeenCalled();
  });

  it('updates password, signs out all other sessions, and triggers alert email on valid single-use reset', async () => {
    const updatePassword = vi.fn(async () => ({ error: null }));
    const signOutOthers = vi.fn(async () => {});
    const notifyPasswordChanged = vi.fn(async () => {});

    const res = await executePasswordReset(
      { mode: 'token_hash', tokenHash: 'valid-once-hash', newPassword: 'NewStrongPassword123!' },
      {
        verifyOtp: async () => ({ error: null }),
        updatePassword,
        signOutOthers,
        notifyPasswordChanged,
      }
    );

    expect(res.ok).toBe(true);
    expect(updatePassword).toHaveBeenCalledWith('NewStrongPassword123!');
    expect(signOutOthers).toHaveBeenCalledTimes(1);
    expect(notifyPasswordChanged).toHaveBeenCalledTimes(1);
  });
});
