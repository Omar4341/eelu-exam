import { afterEach, describe, expect, it, vi } from 'vitest';
import { examService } from '../src/services/examService';
import { socService } from '../src/services/socService';

const db = vi.hoisted(() => ({
  from: vi.fn(),
  auth: { getSession: vi.fn(async () => ({ data: { session: null } })) },
}));
vi.mock('../src/lib/supabase', () => ({ isSupabaseConfigured: true, supabase: db }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('Remote client contracts', () => {
  it.each(['admin_action', 'data_export'] as const)('reports %s as server-only without a client write', async action => {
    const send = vi.fn();
    vi.stubGlobal('fetch', send);
    const result = await socService.recordEvent({ action, result: 'success', summary: 'test' });
    expect(result).toEqual({ ok: false, error: 'This action is server-only and cannot be recorded from the client.' });
    expect(send).not.toHaveBeenCalled();
    expect(db.auth.getSession).not.toHaveBeenCalled();
  });

  it('leaves telemetry identity to the Worker', async () => {
    const send = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ ok: true }, { status: 201 }));
    vi.stubGlobal('fetch', send);
    const result = await socService.recordEvent({ action: 'login_failure', result: 'failure', summary: 'test',
      actor_email: 'unverified@example.test', user_id: 'local-user' });
    expect(result.ok).toBe(true);
    expect(send.mock.calls[0][0]).toBe('/api/soc/events');
    const event = JSON.parse(String(send.mock.calls[0][1].body));
    expect(event).not.toHaveProperty('actor_email');
    expect(event).not.toHaveProperty('user_id');
  });

  it('keeps only the guest verdict during a rolling Worker upgrade and rejects a missing verdict', async () => {
    const send = vi.fn().mockResolvedValueOnce(Response.json({ ok: true,
      feedback: { isCorrect: false, correctAnswer: 'fixture', explanation: 'fixture' },
    })).mockResolvedValueOnce(Response.json({ ok: true, feedback: {} }));
    vi.stubGlobal('fetch', send);
    const check = () => examService.checkGuestAnswerRemote('exam', 'q1', { type: 'fill_blank', text: 'answer' });
    expect(await check()).toEqual({ ok: true, feedback: { isCorrect: false } });
    expect((await check()).ok).toBe(false);
  });

  it('reads an assignment in bounded pages and discards the full result if a page is incomplete', async () => {
    const ids = Array.from({ length: 124 }, (_, i) => 'question-' + i);
    const pages: string[][] = [];
    let truncate = false;
    const reader = {
      select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(),
      in: vi.fn((_column: string, page: string[]) => {
        pages.push(page);
        const data = page.map(id => ({ id, exam_id: 'exam', question_type: 'true_false', raw_points: 1 }));
        if (truncate && page.length < 60) data.pop();
        return { abortSignal: async () => ({ data, error: null }) };
      }),
    };
    db.from.mockReturnValue(reader);
    const rows = await examService.fetchAttemptQuestionsRemote('exam', ids);
    expect(rows?.map(row => row.id)).toEqual(ids);
    expect(pages.map(p => p.length)).toEqual([60, 60, 4]);
    expect(reader.eq).toHaveBeenCalledWith('exam_id', 'exam');
    expect(reader.is).toHaveBeenCalledWith('archived_at', null);
    expect(db.from).toHaveBeenCalledWith('questions');
    truncate = true;
    expect(await examService.fetchAttemptQuestionsRemote('exam', ids)).toBeNull();
  });
});
