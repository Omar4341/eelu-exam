import { describe, expect, it, vi } from 'vitest';
import { executePasswordReset } from '../src/services/authService';
import { validateEmailFields } from '../worker/src/gmailSmtp';
import {
  createWorkerHandler,
  NEUTRAL_FORGOT_PASSWORD_MESSAGE,
} from '../worker/src/index';
import {
  buildCspHeader,
  isAllowedOrigin,
  normalizeExactOrigin,
  SlidingWindowRateLimiter,
  type WorkerEnv,
} from '../worker/src/security';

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
  APP_ORIGIN: 'https://eelu-exams-staging.example-user.workers.dev',
  SUPABASE_URL: 'https://stagingprojref.supabase.co',
  SUPABASE_ANON_KEY: 'public-anon-test-key',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-secret',
  TURNSTILE_SECRET_KEY: 'test-turnstile-secret',
  GMAIL_USER: 'eelu.noreply@gmail.com',
  GMAIL_APP_PASSWORD: 'test-app-password',
  ALLOW_LOCALHOST: 'true',
};

const PROD_ENV: WorkerEnv = {
  ...STAGING_ENV,
  ENVIRONMENT: 'production',
  APP_ORIGIN: 'https://eelu-exams.example-user.workers.dev',
  SUPABASE_URL: 'https://prodprojref.supabase.co',
  ALLOW_LOCALHOST: 'false',
};

const STUDENT_ID = '11111111-1111-4111-8111-111111111111';
const ADMIN_ID = '22222222-2222-4222-8222-222222222222';
const TARGET_STUDENT_ID = '33333333-3333-4333-8333-333333333333';

describe('Step 1 Security — Origin, CSP, and No-Wildcard Rules', () => {
  it('strictly rejects wildcard *.workers.dev and * in origin checks and CSP', () => {
    expect(normalizeExactOrigin('https://*.workers.dev')).toBeNull();
    expect(normalizeExactOrigin('*')).toBeNull();
    expect(isAllowedOrigin('https://*.workers.dev', STAGING_ENV)).toBe(false);
    expect(isAllowedOrigin('https://evil.example-user.workers.dev', STAGING_ENV)).toBe(false);
    expect(isAllowedOrigin(STAGING_ENV.APP_ORIGIN, STAGING_ENV)).toBe(true);

    const csp = buildCspHeader(STAGING_ENV);
    expect(csp).toContain('https://stagingprojref.supabase.co');
    expect(csp).toContain('https://challenges.cloudflare.com');
    expect(csp).not.toContain('*.workers.dev');
    expect(csp).not.toContain('*.supabase.co');
  });

  it('allows localhost on staging ONLY and refuses localhost on production', () => {
    expect(isAllowedOrigin('http://localhost:5173', STAGING_ENV)).toBe(true);
    expect(isAllowedOrigin('http://localhost:5173', PROD_ENV)).toBe(false);
    expect(isAllowedOrigin('http://localhost:5173', { ...PROD_ENV, ALLOW_LOCALHOST: 'true' })).toBe(
      false
    );
  });

  it('rejects SMTP header injection attempts', () => {
    const res = validateEmailFields({
      to: 'student@eelu.edu.eg\r\nBcc: attacker@evil.com',
      subject: 'Hello',
      text: 'Body',
    });
    expect(res.ok).toBe(false);
  });
});

