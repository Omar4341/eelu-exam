import { isRecord } from '../../src/lib/examPayload';

export class RequestError extends Error {
  constructor(readonly status: 400 | 413 | 415) {
    super('Invalid request body');
  }
}

/** Enforce a byte budget even for streamed bodies without a Content-Length. */
export async function readJsonObject(request: Request, maxBytes: number): Promise<Record<string, unknown>> {
  const mediaType = request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  if (mediaType !== 'application/json') throw new RequestError(415);
  if (Number(request.headers.get('Content-Length')) > maxBytes) throw new RequestError(413);
  if (!request.body) throw new RequestError(400);
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let body = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        void reader.cancel().catch(() => undefined);
        throw new RequestError(413);
      }
      body += decoder.decode(value, { stream: true });
    }
    const parsed: unknown = JSON.parse(body + decoder.decode());
    if (!isRecord(parsed)) throw new RequestError(400);
    return parsed;
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError(400);
  } finally {
    reader.releaseLock();
  }
}
