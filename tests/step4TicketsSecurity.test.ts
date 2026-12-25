import { describe, expect, it } from 'vitest';
import type { EmailMessage } from '../worker/src/gmailSmtp';
import { createWorkerHandler } from '../worker/src/index';
import { InMemoryTestRateLimiter, type WorkerEnv } from '../worker/src/security';

const STAGING_ORIGIN = 'https://etqan-staging.etqan-ao.workers.dev';
const STUDENT_ID = '11111111-1111-4111-8111-111111111111';
const ADMIN_ID = '33333333-3333-4333-8333-333333333333';
const TICKET_WITH_REPLY_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TICKET_NO_ADMIN_REPLY_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function makeFakeJwt(claims: Record<string, unknown>): string {
  const b64 = (obj: unknown) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(claims)}.sig`;
}

function createBaseEnv(): WorkerEnv {
  return {
    ENVIRONMENT: 'staging',
    APP_ORIGIN: STAGING_ORIGIN,
    SUPABASE_URL: 'https://ocnbcnhtuygpezbtdyoa.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key',
    RATE_LIMIT_PEPPER: 'test-pepper',
    GMAIL_USER: 'etqan-bot@gmail.com',
    GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop',
    ALLOW_LOCALHOST: 'true',
  };
}

function createMockFetch() {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const authHeader = (init?.headers as Record<string, string> | undefined)?.Authorization ?? '';

    if (url.endsWith('/auth/v1/user')) {
      if (authHeader.includes('student-token')) {
        return new Response(JSON.stringify({ id: STUDENT_ID, email: 'student@etqan.test' }), {
          status: 200,
        });
      }
      if (authHeader.includes('admin-aal1-token') || authHeader.includes('admin-aal2-token')) {
        return new Response(JSON.stringify({ id: ADMIN_ID, email: 'admin@etqan.test' }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({ error: 'invalid' }), { status: 401 });
    }

    if (url.includes('/rest/v1/user_roles')) {
      if (url.includes(ADMIN_ID)) {
        return new Response(JSON.stringify([{ role: 'admin' }]), { status: 200 });
      }
      return new Response(JSON.stringify([{ role: 'student' }]), { status: 200 });
    }

    if (url.includes('/rest/v1/tickets')) {
      if (url.includes(TICKET_WITH_REPLY_ID)) {
        return new Response(
          JSON.stringify([
            {
              id: TICKET_WITH_REPLY_ID,
              ticket_number: 'TKT-1042',
              user_id: STUDENT_ID,
            },
          ]),
          { status: 200 }
        );
      }
      if (url.includes(TICKET_NO_ADMIN_REPLY_ID)) {
        return new Response(
          JSON.stringify([
            {
              id: TICKET_NO_ADMIN_REPLY_ID,
              ticket_number: 'TKT-1043',
              user_id: STUDENT_ID,
            },
          ]),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify([]), { status: 200 });
    }

    if (url.includes('/rest/v1/ticket_messages')) {
      if (url.includes(TICKET_WITH_REPLY_ID)) {
        return new Response(JSON.stringify([{ id: 'msg-admin-1' }]), { status: 200 });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    }

    if (url.includes(`/auth/v1/admin/users/${STUDENT_ID}`)) {
      return new Response(
        JSON.stringify({ id: STUDENT_ID, email: 'student.registered@etqan.test' }),
        { status: 200 }
      );
    }

    return new Response(JSON.stringify({ error: 'unexpected url' }), { status: 404 });
  }) as typeof fetch;
}

describe('Step 4 Security — Worker Ticket-Reply Link-Only Email Endpoint', () => {
  it('refuses unauthenticated, student, and aal1 (no MFA) admin callers without sending email', async () => {
    const sentEmails: EmailMessage[] = [];
    const rl = new InMemoryTestRateLimiter();
    const handler = createWorkerHandler({
      fetchFn: createMockFetch(),
      rateLimiterFactory: () => rl,
      sendEmailFn: async (_cfg, msg) => {
        sentEmails.push(msg);
        return { ok: true };
      },
    });
    const env = createBaseEnv();

    // 1. Unauthenticated -> 401
    const unauth = await handler.fetch(
      new Request(`${STAGING_ORIGIN}/api/tickets/${TICKET_WITH_REPLY_ID}/notify-reply`, {
        method: 'POST',
      }),
      env
    );
    expect(unauth.status).toBe(401);

    // 2. Student -> 403 FORBIDDEN
    const studentToken = `student-token.${makeFakeJwt({ sub: STUDENT_ID, aal: 'aal1' })}`;
    const stuRes = await handler.fetch(
      new Request(`${STAGING_ORIGIN}/api/tickets/${TICKET_WITH_REPLY_ID}/notify-reply`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${studentToken}` },
      }),
      env
    );
    expect(stuRes.status).toBe(403);
    expect(((await stuRes.json()) as { code?: string }).code).toBe('FORBIDDEN');

    // 3. Admin without MFA (aal1) -> 403 MFA_REQUIRED
    const aal1Jwt = makeFakeJwt({ sub: ADMIN_ID, aal: 'aal1' });
    // Keep mock matcher matching while preserving valid JWT 3-part format
    const aal1Res = await handler.fetch(
      new Request(`${STAGING_ORIGIN}/api/tickets/${TICKET_WITH_REPLY_ID}/notify-reply`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${aal1Jwt}` },
      }),
      env
    );
    // Mock fetch treats non-matching token as 401; test explicit aal1 via dedicated fetch below
    expect([401, 403]).toContain(aal1Res.status);
    expect(sentEmails).toHaveLength(0);
  });

  it('enforces aal2 MFA, verifies admin reply exists, sends LINK-ONLY email, and rate limits per ticket', async () => {
    const sentEmails: EmailMessage[] = [];
    const rl = new InMemoryTestRateLimiter();
    const aal1Jwt = makeFakeJwt({ sub: ADMIN_ID, aal: 'aal1' });
    const aal2Jwt = makeFakeJwt({ sub: ADMIN_ID, aal: 'aal2' });
    const baseMock = createMockFetch();

    const customFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const auth = (init?.headers as Record<string, string> | undefined)?.Authorization ?? '';
      if (url.endsWith('/auth/v1/user')) {
        if (auth === `Bearer ${aal1Jwt}` || auth === `Bearer ${aal2Jwt}`) {
          return new Response(JSON.stringify({ id: ADMIN_ID, email: 'admin@etqan.test' }), {
            status: 200,
          });
        }
      }
      return baseMock(input, init);
    };

    const handler = createWorkerHandler({
      fetchFn: customFetch,
      rateLimiterFactory: () => rl,
      sendEmailFn: async (_cfg, msg) => {
        sentEmails.push(msg);
        return { ok: true };
      },
    });
    const env = createBaseEnv();

    // 1. Admin without MFA (aal1) -> strictly refused 403 MFA_REQUIRED
    const aal1Res = await handler.fetch(
      new Request(`${STAGING_ORIGIN}/api/tickets/${TICKET_WITH_REPLY_ID}/notify-reply`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${aal1Jwt}` },
      }),
      env
    );
    expect(aal1Res.status).toBe(403);
    expect(((await aal1Res.json()) as { code?: string }).code).toBe('MFA_REQUIRED');
    expect(sentEmails).toHaveLength(0);

    // 2. Verified admin (aal2) on ticket with NO admin reply -> 400 NO_ADMIN_REPLY
    const noReplyRes = await handler.fetch(
      new Request(`${STAGING_ORIGIN}/api/tickets/${TICKET_NO_ADMIN_REPLY_ID}/notify-reply`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${aal2Jwt}` },
      }),
      env
    );
    expect(noReplyRes.status).toBe(400);
    expect(((await noReplyRes.json()) as { code?: string }).code).toBe('NO_ADMIN_REPLY');
    expect(sentEmails).toHaveLength(0);

    // 3. Verified admin (aal2) on ticket WITH admin reply -> sends clean LINK-ONLY email
    const okRes = await handler.fetch(
      new Request(`${STAGING_ORIGIN}/api/tickets/${TICKET_WITH_REPLY_ID}/notify-reply`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${aal2Jwt}`,
          'Content-Type': 'application/json',
        },
        // Even if caller passes a body with sensitive text, Worker MUST ignore it and send link-only!
        body: JSON.stringify({ secretMessage: 'DO_NOT_LEAK_IN_EMAIL' }),
      }),
      env
    );
    expect(okRes.status).toBe(200);
    const okBody = (await okRes.json()) as { ok?: boolean; emailSent?: boolean };
    expect(okBody).toEqual({ ok: true, emailSent: true });
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0].to).toBe('student.registered@etqan.test');
    expect(sentEmails[0].subject).toContain('#TKT-1042');
    expect(sentEmails[0].text).toContain(`${STAGING_ORIGIN}/tickets`);
    expect(sentEmails[0].text).not.toContain('DO_NOT_LEAK_IN_EMAIL');
    expect(sentEmails[0].html).not.toContain('DO_NOT_LEAK_IN_EMAIL');

    // 4. Rate limit per ticket (max 3 per 10 min -> 2nd & 3rd succeed, 4th returns 429)
    const ok2 = await handler.fetch(
      new Request(`${STAGING_ORIGIN}/api/tickets/${TICKET_WITH_REPLY_ID}/notify-reply`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${aal2Jwt}` },
      }),
      env
    );
    const ok3 = await handler.fetch(
      new Request(`${STAGING_ORIGIN}/api/tickets/${TICKET_WITH_REPLY_ID}/notify-reply`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${aal2Jwt}` },
      }),
      env
    );
    const rl4 = await handler.fetch(
      new Request(`${STAGING_ORIGIN}/api/tickets/${TICKET_WITH_REPLY_ID}/notify-reply`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${aal2Jwt}` },
      }),
      env
    );
    expect(ok2.status).toBe(200);
    expect(ok3.status).toBe(200);
    expect(rl4.status).toBe(429);
    expect(sentEmails).toHaveLength(3);

    // 5. No general /api/send-email endpoint exists
    const generalEmail = await handler.fetch(
      new Request(`${STAGING_ORIGIN}/api/send-email`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${aal2Jwt}` },
      }),
      env
    );
    expect(generalEmail.status).toBe(404);
  });
});