describe('Step 1 Security — Worker Auth, Admin Reset Endpoint & No General Send-Email Route', () => {
  it('does NOT expose any general send-email endpoint', async () => {
    const handler = createWorkerHandler();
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
    const recoverSpy = vi.fn();
    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith('/auth/v1/user')) {
        return new Response(JSON.stringify({ id: STUDENT_ID, email: 'student@eelu.edu.eg' }), {
          status: 200,
        });
      }
      if (url.includes('/rest/v1/user_roles')) {
        return new Response(JSON.stringify([{ role: 'student' }]), { status: 200 });
      }
      if (url.endsWith('/auth/v1/recover')) {
        recoverSpy();
      }
      return new Response('unexpected', { status: 500 });
    };

    const handler = createWorkerHandler({ fetchFn: fakeFetch });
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
    expect(recoverSpy).not.toHaveBeenCalled();
  });

  it('refuses an admin without MFA (aal1) calling the admin password reset endpoint (403 MFA_REQUIRED)', async () => {
    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith('/auth/v1/user')) {
        return new Response(JSON.stringify({ id: ADMIN_ID, email: 'admin@eelu.edu.eg' }), {
          status: 200,
        });
      }
      if (url.includes('/rest/v1/user_roles')) {
        return new Response(JSON.stringify([{ role: 'admin' }]), { status: 200 });
      }
      return new Response('unexpected', { status: 500 });
    };

    const handler = createWorkerHandler({ fetchFn: fakeFetch });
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

  it('allows a verified admin (aal2) to send a reset link to the registered email, logs audit, and rate limits', async () => {
    const recoverPayloads: Array<{ email?: string; redirect_to?: string }> = [];
    const auditPayloads: Array<Record<string, unknown>> = [];

    const fakeFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith('/auth/v1/user')) {
        return new Response(JSON.stringify({ id: ADMIN_ID, email: 'admin@eelu.edu.eg' }), {
          status: 200,
        });
      }
      if (url.includes('/rest/v1/user_roles')) {
        return new Response(JSON.stringify([{ role: 'admin' }]), { status: 200 });
      }
      if (url.includes(`/auth/v1/admin/users/${TARGET_STUDENT_ID}`)) {
        return new Response(
          JSON.stringify({ id: TARGET_STUDENT_ID, email: 'registered.student@eelu.edu.eg' }),
          { status: 200 }
        );
      }
      if (url.endsWith('/auth/v1/recover')) {
        recoverPayloads.push(JSON.parse(String(init?.body ?? '{}')));
        return new Response(JSON.stringify({}), { status: 200 });
      }
      if (url.endsWith('/rest/v1/audit_logs')) {
        auditPayloads.push(JSON.parse(String(init?.body ?? '{}')));
        return new Response('', { status: 201 });
      }
      return new Response('unexpected', { status: 500 });
    };

    const handler = createWorkerHandler({
      fetchFn: fakeFetch,
      rateLimiter: new SlidingWindowRateLimiter(),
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
          // Attempt to spoof email — Worker MUST ignore body email and use DB email
          body: JSON.stringify({ email: 'attacker@evil.com' }),
        }
      );

    const res1 = await handler.fetch(makeReq(), STAGING_ENV);
    expect(res1.status).toBe(200);
    expect(recoverPayloads[0]?.email).toBe('registered.student@eelu.edu.eg');
    expect(recoverPayloads[0]?.redirect_to).toBe(`${STAGING_ENV.APP_ORIGIN}/reset-password`);
    expect(auditPayloads[0]?.actor_id).toBe(ADMIN_ID);
    expect(auditPayloads[0]?.action).toBe('ADMIN_SENT_PASSWORD_RESET');
    expect(auditPayloads[0]?.target_id).toBe(TARGET_STUDENT_ID);

    const res2 = await handler.fetch(makeReq(), STAGING_ENV);
    expect(res2.status).toBe(200);

    // 3rd request for same target within 1 hour is rate limited (429)
    const res3 = await handler.fetch(makeReq(), STAGING_ENV);
    expect(res3.status).toBe(429);
  });

  it('returns the EXACT same response for known and unknown emails on forgot-password and enforces Turnstile + rate limits', async () => {
    const fakeFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.includes('turnstile/v0/siteverify')) {
        return new Response(
          JSON.stringify({
            success: true,
            hostname: 'eelu-exams-staging.example-user.workers.dev',
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/auth/v1/recover')) {
        const parsed = JSON.parse(String(init?.body ?? '{}')) as { email?: string };
        // Simulate Supabase failing for unknown email and succeeding for existing email
        if (parsed.email === 'unknown@nowhere.test') {
          return new Response(JSON.stringify({ error: 'User not found' }), { status: 400 });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }
      return new Response('unexpected', { status: 500 });
    };

    const handler = createWorkerHandler({
      fetchFn: fakeFetch,
      rateLimiter: new SlidingWindowRateLimiter(),
    });

    const postForgot = (email: string, ip: string) =>
      handler.fetch(
        new Request(`${STAGING_ENV.APP_ORIGIN}/api/auth/forgot-password`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'CF-Connecting-IP': ip,
          },
          body: JSON.stringify({ email, turnstileToken: 'valid-token' }),
        }),
        STAGING_ENV
      );

    const knownRes = await postForgot('known.student@eelu.edu.eg', '198.51.100.1');
    const unknownRes = await postForgot('unknown@nowhere.test', '198.51.100.2');

    expect(knownRes.status).toBe(200);
    expect(unknownRes.status).toBe(200);

    const knownBody = await knownRes.json();
    const unknownBody = await unknownRes.json();
    expect(knownBody).toEqual(unknownBody);
    expect(knownBody).toEqual({ ok: true, message: NEUTRAL_FORGOT_PASSWORD_MESSAGE });

    // Rate limit enforcement: 4th request from same IP within an hour returns 429
    await postForgot('a@eelu.edu.eg', '198.51.100.9');
    await postForgot('b@eelu.edu.eg', '198.51.100.9');
    await postForgot('c@eelu.edu.eg', '198.51.100.9');
    const fourthRes = await postForgot('d@eelu.edu.eg', '198.51.100.9');
    expect(fourthRes.status).toBe(429);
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
