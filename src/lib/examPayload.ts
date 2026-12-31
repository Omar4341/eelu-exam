import type { AnswerPayload, QuestionType } from '../types/domain';

export const MAX_FILL_BLANK_LENGTH = 8192;
export const MAX_CODING_LENGTH = 30000;
export type AnswerDraft = Record<string, { payload: AnswerPayload; clientSeq: number }>;
export type ObjectiveAnswer = Exclude<AnswerPayload, { type: 'essay' } | { type: 'coding' }>;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isLabel(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 256;
}

/** Copy the declared fields only. Used for both local drafts and guest practice requests. */
export function parseObjectiveAnswer(value: unknown): ObjectiveAnswer | null {
  if (!isRecord(value)) return null;
  switch (value.type) {
    case 'single_choice':
      return value.optionId === null || isLabel(value.optionId)
        ? { type: value.type, optionId: value.optionId } : null;
    case 'multiple_choice':
      return Array.isArray(value.optionIds) && value.optionIds.length <= 256 && value.optionIds.every(isLabel)
        ? { type: value.type, optionIds: [...new Set<string>(value.optionIds)] } : null;
    case 'true_false':
      return value.value === null || typeof value.value === 'boolean'
        ? { type: value.type, value: value.value } : null;
    case 'fill_blank':
      return typeof value.text === 'string' && value.text.length <= MAX_FILL_BLANK_LENGTH
        ? { type: value.type, text: value.text } : null;
    case 'matching': {
      if (!isRecord(value.pairs)) return null;
      const pairs = Object.entries(value.pairs);
      if (pairs.length > 256 || !pairs.every(([key, item]) => isLabel(key) && isLabel(item))) return null;
      return { type: value.type, pairs: Object.fromEntries(pairs) as Record<string, string> };
    }
    default:
      return null;
  }
}

export function parseDraftPayload(value: unknown, expected: QuestionType): AnswerPayload | null {
  if (!isRecord(value) || value.type !== expected) return null;
  if (expected === 'coding') {
    if (typeof value.code !== 'string' || value.code.length > MAX_CODING_LENGTH) return null;
    return { type: 'coding', code: value.code };
  }
  if (expected !== 'essay') return parseObjectiveAnswer(value);
  if (typeof value.text !== 'string') return null;
  return {
    type: 'essay',
    text: value.text,
    attachmentDataUrl: typeof value.attachmentDataUrl === 'string' ? value.attachmentDataUrl : undefined,
    attachmentName: typeof value.attachmentName === 'string' ? value.attachmentName : undefined,
  };
}

export function isQuestionAnswered(a: AnswerPayload | undefined): boolean {
  if (!a) return false;
  switch (a.type) {
    case 'single_choice': return a.optionId !== null;
    case 'multiple_choice': return a.optionIds.length > 0;
    case 'true_false': return a.value !== null;
    case 'fill_blank': return a.text.trim().length > 0;
    case 'matching': return Object.values(a.pairs).some(Boolean);
    case 'essay': return a.text.trim().length > 0 || Boolean(a.attachmentDataUrl);
    case 'coding': return a.code.trim().length > 0;
    default: return false;
  }
}
