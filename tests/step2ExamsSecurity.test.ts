import { describe, expect, it } from 'vitest';
import { safeHttpsUrl, safeMediaPreviewUrl, safeYouTubeEmbedUrl } from '../src/lib/safeUrl';
import { createWorkerHandler } from '../worker/src/index';
import { InMemoryTestRateLimiter, type WorkerEnv } from '../worker/src/security';

const STAGING_ENV: WorkerEnv = {
  ENVIRONMENT: 'staging',
  APP_ORIGIN: 'https://etqan-staging.example-user.workers.dev',
  SUPABASE_URL: 'https://stagingprojref.supabase.co',
  SUPABASE_ANON_KEY: 'public-anon-key',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-secret',
  RATE_LIMIT_PEPPER: 'test-pepper',
  ALLOW_LOCALHOST: 'true',
};

const EXAM_PUBLIC_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const EXAM_PRIVATE_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const FOLDER_PUBLIC_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const FOLDER_PRIVATE_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const QUESTION_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

describe('Step 2 Security — URL Allowlists (Audit H5)', () => {
  it('safeHttpsUrl allows ONLY https:// and blocks javascript:, data:, vbscript:, http://', () => {
    expect(safeHttpsUrl('https://etqan.app/slides.pdf')).toBe('https://etqan.app/slides.pdf');
    expect(safeHttpsUrl('javascript:alert(1)')).toBeNull();
    expect(safeHttpsUrl('JAVASCRIPT:alert(document.cookie)')).toBeNull();
    expect(safeHttpsUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(safeHttpsUrl('vbscript:msgbox(1)')).toBeNull();
    expect(safeHttpsUrl('http://insecure.example.com/file.pdf')).toBeNull();
  });

  it('safeYouTubeEmbedUrl normalizes valid YouTube links to youtube-nocookie and blocks all other domains', () => {
    expect(safeYouTubeEmbedUrl('https://youtu.be/dQw4w9WgXcQ')).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'
    );
    expect(safeYouTubeEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42')).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'
    );
    expect(safeYouTubeEmbedUrl('https://evil.com/embed/dQw4w9WgXcQ')).toBeNull();
    expect(safeYouTubeEmbedUrl('javascript:alert(1)')).toBeNull();
    expect(safeYouTubeEmbedUrl('data:text/html,<iframe src=x>')).toBeNull();
  });

  it('safeMediaPreviewUrl blocks SVG data URLs, HTML data URLs, and protocol-relative URLs', () => {
    expect(safeMediaPreviewUrl('/admin-mascot.png')).toBe('/admin-mascot.png');
    expect(safeMediaPreviewUrl('https://cdn.example.com/cover.png')).toBe(
      'https://cdn.example.com/cover.png'
    );
    expect(safeMediaPreviewUrl('blob:https://app.example/1234-5678')).toBe(
      'blob:https://app.example/1234-5678'
    );
    expect(safeMediaPreviewUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(
      'data:image/png;base64,iVBORw0KGgo='
    );
    expect(safeMediaPreviewUrl('data:image/svg+xml;base64,PHN2Zy8+')).toBeNull();
    expect(safeMediaPreviewUrl('data:text/html;base64,PHNjcmlwdD4=')).toBeNull();
    expect(safeMediaPreviewUrl('//evil.com/x.png')).toBeNull();
    expect(safeMediaPreviewUrl('javascript:alert(1)')).toBeNull();
  });
});

describe('Step 2 Security — Worker Guest Check-Answer Route (allow_guest + Rate Limit)', () => {
  it('refuses guests on non-public exams (allow_guest=false) with 403 FORBIDDEN', async () => {
    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes(`/rest/v1/exams?id=eq.${EXAM_PRIVATE_ID}`)) {
        return new Response(
          JSON.stringify([
            {
              id: EXAM_PRIVATE_ID,
              is_published: true,
              allow_guest: false,
              folder_id: FOLDER_PRIVATE_ID,
            },
          ]),
          { status: 200 }
        );
      }
      return new Response('unexpected', { status: 500 });
    };

    const handler = createWorkerHandler({
      fetchFn: fakeFetch,
      rateLimiterFactory: () => new InMemoryTestRateLimiter(),
    });

    const res = await handler.fetch(
      new Request(`${STAGING_ENV.APP_ORIGIN}/api/public/exams/${EXAM_PRIVATE_ID}/check-answer`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '198.51.100.77',
        },
        body: JSON.stringify({
          questionId: QUESTION_ID,
          payload: { type: 'single_choice', optionId: 'a' },
        }),
      }),
      STAGING_ENV
    );

    expect(res.status).toBe(403);
    const body = (await res.json()) as { code?: string };
    expect(body.code).toBe('FORBIDDEN');
  });

  it('grades a single question for allow_guest=true exam, never leaks grading_instructions, and enforces rate limits', async () => {
    const testLimiter = new InMemoryTestRateLimiter();
    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes(`/rest/v1/exams?id=eq.${EXAM_PUBLIC_ID}`)) {
        return new Response(
          JSON.stringify([
            {
              id: EXAM_PUBLIC_ID,
              is_published: true,
              allow_guest: true,
              allow_instant_check: true,
              current_version_id: '10101010-1010-4010-8010-101010101010',
              folder_id: FOLDER_PUBLIC_ID,
            },
          ]),
          { status: 200 }
        );
      }
      if (url.includes(`/rest/v1/folders?id=eq.${FOLDER_PUBLIC_ID}`)) {
        return new Response(JSON.stringify([{ is_archived: false, allow_guest: true }]), {
          status: 200,
        });
      }
      if (url.includes('/rest/v1/exam_versions?id=eq.')) {
        return Response.json([{ question_ids: [QUESTION_ID] }]);
      }
      if (url.includes(`/rest/v1/questions?id=eq.${QUESTION_ID}`)) {
        return new Response(
          JSON.stringify([{ id: QUESTION_ID, question_type: 'fill_blank', raw_points: 1 }]),
          { status: 200 }
        );
      }
      if (url.includes(`/rest/v1/question_keys?question_id=eq.${QUESTION_ID}`)) {
        // Worker select query must NOT select grading_instructions
        expect(url).not.toContain('grading_instructions');
        return new Response(
          JSON.stringify([
            {
              correct_answer: 'extends',
              accepted_answers: ['extends', 'EXTENDS'],
              explanation: 'تُستخدم extends لوراثة الكلاس في Java',
            },
          ]),
          { status: 200 }
        );
      }
      return new Response('unexpected', { status: 500 });
    };

    const handler = createWorkerHandler({
      fetchFn: fakeFetch,
      rateLimiterFactory: () => testLimiter,
    });

    const makeReq = (text: string) =>
      new Request(`${STAGING_ENV.APP_ORIGIN}/api/public/exams/${EXAM_PUBLIC_ID}/check-answer`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '198.51.100.88',
        },
        body: JSON.stringify({
          questionId: QUESTION_ID,
          payload: { type: 'fill_blank', text },
        }),
      });

    const okRes = await handler.fetch(makeReq('EXTENDS'), STAGING_ENV);
    expect(okRes.status).toBe(200);
    const okBody = (await okRes.json()) as {
      ok: boolean;
      feedback: { isCorrect: boolean; correctAnswer: string };
    };
    expect(okBody.ok).toBe(true);
    expect(okBody.feedback.isCorrect).toBe(true);
    expect(okBody.feedback.correctAnswer).toBe('extends');

    const wrongRes = await handler.fetch(makeReq('implements'), STAGING_ENV);
    expect(wrongRes.status).toBe(200);
    const wrongBody = (await wrongRes.json()) as {
      ok: boolean;
      feedback: { isCorrect: boolean };
    };
    expect(wrongBody.feedback.isCorrect).toBe(false);

    // Exhaust the 40 req/min guest limit -> 41st returns 429
    for (let i = 0; i < 38; i += 1) {
      await handler.fetch(makeReq('extends'), STAGING_ENV);
    }
    const limited = await handler.fetch(makeReq('extends'), STAGING_ENV);
    expect(limited.status).toBe(429);
  });
});
