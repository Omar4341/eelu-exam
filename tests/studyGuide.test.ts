import { describe, expect, it } from 'vitest';
import { parseStudyGuideJson } from '../src/services/studyGuideService';
import {
  parseKeyPointVisual,
  parseMarkdownTable,
  tableToMarkdown,
} from '../src/lib/studyGuideFormat';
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
    GEMINI_API_KEY: 'AIzaTestServerOnlySecretKey',
    ALLOW_LOCALHOST: 'true',
  };
}

describe('Chapter Study Guide — JSON Parser & Worker AI Security', () => {
  it('parses valid study guide JSON (including markdown code fences and bare arrays)', () => {
    const fenced = [
      '```json',
      JSON.stringify({
        title: 'ملخص Chapter 1 — Computer Networks',
        overview: 'الشابتر بيشرح أساسيات الشبكات و OSI Model.',
        definitions: [
          {
            term: 'Encapsulation',
            definition: 'Wrapping data with protocol headers as it moves down layers.',
            arabicNote: 'تغليف الـ Data بـ Header في كل Layer',
            tag: 'OSI Model',
            example: 'Adding TCP header to payload',
          },
        ],
        keyPoints: [
          {
            title: 'TCP vs UDP',
            body: 'TCP بيعمل Connection ومضمون، بينما UDP أسرع بدون Connection.',
          },
        ],
      }),
      '```',
    ].join('\n');

    const res = parseStudyGuideJson(fenced);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.title).toContain('Chapter 1');
      expect(res.data.definitions).toHaveLength(1);
      expect(res.data.definitions[0].term).toBe('Encapsulation');
      expect(res.data.definitions[0].arabicNote).toContain('Layer');
      expect(res.data.keyPoints).toHaveLength(1);
    }

    const bareArr = parseStudyGuideJson(
      JSON.stringify([{ term: 'Router', definition: 'Layer 3 device forwarding packets.' }])
    );
    expect(bareArr.ok).toBe(true);
    if (bareArr.ok) {
      expect(bareArr.data.definitions).toHaveLength(1);
      expect(bareArr.data.definitions[0].term).toBe('Router');
    }
  });

  it('rejects malformed or empty study guide JSON gracefully', () => {
    expect(parseStudyGuideJson('').ok).toBe(false);
    expect(parseStudyGuideJson('not-json').ok).toBe(false);
    expect(parseStudyGuideJson('{}').ok).toBe(false);
  });

  it('enforces admin + MFA (aal2) authz on extract-study-guide and refine-definition', async () => {
    const studentJwt = makeFakeJwt({ sub: STUDENT_ID, aal: 'aal1' });
    const adminAal1Jwt = makeFakeJwt({ sub: ADMIN_ID, aal: 'aal1' });
    const adminAal2Jwt = makeFakeJwt({ sub: ADMIN_ID, aal: 'aal2' });

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      const auth = headers.Authorization ?? '';
      const rawBody = typeof init?.body === 'string' ? init.body : '';

      if (url.startsWith('https://generativelanguage.googleapis.com/')) {
        const isRefine = rawBody.includes('A device that forwards packets.');
        const text = isRefine
          ? JSON.stringify({
              term: 'Router',
              definition: 'A Layer 3 networking device that forwards packets between networks.',
              arabicNote: 'الـ Router شغال في Layer 3 وبيوجّه الـ Packets بين شبكات مختلفة',
              example: 'Cisco ISR Router',
              tag: 'Layer 3',
            })
          : JSON.stringify({
              title: 'ملخص Chapter 1',
              overview: 'مقدمة في الشبكات.',
              definitions: [
                {
                  term: 'Switch',
                  definition: 'A Layer 2 device forwarding frames using MAC addresses.',
                  arabicNote: 'الـ Switch شغال في Layer 2 وبيعتمد على MAC Address',
                  tag: 'Layer 2',
                },
              ],
              keyPoints: [{ title: 'Switch vs Hub', body: 'الـ Switch أذكى ومش بيعمل Broadcast عشوائي.' }],
            });

        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text }] } }],
          }),
          { status: 200 }
        );
      }

      if (url.endsWith('/rest/v1/rpc/soc_check_ban')) {
        return new Response(JSON.stringify({ banned: false }), { status: 200 });
      }
      if (url.endsWith('/rest/v1/rpc/soc_ingest_event')) {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (url.endsWith('/auth/v1/user')) {
        if (auth === `Bearer ${studentJwt}`) {
          return new Response(JSON.stringify({ id: STUDENT_ID, email: 'stu@etqan.test' }), { status: 200 });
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

      return new Response(JSON.stringify({ error: 'unexpected' }), { status: 404 });
    };

    const rl = new InMemoryTestRateLimiter();
    const worker = createWorkerHandler({
      fetchFn: mockFetch,
      rateLimiterFactory: () => rl,
    });
    const env = createBaseEnv();

    // Unauthenticated -> 401
    const unauthExtract = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/ai/extract-study-guide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'Router forwards packets at Layer 3.' }),
      }),
      env
    );
    expect(unauthExtract.status).toBe(401);

    const unauthRefine = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/ai/refine-definition`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ term: 'Router', definition: 'L3 device', mode: 'simplify' }),
      }),
      env
    );
    expect(unauthRefine.status).toBe(401);

    // Student -> 403
    const studentExtract = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/ai/extract-study-guide`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${studentJwt}`,
        },
        body: JSON.stringify({ text: 'Router forwards packets at Layer 3.' }),
      }),
      env
    );
    expect(studentExtract.status).toBe(403);

    const studentRefine = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/ai/refine-definition`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${studentJwt}`,
        },
        body: JSON.stringify({ term: 'Router', definition: 'L3 device', mode: 'simplify' }),
      }),
      env
    );
    expect(studentRefine.status).toBe(403);

    // Admin without MFA (aal1) -> 403 MFA_REQUIRED
    const aal1Extract = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/ai/extract-study-guide`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminAal1Jwt}`,
        },
        body: JSON.stringify({ text: 'Router forwards packets at Layer 3.' }),
      }),
      env
    );
    expect(aal1Extract.status).toBe(403);
    expect((await aal1Extract.json() as { code?: string }).code).toBe('MFA_REQUIRED');

    const aal1Refine = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/ai/refine-definition`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminAal1Jwt}`,
        },
        body: JSON.stringify({ term: 'Router', definition: 'L3 device', mode: 'arabic_hook' }),
      }),
      env
    );
    expect(aal1Refine.status).toBe(403);
    expect((await aal1Refine.json() as { code?: string }).code).toBe('MFA_REQUIRED');

    // Admin with MFA (aal2) -> 200 on both endpoints
    const okExtract = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/ai/extract-study-guide`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminAal2Jwt}`,
        },
        body: JSON.stringify({
          chapterTitle: 'Chapter 1',
          text: 'Switch operates at Layer 2 using MAC addresses.',
        }),
      }),
      env
    );
    expect(okExtract.status).toBe(200);
    const extractBody = (await okExtract.json()) as { ok?: boolean; rawJson?: string };
    expect(extractBody.ok).toBe(true);
    expect(extractBody.rawJson).toContain('Switch');

    const okRefine = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/ai/refine-definition`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminAal2Jwt}`,
        },
        body: JSON.stringify({
          term: 'Router',
          definition: 'A device that forwards packets.',
          mode: 'arabic_hook',
        }),
      }),
      env
    );
    expect(okRefine.status).toBe(200);
    const refineBody = (await okRefine.json()) as {
      ok?: boolean;
      item?: { term: string; arabicNote?: string };
    };
    expect(refineBody.ok).toBe(true);
    expect(refineBody.item?.term).toBe('Router');
    expect(refineBody.item?.arabicNote).toContain('Layer 3');
  });

  it('parses structured comparison tables, markdown pipe tables, legacy comparisons, and exam traps', () => {
    const jsonWithTableAndTrap = JSON.stringify({
      title: 'ملخص Chapter 3 — Transport Layer',
      definitions: [{ term: 'Socket', definition: 'Door between application and transport layer.' }],
      keyPoints: [
        {
          title: 'TCP vs UDP',
          kind: 'table',
          badge: 'مهم في الامتحان',
          body: 'مقارنة سريعة بين البروتوكولين',
          table: {
            headers: ['وجه المقارنة', 'TCP', 'UDP'],
            rows: [
              ['Reliability', 'Reliable', 'Unreliable'],
              ['Connection', 'Handshake', 'Connectionless'],
            ],
          },
        },
        {
          title: 'فخاخ الامتحان',
          kind: 'trap',
          body: '- TCP شغال في Transport layer مش Application\n- UDP مفيهوش handshaking',
        },
      ],
    });

    const parsed = parseStudyGuideJson(jsonWithTableAndTrap);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const tableKp = parsed.data.keyPoints[0];
    expect(tableKp.kind).toBe('table');
    expect(tableKp.badge).toBe('مهم في الامتحان');
    expect(tableKp.table?.headers).toEqual(['وجه المقارنة', 'TCP', 'UDP']);
    expect(tableKp.table?.rows).toHaveLength(2);

    const visualTable = parseKeyPointVisual(tableKp);
    expect(visualTable.kind).toBe('table');
    expect(visualTable.table?.rows[0][1]).toBe('Reliable');

    // Roundtrip Markdown pipe table parsing
    const md = tableToMarkdown(tableKp.table!);
    const reparsedMd = parseMarkdownTable(md);
    expect(reparsedMd?.table.headers).toEqual(['وجه المقارنة', 'TCP', 'UDP']);
    expect(reparsedMd?.table.rows).toEqual(tableKp.table?.rows);

    // Legacy "TCP: ... . UDP: ..." auto-upgrades into an academic comparison table
    const legacyVisual = parseKeyPointVisual({
      id: 'legacy-1',
      title: 'TCP vs UDP',
      body: 'TCP: reliable و in-order delivery. UDP: unreliable و unordered delivery.',
    });
    expect(legacyVisual.kind).toBe('table');
    expect(legacyVisual.table?.rows).toHaveLength(2);
    expect(legacyVisual.table?.rows[0][0]).toBe('TCP');
    expect(legacyVisual.table?.rows[1][0]).toBe('UDP');

    // Exam trap visual extraction
    const trapVisual = parseKeyPointVisual(parsed.data.keyPoints[1]);
    expect(trapVisual.kind).toBe('trap');
    expect(trapVisual.bullets).toHaveLength(2);
  });
});
