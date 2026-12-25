import { describe, expect, it } from 'vitest';
import { createWorkerHandler } from '../worker/src/index';
import { InMemoryTestRateLimiter, type WorkerEnv } from '../worker/src/security';
import { sanitizeWorkerSocMetadata } from '../worker/src/soc';

const STAGING_ORIGIN = 'https://etqan-staging.etqan-ao.workers.dev';
const STUDENT_ID = '11111111-1111-4111-8111-111111111111';
const BANNED_STUDENT_ID = '22222222-2222-4222-8222-222222222222';
const ADMIN_ID = '33333333-3333-4333-8333-333333333333';
const BANNED_IP = '198.51.100.99';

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
    ALLOW_LOCALHOST: 'true',
  };
}

describe('Step 6 Security — Worker SOC Ingestion, Edge Ban Enforcement & 3-Day Cron Cleanup', () => {
  it('strips passwords, tokens, and secrets from SOC metadata recursively', () => {
    const clean = sanitizeWorkerSocMetadata({
      exam_id: 'ex-1',
      password: 'plain-password',
      access_token: 'jwt-secret',
      nested: { cookie: 'sid=1', apiKey: 'k', ok: true },
    });
    expect(clean).toEqual({
      exam_id: 'ex-1',
      nested: { ok: true },
    });
  });

  it('enforces trusted CF-Connecting-IP, rejects spoofed admin_action, enforces IP & user bans, prevents self-ban, and runs Cron cleanup', async () => {
    const studentJwt = makeFakeJwt({ sub: STUDENT_ID, aal: 'aal1' });
    const bannedStudentJwt = makeFakeJwt({ sub: BANNED_STUDENT_ID, aal: 'aal1' });
    const adminAal1Jwt = makeFakeJwt({ sub: ADMIN_ID, aal: 'aal1' });
    const adminAal2Jwt = makeFakeJwt({ sub: ADMIN_ID, aal: 'aal2' });

    const ingestedPayloads: Array<Record<string, unknown>> = [];
    const authBanCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
    let cleanupCalledCount = 0;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const auth = (init?.headers as Record<string, string> | undefined)?.Authorization ?? '';
      const rawBody = typeof init?.body === 'string' ? init.body : '';

      if (url.endsWith('/rest/v1/rpc/soc_check_ban')) {
        const body = JSON.parse(rawBody) as { p_user_id?: string | null; p_ip?: string | null };
        if (body.p_ip === BANNED_IP) {
          return new Response(JSON.stringify({ banned: true, target_type: 'ip', reason: 'Flooding' }), {
            status: 200,
          });
        }
        if (body.p_user_id === BANNED_STUDENT_ID) {
          return new Response(JSON.stringify({ banned: true, target_type: 'user', reason: 'Abuse' }), {
            status: 200,
          });
        }
        return new Response(JSON.stringify({ banned: false }), { status: 200 });
      }

      if (url.endsWith('/rest/v1/rpc/soc_ingest_event')) {
        const body = JSON.parse(rawBody) as Record<string, unknown>;
        ingestedPayloads.push(body);
        return new Response(JSON.stringify({ ok: true, event_id: 'ev-123' }), { status: 200 });
      }

      if (url.endsWith('/rest/v1/rpc/soc_cleanup_old_records')) {
        cleanupCalledCount += 1;
        return new Response(
          JSON.stringify({ ok: true, deleted_normal_events: 4, deleted_critical_events: 1 }),
          { status: 200 }
        );
      }

      if (url.endsWith('/auth/v1/user')) {
        if (auth === `Bearer ${studentJwt}`) {
          return new Response(JSON.stringify({ id: STUDENT_ID, email: 'stu@etqan.test' }), { status: 200 });
        }
        if (auth === `Bearer ${bannedStudentJwt}`) {
          return new Response(JSON.stringify({ id: BANNED_STUDENT_ID, email: 'bad@etqan.test' }), {
            status: 200,
          });
        }
        if (auth === `Bearer ${adminAal1Jwt}` || auth === `Bearer ${adminAal2Jwt}`) {
          return new Response(JSON.stringify({ id: ADMIN_ID, email: 'admin@etqan.test' }), { status: 200 });
        }
        return new Response(JSON.stringify({ error: 'invalid' }), { status: 401 });
      }

      if (url.includes('/rest/v1/user_roles')) {
        if (url.includes(ADMIN_ID)) {
          return new Response(JSON.stringify([{ role: 'admin' }]), { status: 200 });
        }
        return new Response(JSON.stringify([{ role: 'student' }]), { status: 200 });
      }

      if (url.includes('/auth/v1/admin/users/') && init?.method === 'PUT') {
        authBanCalls.push({ url, body: JSON.parse(rawBody) as Record<string, unknown> });
        return new Response(JSON.stringify({ id: STUDENT_ID }), { status: 200 });
      }

      return new Response(JSON.stringify({ error: 'not found' }), { status: 404 });
    };

    const rl = new InMemoryTestRateLimiter();
    const worker = createWorkerHandler({
      fetchFn: mockFetch,
      rateLimiterFactory: () => rl,
    });
    const env = createBaseEnv();

    // 1. Banned IP is blocked at the edge BEFORE reaching any handler
    const bannedIpRes = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/soc/events`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': BANNED_IP,
        },
        body: JSON.stringify({ action: 'exam_start', result: 'success', summary: 'test' }),
      }),
      env
    );
    expect(bannedIpRes.status).toBe(403);
    expect(((await bannedIpRes.json()) as { code?: string }).code).toBe('BANNED');

    // 2. Banned student is blocked even from a clean IP
    const bannedUserRes = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/soc/events`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${bannedStudentJwt}`,
          'CF-Connecting-IP': '198.51.100.12',
        },
        body: JSON.stringify({ action: 'exam_start', result: 'success', summary: 'test' }),
      }),
      env
    );
    expect(bannedUserRes.status).toBe(403);
    expect(((await bannedUserRes.json()) as { code?: string }).code).toBe('BANNED');

    // 3. Client cannot spoof `admin_action`
    const spoofAdminAction = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/soc/events`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${studentJwt}`,
          'CF-Connecting-IP': '198.51.100.15',
        },
        body: JSON.stringify({ action: 'admin_action', result: 'success', summary: 'spoofed' }),
      }),
      env
    );
    expect(spoofAdminAction.status).toBe(400);

    // 4. Legitimate client telemetry uses trusted CF-Connecting-IP & verified JWT user_id, stripping secrets
    const validIngest = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/soc/events`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${studentJwt}`,
          'CF-Connecting-IP': '198.51.100.44',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/130.0',
        },
        body: JSON.stringify({
          action: 'exam_start',
          result: 'success',
          summary: 'بدء اختبار',
          metadata: { exam_id: 'ex-99', password: 'NEVER_STORE_ME' },
        }),
      }),
      env
    );
    expect(validIngest.status).toBe(201);
    expect(ingestedPayloads).toHaveLength(1);
    expect(ingestedPayloads[0].p_user_id).toBe(STUDENT_ID);
    expect(ingestedPayloads[0].p_actor_email).toBe('stu@etqan.test');
    expect(ingestedPayloads[0].p_ip_address).toBe('198.51.100.44');
    expect(ingestedPayloads[0].p_device_info).toBe('Chrome · Windows');
    expect(ingestedPayloads[0].p_metadata).toEqual({ exam_id: 'ex-99' });

    const failedLogin = await worker.fetch(new Request(STAGING_ORIGIN + '/api/soc/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.54' },
      body: JSON.stringify({ action: 'login_failure', result: 'failure', summary: 'تعذر تسجيل الدخول',
        actor_email: 'unverified@example.test' }),
    }), env);
    expect(failedLogin.status).toBe(201);
    expect(ingestedPayloads[1]).toMatchObject({ p_actor_email: null, p_user_id: null, p_ip_address: '198.51.100.54' });

    // 4b. L1 Hardening checks:
    // - Anonymous non-login_failure action -> 401 UNAUTHORIZED
    const unauthExamSubmit = await worker.fetch(new Request(STAGING_ORIGIN + '/api/soc/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.55' },
      body: JSON.stringify({ action: 'exam_submit', result: 'success', summary: 'forged' }),
    }), env);
    expect(unauthExamSubmit.status).toBe(401);

    // - Forged Bearer token -> 401 INVALID_SESSION (NEVER silently ignored!)
    const forgedJwt = await worker.fetch(new Request(STAGING_ORIGIN + '/api/soc/events', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer forged.jwt.token',
        'CF-Connecting-IP': '198.51.100.56',
      },
      body: JSON.stringify({ action: 'login_failure', result: 'failure', summary: 'forged token' }),
    }), env);
    expect(forgedJwt.status).toBe(401);

    // - Invalid severity enum -> 400 INVALID_SEVERITY
    const badSeverity = await worker.fetch(new Request(STAGING_ORIGIN + '/api/soc/events', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentJwt}`,
        'CF-Connecting-IP': '198.51.100.57',
      },
      body: JSON.stringify({
        action: 'exam_submit',
        result: 'success',
        severity: 'totally-made-up',
        summary: 'valid summary',
      }),
    }), env);
    expect(badSeverity.status).toBe(400);

    // - Oversized summary (>300 chars) -> 400 INVALID_SUMMARY
    const longSummary = await worker.fetch(new Request(STAGING_ORIGIN + '/api/soc/events', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentJwt}`,
        'CF-Connecting-IP': '198.51.100.58',
      },
      body: JSON.stringify({
        action: 'exam_submit',
        result: 'success',
        summary: 'a'.repeat(301),
      }),
    }), env);
    expect(longSummary.status).toBe(400);

    // - Oversized metadata (>2 KB) -> 400 INVALID_METADATA
    const hugeMeta = await worker.fetch(new Request(STAGING_ORIGIN + '/api/soc/events', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentJwt}`,
        'CF-Connecting-IP': '198.51.100.59',
      },
      body: JSON.stringify({
        action: 'exam_submit',
        result: 'success',
        summary: 'valid',
        metadata: { big: 'x'.repeat(2100) },
      }),
    }), env);
    expect(hugeMeta.status).toBe(400);

    // - Authenticated actor_email spoofing ignored: always uses verified JWT email
    const spoofEmail = await worker.fetch(new Request(STAGING_ORIGIN + '/api/soc/events', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentJwt}`,
        'CF-Connecting-IP': '198.51.100.60',
      },
      body: JSON.stringify({
        action: 'exam_submit',
        result: 'success',
        summary: 'test\r\nnewline\tstripped',
        actor_email: 'student2@test.com',
      }),
    }), env);
    expect(spoofEmail.status).toBe(201);
    expect(ingestedPayloads[2]).toMatchObject({
      p_actor_email: 'stu@etqan.test',
      p_summary: 'test newline stripped',
    });

    // 5. Auth-ban endpoint: refuses student, refuses aal1 admin, refuses self-ban, allows aal2 admin on student
    const stuBanCall = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/soc/users/${BANNED_STUDENT_ID}/auth-ban`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${studentJwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ banDuration: '24h' }),
      }),
      env
    );
    expect(stuBanCall.status).toBe(403);

    const aal1BanCall = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/soc/users/${STUDENT_ID}/auth-ban`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminAal1Jwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ banDuration: '24h' }),
      }),
      env
    );
    expect(aal1BanCall.status).toBe(403);
    expect(((await aal1BanCall.json()) as { code?: string }).code).toBe('MFA_REQUIRED');

    const selfBanCall = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/soc/users/${ADMIN_ID}/auth-ban`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminAal2Jwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ banDuration: '24h' }),
      }),
      env
    );
    expect(selfBanCall.status).toBe(403);
    expect(((await selfBanCall.json()) as { code?: string }).code).toBe('SELF_ACTION_FORBIDDEN');

    const validBanCall = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/soc/users/${STUDENT_ID}/auth-ban`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminAal2Jwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ banDuration: '24h' }),
      }),
      env
    );
    expect(validBanCall.status).toBe(200);
    expect(authBanCalls).toHaveLength(1);
    expect(authBanCalls[0].body).toEqual({ ban_duration: '24h' });

    // 6. Scheduled 3-day Cron trigger executes `soc_cleanup_old_records`
    await worker.scheduled({ cron: '0 3 */3 * *' }, env);
    expect(cleanupCalledCount).toBe(1);
  });
});
