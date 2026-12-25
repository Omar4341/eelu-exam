import { describe, expect, it, vi } from 'vitest';
import { createWorkerHandler } from '../worker/src';
import { InMemoryTestRateLimiter, type WorkerEnv } from '../worker/src/security';

const env: WorkerEnv = {
  ENVIRONMENT: 'staging', APP_ORIGIN: 'https://school.example', SUPABASE_URL: 'https://database.example',
  SUPABASE_SERVICE_ROLE_KEY: 'test-placeholder', GEMINI_API_KEY: 'test-placeholder',
};
const admin = '11111111-1111-4111-8111-111111111111';
const target = '22222222-2222-4222-8222-222222222222';
const authBan = '/api/soc/users/' + target + '/auth-ban';
const token = 'test.' + btoa(JSON.stringify({ sub: admin, aal: 'aal2' })) + '.test';

function setup() {
  const dispatch = vi.fn((url: string) => {
    if (url.endsWith('/soc_ingest_event')) return Response.json({ ok: true });
    if (url.endsWith('/auth/v1/admin/users/' + target)) return Response.json({ id: target });
    return Response.json({ candidates: [{ content: { parts: [{ text: '{"questions":[]}' }] } }] });
  });
  const worker = createWorkerHandler({
    rateLimiterFactory: () => new InMemoryTestRateLimiter(),
    fetchFn: async (input) => {
      const url = String(input);
      if (url.endsWith('/auth/v1/user')) return Response.json({ id: admin });
      if (url.includes('/rest/v1/user_roles?')) return Response.json([{ role: 'admin' }]);
      if (url.endsWith('/soc_check_ban')) return Response.json({ banned: false });
      return dispatch(url);
    },
  });
  const post = (path: string, body: string, type = 'application/json; charset=utf-8') =>
    worker.fetch(new Request(env.APP_ORIGIN + path, {
      method: 'POST', body, headers: { Authorization: 'Bearer ' + token, 'Content-Type': type },
    }), env);
  return { post, dispatch };
}

describe('AI and SOC request bodies', () => {
  it.each([
    ['/api/ai/support-chat', 32], ['/api/ai/translate-question', 24],
    ['/api/ai/extract-questions', 384], ['/api/soc/events', 16], [authBan, 1],
  ] as const)('applies JSON media type, shape and byte limits on %s', async (path, kib) => {
    const { post, dispatch } = setup();
    const oversized = JSON.stringify({ text: 'س'.repeat(kib * 512) });
    for (const [body, type, status] of [
      ['{}', 'text/plain', 415], ['[]', 'application/json', 400], ['{', 'application/json', 400],
      [oversized, 'application/json', 413],
    ] as const) {
      const res = await post(path, body, type);
      expect(res.status).toBe(status);
      expect(await res.json()).toMatchObject({ ok: false, code: 'INVALID_REQUEST' });
    }
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('accepts up to 60,000 Arabic characters in extraction JSON with a charset', async () => {
    const { post } = setup();
    const res = await post('/api/ai/extract-questions', JSON.stringify({ text: 'ن'.repeat(60_000) }));
    expect(res.status).toBe(200);
  });

  it('requires an explicit duration or unban request before changing the account', async () => {
    const { post, dispatch } = setup();
    for (const data of [{}, { banDuration: 'invalid' }, { banDuration: 24 }]) {
      expect((await post(authBan, JSON.stringify(data))).status).toBe(400);
    }
    expect(dispatch).not.toHaveBeenCalled();
    expect((await post(authBan, JSON.stringify({ banDuration: 'none' }))).status).toBe(200);
    expect(dispatch).toHaveBeenCalledWith(env.SUPABASE_URL + '/auth/v1/admin/users/' + target);
  });
});
