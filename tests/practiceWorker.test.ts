import { describe, expect, it, vi } from 'vitest';
import { publicDefinitions } from '../config/publicEnv';
import { createWorkerHandler } from '../worker/src';
import { readJsonObject } from '../worker/src/request';
import { InMemoryTestRateLimiter, type WorkerEnv } from '../worker/src/security';

const env: WorkerEnv = {
  ENVIRONMENT: 'staging', APP_ORIGIN: 'https://school.example', SUPABASE_URL: 'https://database.example',
  SUPABASE_SERVICE_ROLE_KEY: 'test-placeholder', ALLOW_LOCALHOST: 'true',
};
const exam = '11111111-1111-4111-8111-111111111111';
const folder = '22222222-2222-4222-8222-222222222222';
const version = '33333333-3333-4333-8333-333333333333';
const blank = '44444444-4444-4444-8444-444444444444';
const match = '55555555-5555-4555-8555-555555555555';
const essay = '66666666-6666-4666-8666-666666666666';
const answers = { [blank]: { type: 'fill_blank', text: 'الإجابة' }, [match]: { type: 'matching', pairs: { a: 'A' } } };
const url = env.APP_ORIGIN + '/api/public/exams/' + exam;

function practice(instant: boolean, includeEssay = false) {
  const questions = [
    { id: blank, question_type: 'fill_blank', raw_points: 2,
      question_keys: { correct_answer: 'answer', accepted_answers: ['الاجابة'] } },
    { id: match, question_type: 'matching', raw_points: 4,
      question_keys: [{ correct_answer: { a: 'A', b: 'B' }, accepted_answers: [] }] },
    ...(includeEssay ? [{ id: essay, question_type: 'essay', raw_points: 2, question_keys: null }] : []),
  ];
  const fetchFn = vi.fn<typeof fetch>(async input => {
    const endpoint = new URL(String(input));
    switch (endpoint.pathname) {
      case '/rest/v1/exams': return Response.json([{ id: exam, folder_id: folder, current_version_id: version,
        is_published: true, allow_guest: true, allow_instant_check: instant, equal_weight: false, total_points: 10 }]);
      case '/rest/v1/folders': return Response.json([{ id: folder, is_archived: false, allow_guest: true }]);
      case '/rest/v1/exam_versions': return Response.json([{ question_ids: questions.map(q => q.id) }]);
      case '/rest/v1/questions': return Response.json(questions.filter(q => endpoint.searchParams.get('id')?.includes(q.id)));
      default: throw new Error('Unexpected data source');
    }
  });
  const limiter = new InMemoryTestRateLimiter();
  const handler = createWorkerHandler({ fetchFn, rateLimiterFactory: () => limiter });
  const send = (data: unknown, path = '/grade') => handler.fetch(new Request(url + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(data),
  }), env);
  return { send, fetchFn };
}

describe('Practice grading contract', () => {
  it('shares normalization and partial marks, returning only practice marks for a batch', async () => {
    const { send } = practice(true);
    expect(await (await send({ answers })).json()).toEqual({ ok: true, grade: { mode: 'details', scores: { [blank]: 2, [match]: 2 } } });
  });

  it('returns just a weighted total for a practice exam without instant feedback', async () => {
    const { send } = practice(false, true);
    const result = await send({ answers });
    expect(await result.json()).toEqual({ ok: true, grade: { mode: 'summary', score: 5, maxScore: 10, hasEssay: true } });
    const skipped = await send({ answers: { [blank]: answers[blank] } });
    expect(await skipped.json()).toEqual({ ok: true, grade: { mode: 'summary', score: 2.5, maxScore: 10, hasEssay: true } });
    expect((await send({ questionId: blank, payload: answers[blank] }, '/check-answer')).status).toBe(403);
  });

  it('distinguishes an invalid shape from a temporary grading failure', async () => {
    const { send, fetchFn } = practice(true);
    expect((await send({ answers: [] })).status).toBe(400);
    expect((await send({ answers: { [match]: { type: 'essay', text: '' } } })).status).toBe(400);
    expect(fetchFn).not.toHaveBeenCalled();
    fetchFn.mockRejectedValueOnce(new Error('offline'));
    const res = await send({ answers });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, code: 'SERVICE_UNAVAILABLE', error: expect.any(String) });
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('uses Cloudflare-compatible redirect: manual (never redirect: error) and rejects 3xx redirects', async () => {
    const { send, fetchFn } = practice(true);
    const res = await send({ answers });
    expect(res.status).toBe(200);
    for (const [, init] of fetchFn.mock.calls) {
      expect(init?.redirect).toBe('manual');
    }
    fetchFn.mockResolvedValueOnce(new Response(null, { status: 302, headers: { Location: 'https://evil.example' } }));
    expect((await send({ answers })).status).toBe(503);
  });

  it('supplies a retry time when the practice batch budget is reached', async () => {
    const { send } = practice(true);
    for (let i = 0; i < 6; i++) expect((await send({ answers })).status).toBe(200);
    const limited = await send({ answers });
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get('Retry-After'))).toBeGreaterThan(0);
  });
});

describe('Application configuration and request contracts', () => {
  it('defines three browser settings and accepts the two supported public formats', () => {
    const common = { VITE_SUPABASE_URL: env.SUPABASE_URL, VITE_TURNSTILE_SITE_KEY: 'site', VITE_API_PROXY_TARGET: 'proxy' };
    for (const value of ['sb_publishable_example', 'header.' + btoa(JSON.stringify({ role: 'anon' })).replace(/=+$/, '') + '.signature']) {
      const defs = publicDefinitions({ ...common, VITE_SUPABASE_ANON_KEY: value }, true);
      expect(Object.keys(defs)).toEqual(['import.meta.env.VITE_SUPABASE_URL', 'import.meta.env.VITE_SUPABASE_ANON_KEY', 'import.meta.env.VITE_TURNSTILE_SITE_KEY']);
    }
    expect(() => publicDefinitions({}, true)).toThrow();
    expect(() => publicDefinitions({ ...common, VITE_SUPABASE_ANON_KEY: 'invalid' })).toThrow();
  });

  it('applies the size budget to UTF-8 bytes and validates the JSON container', async () => {
    const post = (body: string, type = 'application/json') => new Request(url, {
      method: 'POST', body, headers: { 'Content-Type': type },
    });
    const body = JSON.stringify({ name: 'عربي' });
    const bytes = new TextEncoder().encode(body).length;
    await expect(readJsonObject(post(body), bytes)).resolves.toEqual({ name: 'عربي' });
    await expect(readJsonObject(post(body), bytes - 1)).rejects.toMatchObject({ status: 413 });
    await expect(readJsonObject(post(body, 'text/plain'), bytes)).rejects.toMatchObject({ status: 415 });
    await expect(readJsonObject(post('[]'), bytes)).rejects.toMatchObject({ status: 400 });
  });

  it('serves a minimal health check and applies the response policy on a recovery page', async () => {
    const worker = createWorkerHandler();
    const health = await worker.fetch(new Request(env.APP_ORIGIN + '/api/health'), env);
    expect(await health.json()).toEqual({ ok: true });
    const page = await worker.fetch(new Request(env.APP_ORIGIN + '/reset-password'), {
      ...env, ASSETS: { fetch: async () => new Response('<html></html>') },
    });
    expect(page.headers.get('Referrer-Policy')).toBe('no-referrer');
    expect(page.headers.get('Cache-Control')).toBe('no-store');
    expect(page.headers.get('Content-Security-Policy')?.split('; ').find(v => v.startsWith('script-src')))
      .toBe("script-src 'self' https://challenges.cloudflare.com");
  });
});
