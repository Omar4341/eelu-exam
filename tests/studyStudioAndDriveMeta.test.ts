import { describe, expect, it } from 'vitest';
import {
  computeStudyStreak,
  formatStudyClock,
  formatStudyMinutesAr,
  getLocalDateKey,
} from '../src/lib/studyTracker';
import { createWorkerHandler } from '../worker/src/index';
import { InMemoryTestRateLimiter, type WorkerEnv } from '../worker/src/security';

const STAGING_ORIGIN = 'https://etqan-staging.etqan-ao.workers.dev';
const STUDENT_ID = '11111111-1111-4111-8111-111111111111';
const ADMIN_ID = '33333333-3333-4333-8333-333333333333';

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

describe('Study Tracker Helpers & Admin Drive Metadata API', () => {
  it('formats study clocks, Arabic durations, and consecutive study streaks accurately', () => {
    expect(formatStudyClock(0)).toBe('00:00');
    expect(formatStudyClock(75)).toBe('01:15');
    expect(formatStudyClock(3665)).toBe('01:01:05');

    expect(formatStudyMinutesAr(0)).toBe('0 دقيقة');
    expect(formatStudyMinutesAr(45)).toBe('أقل من دقيقة');
    expect(formatStudyMinutesAr(60)).toBe('دقيقة واحدة');
    expect(formatStudyMinutesAr(120)).toBe('دقيقتين');
    expect(formatStudyMinutesAr(300)).toBe('5 دقايق');
    expect(formatStudyMinutesAr(1500)).toBe('25 دقيقة');
    expect(formatStudyMinutesAr(4500)).toBe('ساعة و 15 د');

    const base = new Date(2026, 11, 31, 12, 0, 0);
    const d0 = getLocalDateKey(base);
    const d1 = getLocalDateKey(new Date(2026, 11, 30, 12, 0, 0));
    const d2 = getLocalDateKey(new Date(2026, 11, 29, 12, 0, 0));
    const d4 = getLocalDateKey(new Date(2026, 11, 27, 12, 0, 0));

    expect(computeStudyStreak({ [d0]: 120, [d1]: 300, [d2]: 65, [d4]: 500 }, base)).toBe(3);
    // Yesterday active counts even before today starts
    expect(computeStudyStreak({ [d1]: 200, [d2]: 200 }, base)).toBe(2);
    // Under 60 seconds does not count as an active study day
    expect(computeStudyStreak({ [d0]: 30, [d1]: 20 }, base)).toBe(0);
  });

  it('enforces admin + MFA (aal2) authz on /api/admin/drive-meta and extracts size & clean title', async () => {
    const studentJwt = makeFakeJwt({ sub: STUDENT_ID, aal: 'aal1' });
    const adminAal1Jwt = makeFakeJwt({ sub: ADMIN_ID, aal: 'aal1' });
    const adminAal2Jwt = makeFakeJwt({ sub: ADMIN_ID, aal: 'aal2' });

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      const auth = headers.Authorization ?? '';

      if (url.startsWith('https://drive.usercontent.google.com/download?')) {
        return new Response(null, {
          status: 200,
          headers: {
            'Content-Length': String(105 * 1024 * 1024),
            'Content-Type': 'video/mp4',
            'Content-Disposition':
              'attachment; filename="Mathematics_(3)_Amohamedsami_Lec21_20Dec_2026.mp4"',
          },
        });
      }
      if (url.endsWith('/rest/v1/rpc/soc_check_ban')) {
        return new Response(JSON.stringify({ banned: false }), { status: 200 });
      }
      if (url.endsWith('/auth/v1/user')) {
        if (auth === `Bearer ${studentJwt}`) {
          return new Response(JSON.stringify({ id: STUDENT_ID, email: 'stu@etqan.test' }), {
            status: 200,
          });
        }
        if (auth === `Bearer ${adminAal1Jwt}` || auth === `Bearer ${adminAal2Jwt}`) {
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
      return new Response(JSON.stringify({ error: 'unexpected' }), { status: 404 });
    };

    const rl = new InMemoryTestRateLimiter();
    const worker = createWorkerHandler({
      fetchFn: mockFetch,
      rateLimiterFactory: () => rl,
    });
    const env = createBaseEnv();

    // Unauthenticated -> 401
    const unauth = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/admin/drive-meta`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileId: '16Z7FWwqIqZXTYbhiCMZw2h8DT7_uJdr1' }),
      }),
      env
    );
    expect(unauth.status).toBe(401);

    // Student -> 403
    const stu = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/admin/drive-meta`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentJwt}` },
        body: JSON.stringify({ fileId: '16Z7FWwqIqZXTYbhiCMZw2h8DT7_uJdr1' }),
      }),
      env
    );
    expect(stu.status).toBe(403);

    // Admin without MFA -> 403 MFA_REQUIRED
    const aal1 = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/admin/drive-meta`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminAal1Jwt}` },
        body: JSON.stringify({ fileId: '16Z7FWwqIqZXTYbhiCMZw2h8DT7_uJdr1' }),
      }),
      env
    );
    expect(aal1.status).toBe(403);

    // Invalid ID / SSRF attempt -> 400
    const bad = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/admin/drive-meta`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminAal2Jwt}` },
        body: JSON.stringify({ url: 'https://evil.example/file/d/16Z7FWwqIqZXTYbhiCMZw2h8DT7_uJdr1/view' }),
      }),
      env
    );
    expect(bad.status).toBe(400);

    // Admin aal2 + valid Drive ID -> 200 with exact sizeLabel & cleaned title
    const ok = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/admin/drive-meta`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminAal2Jwt}` },
        body: JSON.stringify({
          url: 'https://drive.google.com/file/d/16Z7FWwqIqZXTYbhiCMZw2h8DT7_uJdr1/view?usp=sharing',
        }),
      }),
      env
    );
    expect(ok.status).toBe(200);
    const data = (await ok.json()) as {
      ok?: boolean;
      sizeLabel?: string;
      suggestedTitle?: string;
    };
    expect(data.ok).toBe(true);
    expect(data.sizeLabel).toBe('105 MB');
    expect(data.suggestedTitle).toBe('Mathematics (3) Amohamedsami Lec21 20Dec 2026');
  });

  it('serves non-sensitive locked catalog teasers for guests via /api/public/catalog-teaser', async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('/rest/v1/folders?')) {
        return new Response(
          JSON.stringify([
            {
              id: 'root-y2-locked',
              parent_id: null,
              academic_year_id: 2,
              title: 'Database Systems',
              code: 'CS201',
              icon: 'database',
              allow_guest: false,
            },
            {
              id: 'sub-y2-locked',
              parent_id: 'root-y2-locked',
              academic_year_id: 2,
              title: 'Lectures',
              allow_guest: false,
            },
            {
              id: 'root-y1-open',
              parent_id: null,
              academic_year_id: 1,
              title: 'Math 1',
              allow_guest: true,
            },
          ]),
          { status: 200 }
        );
      }
      if (url.includes('/rest/v1/exams?')) {
        return new Response(
          JSON.stringify([
            { id: 'ex-1', folder_id: 'sub-y2-locked', allow_guest: false },
            { id: 'ex-2', folder_id: 'root-y1-open', allow_guest: false },
          ]),
          { status: 200 }
        );
      }
      if (url.includes('/rest/v1/folder_resources?')) {
        return new Response(
          JSON.stringify([
            { id: 'res-1', folder_id: 'sub-y2-locked', allow_guest: false },
            { id: 'res-2', folder_id: 'root-y1-open', allow_guest: false },
          ]),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({}), { status: 404 });
    };

    const rl = new InMemoryTestRateLimiter();
    const worker = createWorkerHandler({
      fetchFn: mockFetch,
      rateLimiterFactory: () => rl,
    });
    const env = createBaseEnv();

    const resp = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/public/catalog-teaser`, { method: 'GET' }),
      env
    );
    expect(resp.status).toBe(200);
    const body = (await resp.json()) as {
      ok?: boolean;
      years?: Record<string, { totalSubjects: number; totalExams: number; totalResources: number; lockedSubjects: Array<{ title: string; resourcesCount: number; examsCount: number }> }>;
      lockedByFolder?: Record<string, { exams: number; resources: number; subfolders: number }>;
    };
    expect(body.ok).toBe(true);
    expect(body.years?.['2']?.totalSubjects).toBe(1);
    expect(body.years?.['2']?.totalExams).toBe(1);
    expect(body.years?.['2']?.totalResources).toBe(1);
    expect(body.years?.['2']?.lockedSubjects[0]?.title).toBe('Database Systems');
    // Guest-open folder reports hidden member-only items inside it
    expect(body.lockedByFolder?.['root-y1-open']).toEqual({
      subfolders: 0,
      exams: 1,
      resources: 1,
    });
  });
});
