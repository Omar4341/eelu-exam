import { describe, expect, it } from 'vitest';
import { detectValidatedFileType } from '../worker/src/files';
import { createWorkerHandler } from '../worker/src/index';
import {
  InMemoryTestRateLimiter,
  type R2BucketLike,
  type R2ObjectBodyLike,
  type WorkerEnv,
} from '../worker/src/security';

const STAGING_ORIGIN = 'https://etqan-staging.etqan-ao.workers.dev';
const STUDENT_A_ID = '11111111-1111-4111-8111-111111111111';
const STUDENT_B_ID = '22222222-2222-4222-8222-222222222222';
const ADMIN_ID = '33333333-3333-4333-8333-333333333333';

function makeFakeJwt(claims: Record<string, unknown>): string {
  const b64 = (obj: unknown) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(claims)}.sig`;
}

function makePngBytes(): Uint8Array {
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  ]);
}

function makeJpegBytes(): Uint8Array {
  return new Uint8Array([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46,
    0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
  ]);
}

function makeWebpBytes(): Uint8Array {
  return new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00,
    0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
  ]);
}

function makePdfBytes(): Uint8Array {
  return new TextEncoder().encode('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n');
}

class MemoryR2Bucket implements R2BucketLike {
  public objects = new Map<string, { bytes: Uint8Array; contentType?: string }>();

  async put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | ReadableStream | string | Blob,
    options?: { httpMetadata?: { contentType?: string } }
  ): Promise<void> {
    let bytes: Uint8Array;
    if (value instanceof Uint8Array) {
      bytes = value;
    } else if (ArrayBuffer.isView(value)) {
      bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    } else if (value instanceof ArrayBuffer) {
      bytes = new Uint8Array(value);
    } else if (typeof value === 'string') {
      bytes = new TextEncoder().encode(value);
    } else {
      bytes = new Uint8Array(await (value as Blob).arrayBuffer());
    }
    this.objects.set(key, { bytes, contentType: options?.httpMetadata?.contentType });
  }

  async get(key: string): Promise<R2ObjectBodyLike | null> {
    const entry = this.objects.get(key);
    if (!entry) return null;
    const copy = new Uint8Array(entry.bytes);
    return {
      size: copy.byteLength,
      body: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(copy);
          controller.close();
        },
      }),
    };
  }

  async delete(key: string): Promise<void> {
    this.objects.delete(key);
  }
}

describe('Step 3 Security — Magic Bytes, Private R2 & Ownership Enforcement', () => {
  it('validates real PNG, JPEG, WebP, and PDF magic bytes and rejects disguised SVG/HTML', () => {
    expect(detectValidatedFileType(makePngBytes(), ['image/png'])).toEqual({
      ok: true,
      mime: 'image/png',
      ext: 'png',
    });
    expect(detectValidatedFileType(makeJpegBytes(), ['image/jpeg'])).toEqual({
      ok: true,
      mime: 'image/jpeg',
      ext: 'jpg',
    });
    expect(detectValidatedFileType(makeWebpBytes(), ['image/webp'])).toEqual({
      ok: true,
      mime: 'image/webp',
      ext: 'webp',
    });
    expect(detectValidatedFileType(makePdfBytes(), ['application/pdf'])).toEqual({
      ok: true,
      mime: 'application/pdf',
      ext: 'pdf',
    });

    const disguisedSvg = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
    );
    const svgCheck = detectValidatedFileType(disguisedSvg, ['image/png', 'image/jpeg']);
    expect(svgCheck.ok).toBe(false);
    if (!svgCheck.ok) expect(svgCheck.code).toBe('FORBIDDEN_FILE_TYPE');

    const disguisedHtml = new TextEncoder().encode('<!DOCTYPE html><html><script>xss()</script></html>');
    const htmlCheck = detectValidatedFileType(disguisedHtml, ['application/pdf']);
    expect(htmlCheck.ok).toBe(false);

    // Real PDF rejected when only images are allowed
    const pdfInImg = detectValidatedFileType(makePdfBytes(), ['image/png', 'image/jpeg']);
    expect(pdfInImg.ok).toBe(false);
    if (!pdfInImg.ok) expect(pdfInImg.code).toBe('DISALLOWED_FOR_PURPOSE');
  });

  it('rejects disguised SVG uploads, blocks students from admin uploads, and enforces download ownership', async () => {
    const bucket = new MemoryR2Bucket();
    const assetsDb = new Map<string, Record<string, unknown>>();

    const studentAToken = makeFakeJwt({ sub: STUDENT_A_ID, aal: 'aal1' });
    const studentBToken = makeFakeJwt({ sub: STUDENT_B_ID, aal: 'aal1' });
    const adminAal1Token = makeFakeJwt({ sub: ADMIN_ID, aal: 'aal1' });
    const adminAal2Token = makeFakeJwt({ sub: ADMIN_ID, aal: 'aal2' });

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const auth = (init?.headers as Record<string, string> | undefined)?.Authorization ?? '';

      if (url.endsWith('/auth/v1/user')) {
        if (auth === `Bearer ${studentAToken}`) {
          return new Response(JSON.stringify({ id: STUDENT_A_ID, email: 'a@etqan.app' }), { status: 200 });
        }
        if (auth === `Bearer ${studentBToken}`) {
          return new Response(JSON.stringify({ id: STUDENT_B_ID, email: 'b@etqan.app' }), { status: 200 });
        }
        if (auth === `Bearer ${adminAal1Token}` || auth === `Bearer ${adminAal2Token}`) {
          return new Response(JSON.stringify({ id: ADMIN_ID, email: 'admin@etqan.app' }), { status: 200 });
        }
        return new Response('Unauthorized', { status: 401 });
      }

      if (url.includes('/rest/v1/user_roles?')) {
        const isAdmin = url.includes(ADMIN_ID);
        return new Response(JSON.stringify([{ role: isAdmin ? 'admin' : 'student' }]), { status: 200 });
      }

      if (url.endsWith('/rest/v1/file_assets') && init?.method === 'POST') {
        const row = JSON.parse(String(init.body)) as Record<string, unknown>;
        assetsDb.set(String(row.id), row);
        return new Response(JSON.stringify([row]), { status: 201 });
      }

      if (url.includes('/rest/v1/file_assets?id=eq.')) {
        const m = /id=eq\.([^&]+)/.exec(url);
        const id = m ? decodeURIComponent(m[1]) : '';
        const row = assetsDb.get(id);
        return new Response(JSON.stringify(row ? [row] : []), { status: 200 });
      }

      return new Response('[]', { status: 200 });
    };

    const env: WorkerEnv = {
      ENVIRONMENT: 'staging',
      APP_ORIGIN: STAGING_ORIGIN,
      SUPABASE_URL: 'https://staging-ref.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'test-service-role',
      RATE_LIMIT_PEPPER: 'test-pepper',
      ALLOW_LOCALHOST: 'true',
      FILES_BUCKET: bucket,
    };

    const rl = new InMemoryTestRateLimiter();
    const worker = createWorkerHandler({
      fetchFn: mockFetch,
      rateLimiterFactory: () => rl,
    });

    // 1. Disguised SVG named "fake.png" with image/png Content-Type -> REJECTED 415 and NEVER stored in R2
    const svgForm = new FormData();
    svgForm.set('purpose', 'essay_attachment');
    svgForm.set(
      'file',
      new File(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], 'fake.png', {
        type: 'image/png',
      })
    );
    const svgRes = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/files/upload`, {
        method: 'POST',
        headers: { Origin: STAGING_ORIGIN, Authorization: `Bearer ${studentAToken}` },
        body: svgForm,
      }),
      env
    );
    expect(svgRes.status).toBe(415);
    expect(bucket.objects.size).toBe(0);

    // 2. Student CANNOT upload admin-only folder_cover -> REFUSED 403
    const stuCoverForm = new FormData();
    stuCoverForm.set('purpose', 'folder_cover');
    stuCoverForm.set('file', new File([makePngBytes()], 'cover.png', { type: 'image/png' }));
    const stuCoverRes = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/files/upload`, {
        method: 'POST',
        headers: { Origin: STAGING_ORIGIN, Authorization: `Bearer ${studentAToken}` },
        body: stuCoverForm,
      }),
      env
    );
    expect(stuCoverRes.status).toBe(403);
    expect(bucket.objects.size).toBe(0);

    // 3. Admin WITHOUT MFA (aal1) CANNOT upload admin-only folder_cover -> REFUSED 403 MFA_REQUIRED
    const aal1CoverForm = new FormData();
    aal1CoverForm.set('purpose', 'folder_cover');
    aal1CoverForm.set('file', new File([makePngBytes()], 'cover.png', { type: 'image/png' }));
    const aal1Res = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/files/upload`, {
        method: 'POST',
        headers: { Origin: STAGING_ORIGIN, Authorization: `Bearer ${adminAal1Token}` },
        body: aal1CoverForm,
      }),
      env
    );
    expect(aal1Res.status).toBe(403);
    expect(bucket.objects.size).toBe(0);

    // 4. Student A uploads a real PNG essay_attachment -> 201 stored in R2 & file_assets
    const okForm = new FormData();
    okForm.set('purpose', 'essay_attachment');
    okForm.set('file', new File([makePngBytes()], 'solution.png', { type: 'image/png' }));
    const okRes = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/files/upload`, {
        method: 'POST',
        headers: { Origin: STAGING_ORIGIN, Authorization: `Bearer ${studentAToken}` },
        body: okForm,
      }),
      env
    );
    expect(okRes.status).toBe(201);
    const okJson = (await okRes.json()) as { ok: boolean; file: { id: string; url: string } };
    expect(okJson.ok).toBe(true);
    expect(okJson.file.url).toBe(`/api/files/${okJson.file.id}`);
    expect(bucket.objects.size).toBe(1);

    // 5. Student A can download their own file with strict sandbox CSP + nosniff
    const ownDl = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/files/${okJson.file.id}`, {
        method: 'GET',
        headers: { Origin: STAGING_ORIGIN, Authorization: `Bearer ${studentAToken}` },
      }),
      env
    );
    expect(ownDl.status).toBe(200);
    expect(ownDl.headers.get('Content-Type')).toBe('image/png');
    expect(ownDl.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(ownDl.headers.get('Content-Security-Policy')).toContain('sandbox');

    // 6. Student B is REFUSED (403) trying to access Student A's essay attachment!
    const crossDl = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/files/${okJson.file.id}`, {
        method: 'GET',
        headers: { Origin: STAGING_ORIGIN, Authorization: `Bearer ${studentBToken}` },
      }),
      env
    );
    expect(crossDl.status).toBe(403);

    // 7. Unauthenticated Guest is REFUSED (401) trying to access Student A's essay attachment!
    const guestDl = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/files/${okJson.file.id}`, {
        method: 'GET',
        headers: { Origin: STAGING_ORIGIN },
      }),
      env
    );
    expect(guestDl.status).toBe(401);

    // 8. Verified Admin (aal2) CAN view Student A's essay attachment (for grading) -> 200
    const adminDl = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/files/${okJson.file.id}`, {
        method: 'GET',
        headers: { Origin: STAGING_ORIGIN, Authorization: `Bearer ${adminAal2Token}` },
      }),
      env
    );
    expect(adminDl.status).toBe(200);
  });
});
