import type { Attempt, StudentQuestion } from '../types/domain';
import { isRecord, parseDraftPayload, type AnswerDraft } from './examPayload';

// A draft is scoped to the account and the server-issued attempt. Guests never use storage.
type StorageAccess = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'length' | 'key'>;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function cleanOldDrafts(store: StorageAccess, prefix: string, currentKey: string) {
  const cutoff = Date.now() - WEEK_MS;
  for (let i = store.length - 1; i >= 0; i--) {
    const key = store.key(i);
    if (!key || key === currentKey || !key.startsWith(prefix)) continue;
    try {
      const raw = store.getItem(key);
      if (!raw) continue;
      const item: unknown = JSON.parse(raw);
      // Leave older formats without a timestamp and newer edits from other tabs alone.
      if (isRecord(item) && typeof item.savedAt === 'string' && Date.parse(item.savedAt) < cutoff &&
          store.getItem(key) === raw) store.removeItem(key);
    } catch {
      // An unreadable entry should never block the active save.
    }
  }
}

export function examDraft(userId: string | undefined, attemptId: string | null, storage?: StorageAccess) {
  const prefix = 'etqan_draft_v2_' + userId + '_';
  const key = userId && userId !== 'guest' && attemptId ? prefix + attemptId : null;
  let cleanupPending = true;
  const legacyDraft = 'etqan_draft_' + attemptId;
  const legacyIndex = 'etqan_idx_' + attemptId;
  // Never replace or remove a snapshot changed by another tab since our last read/write.
  let lastSnapshot: string | null | undefined;
  let legacySnapshot: string | null = null;
  function save(answers: AnswerDraft, index: number) {
    if (!key) return false;
    try {
      const store = storage ?? localStorage;
      // Scan once per opened attempt, never on every keystroke.
      if (cleanupPending) {
        cleanupPending = false;
        try { cleanOldDrafts(store, prefix, key); } catch { /* Storage enumeration can be disabled. */ }
      }
      if (lastSnapshot !== undefined && store.getItem(key) !== lastSnapshot) return false;
      const serialized = JSON.stringify({ answers, index, savedAt: new Date().toISOString() });
      store.setItem(key, serialized);
      lastSnapshot = serialized;
      return true;
    } catch {
      return false;
    }
  }

  function restore(attempt: Attempt, questions: StudentQuestion[]) {
    const answers: AnswerDraft = {};
    let index = 0;
    let nextSeq = 1;
    let dirty = false;
    if (attempt.userId !== (userId ?? 'guest') || attempt.id !== attemptId || attempt.status !== 'in_progress') {
      return { answers, index, nextSeq, dirty };
    }
    const byId = new Map(questions.map((q) => [q.id, q]));
    for (const id of attempt.questionOrder) {
      const answer = attempt.answers[id];
      if (!answer) continue;
      nextSeq = Math.max(nextSeq, answer.clientSeq + 1);
      answers[id] = { payload: answer.payload, clientSeq: answer.clientSeq };
    }
    if (key) {
      try {
        const store = storage ?? localStorage;
        const raw = store.getItem(key);
        lastSnapshot = raw;
        // Only look up a legacy draft by the exact attempt ID just confirmed for this user.
        legacySnapshot = store.getItem(legacyDraft);
        const persisted: unknown = raw !== null ? JSON.parse(raw) : {
          answers: JSON.parse(legacySnapshot ?? '{}'),
          index: Number(store.getItem(legacyIndex)),
        };
        if (isRecord(persisted) && isRecord(persisted.answers)) {
          if (typeof persisted.index === 'number' && Number.isInteger(persisted.index) &&
              persisted.index >= 0 && persisted.index < attempt.questionOrder.length) index = persisted.index;
          for (const id of attempt.questionOrder) {
            const question = byId.get(id);
            const item = persisted.answers[id];
            if (!question || attempt.answers[id]?.locked || !isRecord(item)) continue;
            const seq = item.clientSeq;
            if (typeof seq !== 'number' || !Number.isInteger(seq) || seq < 1 || seq >= 2147483647 ||
                seq <= (answers[id]?.clientSeq ?? 0)) continue;
            const payload = parseDraftPayload(item.payload, question.questionType);
            if (!payload) continue;
            answers[id] = { payload, clientSeq: seq };
            nextSeq = Math.max(nextSeq, seq + 1);
            dirty = true;
          }
        }
      } catch {
        // A corrupt or unavailable draft must not prevent resuming the server copy.
      }
    }
    return { answers, index, nextSeq, dirty };
  }

  function clearLegacy(store: StorageAccess) {
    if (store.getItem(legacyDraft) === legacySnapshot) {
      store.removeItem(legacyDraft);
      store.removeItem(legacyIndex);
      legacySnapshot = null;
    }
  }

  // Once the server confirms all edits, retain the question position, not the answer text.
  function markSynced(index: number) {
    if (!key || lastSnapshot === undefined || !save({}, index)) return;
    try {
      clearLegacy(storage ?? localStorage);
    } catch {
      // Storage cleanup is best effort and must not change an acknowledged save.
    }
  }

  function clearSubmitted(receipt: Attempt) {
    if (!key || receipt.id !== attemptId || receipt.userId !== userId ||
        !Number.isFinite(receipt.score) || !receipt.submittedAt || !Number.isFinite(Date.parse(receipt.submittedAt)) ||
        (receipt.status !== 'graded' && receipt.status !== 'submitted')) return;
    try {
      const store = storage ?? localStorage;
      if (lastSnapshot !== undefined && store.getItem(key) === lastSnapshot) {
        store.removeItem(key);
        lastSnapshot = null;
      }
      clearLegacy(store);
    } catch {
      // Storage can be disabled. A confirmed submission still succeeds.
    }
  }

  return { save, restore, markSynced, clearSubmitted };
}
