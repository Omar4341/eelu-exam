/**
 * Lenient Question Importer & Deduplicator for Etqan.
 *
 * Adapted from proven architecture in `ahmedmostafatech/quiz-engine` (`_shared/importer.ts`)
 * and extended for Etqan's full 6-question-type model:
 *   single_choice, multiple_choice, true_false, fill_blank, matching, essay
 *   + mathLatex (KaTeX) + codeSnippet + unitTag + SHA-256 duplicate fingerprinting.
 */

import type { QuestionKey, QuestionOption, QuestionType, StudentQuestion } from '../types/domain';

export const QUESTIONS_EXTERNAL_LLM_PROMPT = `حول جميع الأسئلة في الملف أو النص المرفق إلى JSON جاهز للاستيراد المباشر في منصة «إتقان (ETQAN)».
ارجع ONLY كود JSON صالح بدون أي كلام قبله أو بعده، بالشكل ده بالظبط:
{
  "questions": [
    {
      "questionType": "single_choice",
      "prompt": "نص السؤال كما هو في الملف",
      "options": ["نص الاختيار الأول بدون حرف A)", "نص الاختيار الثاني", "نص الاختيار الثالث", "نص الاختيار الرابع"],
      "correctAnswer": "نص الاختيار الصحيح بالظبط (أو حرف الاختيار مثل B)",
      "explanation": "شرح مختصر لسبب صحة الإجابة بالعربي مع إبقاء كل المصطلحات العلمية والتقنية بالإنجليزي",
      "rawPoints": 1,
      "unitTag": "اسم القسم أو الكويز أو الشابتر (مثل: Chapter 1 أو Mid 2024 أو Quiz 1)"
    }
  ]
}

أنواع الأسئلة الستة المدعومة في حقل questionType:
1. "single_choice": options (مصفوفة نصوص) + correctAnswer (نص الاختيار الصحيح).
2. "multiple_choice": options (مصفوفة نصوص) + correctAnswer (مصفوفة نصوص الاختيارات الصحيحة).
3. "true_false": بدون options، ويكون correctAnswer قيمة منطقية true أو false (أي سؤال اختياره True/False فقط يُصنّف true_false).
4. "fill_blank": بدون options، ويكون correctAnswer الإجابة الأساسية + acceptedAnswers (مصفوفة الصيغ المقبولة اختيارياً).
5. "matching": بدون options، ويحتوي على pairs بالشكل [{"left": "المصطلح", "right": "التعريف المقابل"}].
6. "essay": بدون options، ويحتوي على gradingInstructions (الحل النموذجي الكامل) و "aiGradingEnabled": true لو عايز التصحيح الذكي بالـ AI.

حقول اختيارية (اكتبها فقط لو موجودة في السؤال واحذفها لو فاضية):
- "codeSnippet": كود البرمجة + "codeLanguage": "python" | "cpp" | "java" | "sql" | "javascript" | "typescript" | "csharp" | "html" | "pseudocode"
- "mathLatex": المعادلة الرياضية المستقلة بصيغة LaTeX (بدون علامات $)

قواعد صارمة:
1. استخرج كل الأسئلة الموجودة في الملف بدون نقص أو اختصار، وطابق الإجابات من جدول الإجابات (Answer Key) لو موجود في آخر الملف.
2. صنّف كل سؤال في "unitTag" حسب عنوان الامتحان أو الكويز أو الشابتر الموجود فوقه في الملف.
3. اشرح كل سؤال في "explanation" بالعربي المبسط في 1-2 جملة، مع إبقاء كل المصطلحات التقنية بالإنجليزي كما هي (مثل: OOP, Polymorphism, TCP, UDP, Router, Switch, Subnet Mask, DNS, SQL, Big-O — ممنوع ترجمة المصطلحات التقنية للعربي).
4. تنسيق الكود والرموز الرياضية: أي رمز رياضي أو معادلة وسط الكلام في السؤال أو الاختيارات أو الشرح اكتبه داخل $...$ مع ترك مسافة قبله وبعده (مثال: «حيث أن $O(n \\log n)$ أسرع من $O(n^2)$»)، وأي معادلة مستقلة حطها في "mathLatex"، وأي كود قصير داخل backticks مثل \`int x = 5;\` وأي كود متعدد الأسطر في "codeSnippet" و"codeLanguage".
5. ممنوع الفتي أو التخمين: لو السؤال يعتمد على صورة ناقصة أو مش متأكد 100% من الشرح، سيب explanation فاضي أو اكتب "لا تتوفر تفاصيل كافية للشرح بدقة بدون تخمين."
6. احذف رموز الترقيم من أول الاختيارات مثل "a) " أو "B. " أو "1- ".`;

export type ImportIssueLevel = 'error' | 'review' | 'warn';

export interface ImportIssue {
  level: ImportIssueLevel;
  code: string;
  msg: string;
}

export type ImportItemStatus = 'ready' | 'needs_review' | 'invalid';

export interface ImportedQuestionCandidate {
  index: number;
  question: Omit<StudentQuestion, 'id' | 'examId' | 'sortOrder'>;
  key: Omit<QuestionKey, 'questionId'>;
  status: ImportItemStatus;
  issues: ImportIssue[];
  fingerprint: string;
  isDuplicateInExam: boolean;
  isDuplicateInInput?: boolean;
  duplicateOfIndex?: number;
  duplicateOfUnitTag?: string;
  sourcePage?: number | null;
}

export interface ImportParseResult {
  items: ImportedQuestionCandidate[];
  format: 'json' | 'text';
  notes: string[];
  summary: {
    total: number;
    ready: number;
    needsReview: number;
    invalid: number;
    duplicatesInExam: number;
    duplicatesInInput: number;
  };
}

export interface ImportParseOptions {
  defaultUnitTag?: string;
  forceUnitTag?: boolean;
  existingQuestions?: StudentQuestion[];
  /** Keep in-file duplicates in `items` tagged with `isDuplicateInInput: true` so admins can inspect & decide */
  keepInFileDuplicates?: boolean;
}

type Obj = Record<string, unknown>;

const MAX_QUESTIONS = 1500;
const OPTION_IDS = 'abcdefghijklmnopqrstuvwxyz';

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

function cleanText(s: string): string {
  return s
    .replace(/\r\n?/g, '\n')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim();
}

function normKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, '');
}

function normArabicText(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\s+/g, ' ')
    .trim();
}

function fingerprintNorm(s: string): string {
  return normArabicText(s).replace(/[^\p{L}\p{N}\s]+/gu, '').replace(/\s+/g, ' ').trim();
}

function uniq<T>(arr: T[]): T[] {
  return Array.from(new Set(arr));
}

function textOf(v: unknown): string {
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (isObj(v)) {
    for (const k of ['text', 'value', 'label', 'content', 'body', 'title', 'prompt', 'question']) {
      if (typeof v[k] === 'string') return v[k] as string;
    }
  }
  return '';
}

function makeGetter(obj: Obj) {
  const map = new Map<string, unknown>();
  for (const [k, v] of Object.entries(obj)) {
    map.set(normKey(k), v);
  }
  return (aliases: string[]): unknown => {
    for (const a of aliases) {
      const val = map.get(a);
      if (val !== undefined) return val;
    }
    return undefined;
  };
}

const A = (...xs: string[]) => xs.map(normKey);

const STRONG_Q_ALIASES = A(
  'question',
  'questiontext',
  'prompt',
  'body',
  'stem',
  'q',
  'qtext',
  'السؤال',
  'نصالاسؤال',
  'نصالسؤال',
  'سؤال'
);
const WEAK_Q_ALIASES = A('text', 'title', 'content', 'statement');
const OPTS_ALIASES = A(
  'options',
  'choices',
  'answerslist',
  'alternatives',
  'items',
  'الاختيارات',
  'الخيارات',
  'اختيارات'
);
const ANS_ALIASES = A(
  'correctanswer',
  'correctanswers',
  'answer',
  'answers',
  'correct',
  'correctoption',
  'correctoptions',
  'correctboolean',
  'acceptedanswers',
  'acceptedtexts',
  'solution',
  'modelanswer',
  'key',
  'الاجابة',
  'الإجابة',
  'الاجابةالصحيحة',
  'الإجابةالصحيحة',
  'الحل',
  'الاجابةالنموذجية'
);
const IDX_ALIASES = A('correctindex', 'correctindexes', 'correctindices', 'answerindex');
const TYPE_ALIASES = A('questiontype', 'type', 'qtype', 'kind', 'format', 'النوع', 'نوعالسؤال');
const EXPL_ALIASES = A(
  'explanation',
  'rationale',
  'reason',
  'feedback',
  'why',
  'note',
  'notes',
  'الشرح',
  'التفسير',
  'توضيح'
);
const GRADING_ALIASES = A(
  'gradinginstructions',
  'rubric',
  'modelanswer',
  'modelsolution',
  'الاجابةالنموذجية',
  'معاييرالتصحيح'
);
const AI_GRADING_ALIASES = A('aigradingenabled', 'aigrading', 'autogradeessay');
const UNIT_ALIASES = A(
  'unittag',
  'unit',
  'module',
  'modulename',
  'chapter',
  'topic',
  'section',
  'category',
  'التصنيف',
  'الوحدة',
  'الفصل',
  'الموضوع'
);
const CODE_ALIASES = A('codesnippet', 'code', 'snippet', 'الكود', 'كود');
const CLANG_ALIASES = A('codelanguage', 'lang', 'language', 'لغةالكود');
const MATH_ALIASES = A('mathlatex', 'latex', 'math', 'equation', 'formula', 'المعادلة', 'معادلة');
const PTS_ALIASES = A('rawpoints', 'points', 'point', 'marks', 'mark', 'weight', 'score', 'الدرجة');
const PAGE_ALIASES = A('sourcepage', 'page', 'pagenumber', 'الصفحة');
const PAIRS_ALIASES = A(
  'pairs',
  'matching',
  'matchingpairs',
  'matches',
  'التوصيل',
  'ازواجالتوصيل',
  'أزواجالتوصيل'
);
const MATCH_LEFT_ALIASES = A('matchingleft', 'left', 'columna', 'العمودأ');
const MATCH_RIGHT_ALIASES = A('matchingright', 'right', 'columnb', 'العمودب');

const GENERIC_CONTAINER_KEYS = new Set(
  A(
    'questions',
    'items',
    'data',
    'list',
    'bank',
    'quiz',
    'exam',
    'tests',
    'modules',
    'units',
    'chapters',
    'sections',
    'results',
    'payload',
    'الاسئلة',
    'الأسئلة'
  )
);

const MARKER_RE = /^\s*[\(\[]?\s*([A-Za-z]|\d{1,2})\s*[\)\]\.\:\-]\s+/;
const NUMBERING_RE = /^\s*(?:(?:Q|Question|س|سؤال)\s*#?\s*\d+|\d+)\s*[\)\.\:\-]\s*/i;

const TRUE_WORDS = new Set(['true', 'yes', 't', 'y', '1', 'صح', 'صحيح', 'نعم', 'correct', 'right']);
const FALSE_WORDS = new Set([
  'false',
  'no',
  'f',
  'n',
  '0',
  'خطا',
  'غلط',
  'لا',
  'incorrect',
  'wrong',
]);

function toBool(v: unknown): boolean | null {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v === 1 ? true : v === 0 ? false : null;
  if (typeof v !== 'string') return null;
  const k = normArabicText(v);
  if (TRUE_WORDS.has(k)) return true;
  if (FALSE_WORDS.has(k)) return false;
  return null;
}

/** Deterministic SHA-256 hex digest with pure-JS fallback when WebCrypto is unavailable */
async function sha256Hex(input: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const data = new TextEncoder().encode(input);
      const buf = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fall back to deterministic 64-bit FNV hash below
  }
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0'));
}

export async function computeQuestionFingerprint(q: {
  prompt: string;
  options?: Array<{ text: string }>;
  matchingLeft?: Array<{ text: string }>;
  matchingRight?: Array<{ text: string }>;
}): Promise<string> {
  const promptPart = fingerprintNorm(q.prompt);
  const optPart = (q.options ?? [])
    .map((o) => fingerprintNorm(o.text))
    .filter(Boolean)
    .sort()
    .join('§');
  const matchPart =
    q.matchingLeft && q.matchingRight
      ? [
          ...q.matchingLeft.map((x) => fingerprintNorm(x.text)),
          ...q.matchingRight.map((x) => fingerprintNorm(x.text)),
        ]
          .filter(Boolean)
          .sort()
          .join('§')
      : '';
  return sha256Hex(`${promptPart}§${optPart}§${matchPart}`);
}

export async function buildExistingFingerprintSet(
  existingQuestions: StudentQuestion[] = []
): Promise<Set<string>> {
  const set = new Set<string>();
  for (const q of existingQuestions) {
    if (q.archivedAt) continue;
    set.add(await computeQuestionFingerprint(q));
  }
  return set;
}

// ============================================================================
// Lenient JSON Sanitizer & Truncated Object Salvage (ported from quiz-engine)
// ============================================================================

function stripJsonCommentsAndNewlines(src: string): string {
  let out = '';
  let inStr = false;
  let esc = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    const next = src[i + 1];
    if (inStr) {
      if (esc) {
        out += c;
        esc = false;
      } else if (c === '\\') {
        out += c;
        esc = true;
      } else if (c === '"') {
        out += c;
        inStr = false;
      } else if (c === '\n') {
        out += '\\n';
      } else if (c === '\r') {
        // drop CR inside string
      } else {
        out += c;
      }
      continue;
    }
    if (c === '"') {
      inStr = true;
      out += c;
      continue;
    }
    if (c === '/' && next === '/') {
      while (i < src.length && src[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && next === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i++;
      continue;
    }
    out += c;
  }
  return out;
}

function removeTrailingCommas(src: string): string {
  let out = '';
  let inStr = false;
  let esc = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inStr) {
      out += c;
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') {
      inStr = true;
      out += c;
      continue;
    }
    if (c === ',') {
      let j = i + 1;
      while (j < src.length && /\s/.test(src[j])) j++;
      if (src[j] === '}' || src[j] === ']') continue;
    }
    out += c;
  }
  return out;
}

function salvageJsonObjects(src: string): Obj[] {
  const objects: Obj[] = [];
  let inStr = false;
  let esc = false;
  let depth = 0;
  let start = -1;

  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') {
      inStr = true;
      continue;
    }
    if (c === '{') {
      if (depth === 0) start = i;
      depth++;
    } else if (c === '}') {
      if (depth > 0) depth--;
      if (depth === 0 && start >= 0) {
        const slice = src.slice(start, i + 1);
        try {
          const parsed = JSON.parse(slice);
          if (isObj(parsed)) objects.push(parsed);
        } catch {
          // Ignore malformed fragment
        }
        start = -1;
      }
    }
  }
  return objects;
}

export function parseJsonLenient(raw: string): {
  ok: boolean;
  value?: unknown;
  notes: string[];
} {
  const notes: string[] = [];
  let src = raw.replace(/^\uFEFF/, '').trim();

  // Strip ```json ... ``` fences if present
  const fenceMatch = src.match(/```(?:json|jsonc)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    src = fenceMatch[1].trim();
  }

  // Must look JSON-ish to attempt JSON parse
  const firstBracket = src.search(/[\[{]/);
  if (firstBracket === -1) return { ok: false, notes };
  if (firstBracket > 0 && firstBracket < 200) {
    src = src.slice(firstBracket);
  }
  if (src[0] !== '[' && src[0] !== '{') return { ok: false, notes };

  // 1. Strict JSON first
  try {
    return { ok: true, value: JSON.parse(src), notes };
  } catch {
    // Continue to lenient cleanup
  }

  // 2. Sanitize comments, unescaped newlines, and trailing commas
  const sanitized = removeTrailingCommas(stripJsonCommentsAndNewlines(src));
  try {
    const val = JSON.parse(sanitized);
    notes.push('تم تصحيح تنسيق JSON تلقائياً (فواصل زائدة أو تعليقات).');
    return { ok: true, value: val, notes };
  } catch {
    // 3. Salvage complete objects from truncated LLM JSON output
    const salvaged = salvageJsonObjects(sanitized);
    if (salvaged.length > 0) {
      notes.push(
        `الملف كان مقطوعاً أو غير مكتمل الـ JSON — تم إنقاذ ${salvaged.length} عنصر مكتمل بنجاح.`
      );
      return { ok: true, value: salvaged, notes };
    }
  }

  return { ok: false, notes };
}

// ============================================================================
// Object Discovery & Normalization
// ============================================================================

function isQuestionLike(o: Obj): boolean {
  const g = makeGetter(o);
  const strong = textOf(g(STRONG_Q_ALIASES)).trim();
  if (strong) return true;
  const weak = textOf(g(WEAK_Q_ALIASES)).trim();
  if (
    weak &&
    (g(OPTS_ALIASES) !== undefined ||
      g(ANS_ALIASES) !== undefined ||
      g(PAIRS_ALIASES) !== undefined ||
      g(MATCH_LEFT_ALIASES) !== undefined ||
      g(TYPE_ALIASES) !== undefined)
  ) {
    return true;
  }
  return false;
}

function extractContainerUnit(o: Obj): string | null {
  const g = makeGetter(o);
  const v = g(A('unittag', 'unit', 'module', 'modulename', 'chapter', 'section', 'title', 'name', 'الوحدة', 'التصنيف', 'الفصل'));
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

interface FoundEntry {
  q: Obj;
  unitFromTree: string | null;
}

function collectQuestionObjects(
  node: unknown,
  ctxUnit: string | null,
  out: FoundEntry[],
  depth: number
) {
  if (depth > 12 || out.length >= MAX_QUESTIONS) return;
  if (Array.isArray(node)) {
    for (const item of node) collectQuestionObjects(item, ctxUnit, out, depth + 1);
    return;
  }
  if (!isObj(node)) return;
  if (isQuestionLike(node)) {
    out.push({ q: node, unitFromTree: ctxUnit });
    return;
  }
  const ownUnit = depth > 0 ? extractContainerUnit(node) : null;
  for (const [k, v] of Object.entries(node)) {
    if (typeof v !== 'object' || v === null) continue;
    const nextUnit = GENERIC_CONTAINER_KEYS.has(normKey(k)) ? (ownUnit ?? ctxUnit) : k.trim();
    collectQuestionObjects(v, nextUnit, out, depth + 1);
  }
}

function normQuestionType(v: unknown): QuestionType | 'choice' | null {
  if (typeof v !== 'string') return null;
  const k = normKey(v);
  if (['singlechoice', 'mcq', 'single', 'singleanswer', 'radio', 'oneanswer', 'اختيارواحد', 'اختيارمنمتعدد'].includes(k)) {
    return 'single_choice';
  }
  if (['choice', 'select', 'selectone'].includes(k)) return 'choice';
  if (
    [
      'multiplechoice',
      'multiple',
      'multi',
      'multiselect',
      'multipleselect',
      'multipleanswer',
      'multipleanswers',
      'checkbox',
      'msq',
      'اختياراتمتعددة',
    ].includes(k)
  ) {
    return 'multiple_choice';
  }
  if (['truefalse', 'tf', 'boolean', 'bool', 'yesno', 'صحوخطا', 'صحخطا', 'صحأوخطأ'].includes(k)) {
    return 'true_false';
  }
  if (
    [
      'fillblank',
      'fill',
      'fillinblank',
      'fillintheblank',
      'blank',
      'shortanswer',
      'complete',
      'completion',
      'cloze',
      'اكمل',
      'أكمل',
      'اكمالالفراغ',
      'إكمالفراغ',
    ].includes(k)
  ) {
    return 'fill_blank';
  }
  if (['matching', 'match', 'pairs', 'connect', 'توصيل', 'المطابقة'].includes(k)) {
    return 'matching';
  }
  if (['essay', 'open', 'openended', 'written', 'longanswer', 'subjective', 'مقالي', 'سؤالمقالي'].includes(k)) {
    return 'essay';
  }
  if (['coding', 'code', 'sql', 'query', 'programming', 'كودينج', 'كود', 'برمجة', 'كويري'].includes(k)) {
    return 'coding';
  }
  return null;
}

interface RawOptionRead {
  texts: string[];
  labels: (string | null)[];
  flags: (boolean | null)[];
}

function readOptionsField(raw: unknown): RawOptionRead {
  const res: RawOptionRead = { texts: [], labels: [], flags: [] };
  const push = (t: string, label: string | null, flag: boolean | null) => {
    const cleaned = cleanText(t);
    if (!cleaned) return;
    res.texts.push(cleaned);
    res.labels.push(label);
    res.flags.push(flag);
  };

  if (typeof raw === 'string') {
    const merged: string[] = [];
    for (const ln of raw.replace(/\r\n?/g, '\n').split('\n')) {
      if (!ln.trim()) continue;
      if (MARKER_RE.test(ln) || merged.length === 0) merged.push(ln.trim());
      else merged[merged.length - 1] += ' ' + ln.trim();
    }
    merged.forEach((m) => push(m, null, null));
  } else if (Array.isArray(raw)) {
    for (const item of raw) {
      if (isObj(item)) {
        const g = makeGetter(item);
        const t = textOf(g(A('text', 'label', 'option', 'value', 'content', 'answer', 'name', 'title')));
        let lbl: string | null = null;
        for (const keyAlias of A('id', 'letter', 'key', 'optionid', 'label')) {
          const val = g([keyAlias]);
          if (
            (typeof val === 'string' || typeof val === 'number') &&
            /^([A-Za-z]|\d{1,2})$/.test(String(val).trim()) &&
            String(val).trim() !== t.trim()
          ) {
            lbl = String(val).trim().toUpperCase();
            break;
          }
        }
        const flagVal = g(A('correct', 'iscorrect', 'isright', 'right', 'istrue', 'isanswer'));
        push(t, lbl, flagVal === undefined ? null : toBool(flagVal));
      } else {
        push(textOf(item), null, null);
      }
    }
  } else if (isObj(raw)) {
    for (const [k, v] of Object.entries(raw)) {
      const keyLbl = /^([A-Za-z]|\d{1,2})$/.test(k.trim()) ? k.trim().toUpperCase() : null;
      if (isObj(v)) {
        const g = makeGetter(v);
        const t = textOf(g(A('text', 'label', 'value', 'content', 'title')));
        const flagVal = g(A('correct', 'iscorrect', 'isright'));
        push(t, keyLbl, flagVal === undefined ? null : toBool(flagVal));
      } else {
        push(textOf(v), keyLbl, null);
      }
    }
  }
  return res;
}

function stripOptionMarkers(texts: string[]): { texts: string[]; letters: (string | null)[] } {
  const matches = texts.map((t) => MARKER_RE.exec(t));
  if (texts.length >= 2 && matches.every(Boolean)) {
    const letters = matches.map((m) => m![1].toUpperCase());
    const alpha = letters.every((l, i) => l === String.fromCharCode(65 + i));
    const num = letters.every((l, i) => l === String(i + 1));
    if (alpha || num) {
      return {
        texts: texts.map((t, i) => t.slice(matches[i]![0].length).trim()),
        letters,
      };
    }
  }
  return { texts, letters: texts.map(() => null) };
}

function flattenAnswerField(v: unknown): unknown[] {
  if (v === undefined || v === null) return [];
  if (Array.isArray(v)) return v.flatMap(flattenAnswerField);
  if (isObj(v)) {
    const g = makeGetter(v);
    const t = g(A('text', 'value', 'option', 'label', 'answer', 'content'));
    if (t !== undefined) return [t];
    return Object.entries(v)
      .filter(([, x]) => x === true)
      .map(([k]) => k);
  }
  return [v];
}

function isTfOptionPair(opts: string[]): boolean {
  return (
    opts.length === 2 &&
    opts.every((x) => /\p{L}/u.test(x)) &&
    toBool(opts[0]) !== null &&
    toBool(opts[1]) !== null &&
    toBool(opts[0]) !== toBool(opts[1])
  );
}

function looksBooleanAnswer(items: unknown[]): boolean {
  return (
    items.length === 1 &&
    (typeof items[0] === 'boolean' ||
      (typeof items[0] === 'string' && toBool(items[0]) !== null))
  );
}

function resolveOptionIndexes(items: unknown[], opts: string[], labelSets: Set<string>[]) {
  const optNorms = opts.map(fingerprintNorm);
  const found: number[] = [];
  const unresolved: string[] = [];
  const ambiguous: string[] = [];
  const fuzzy: string[] = [];

  const byLabel = (lbl: string) => labelSets.findIndex((s) => s.has(lbl.toUpperCase()));

  const resolveOne = (raw: string): number | null => {
    const t = raw.trim();
    const k = fingerprintNorm(t);
    const exactUnused = optNorms.findIndex((ok, i) => ok === k && !found.includes(i));
    if (exactUnused >= 0) return exactUnused;
    const exact = optNorms.indexOf(k);
    if (exact >= 0) return exact;

    const pure = /^[\(\[]?\s*([A-Za-z]|\d{1,2})\s*[\)\]]?\s*[\.\:]?$/.exec(t);
    if (pure) {
      const li = byLabel(pure[1]);
      if (li >= 0) return li;
      if (/^\d+$/.test(pure[1])) {
        const n = Number(pure[1]);
        ambiguous.push(t);
        if (n >= 1 && n <= opts.length) return n - 1;
        if (n === 0) return 0;
      }
      return null;
    }

    const m = MARKER_RE.exec(t);
    if (m) {
      const rest = t.slice(m[0].length).trim();
      if (rest) {
        const idx = optNorms.indexOf(fingerprintNorm(rest));
        if (idx >= 0) return idx;
      }
    }

    const fuzzyCand = optNorms
      .map((_, i) => i)
      .filter((i) => {
        const a = optNorms[i];
        if (!a || !k) return false;
        const short = a.length < k.length ? a : k;
        const long = a.length < k.length ? k : a;
        return short.length >= 10 && long.includes(short) && short.length >= long.length * 0.78;
      });
    if (fuzzyCand.length === 1) {
      fuzzy.push(t);
      return fuzzyCand[0];
    }

    if (m) {
      const li = byLabel(m[1]);
      if (li >= 0) {
        fuzzy.push(t);
        return li;
      }
    }
    return null;
  };

  for (const item of items) {
    if (typeof item === 'boolean') {
      unresolved.push(String(item));
      continue;
    }
    const raw =
      typeof item === 'number' ? String(item) : typeof item === 'string' ? item : '';
    if (!raw.trim()) continue;

    const direct = resolveOne(raw);
    if (direct !== null) {
      if (!found.includes(direct)) found.push(direct);
      continue;
    }

    const parts = raw
      .split(/\s*(?:[,;|\n]|\s+and\s+|\s+&\s+|\s+و\s+)\s*/i)
      .map((x) => x.trim())
      .filter(Boolean);
    if (parts.length > 1) {
      const resolvedParts = parts.map(resolveOne);
      if (resolvedParts.every((x) => x !== null)) {
        for (const x of resolvedParts as number[]) {
          if (!found.includes(x)) found.push(x);
        }
        continue;
      }
    }

    if (/^[A-Za-z]{2,6}$/.test(raw.trim())) {
      const idxs = [...raw.trim().toUpperCase()].map((ch) => byLabel(ch));
      if (idxs.every((i) => i >= 0)) {
        for (const x of idxs) if (!found.includes(x)) found.push(x);
        continue;
      }
    }

    unresolved.push(raw.trim());
  }

  return { indexes: found, unresolved, ambiguous, fuzzy };
}

function extractMatchingPairs(
  g: (aliases: string[]) => unknown
): {
  left: Array<{ id: string; text: string }>;
  right: Array<{ id: string; text: string }>;
  correctMap: Record<string, string>;
} | null {
  const leftRaw = g(MATCH_LEFT_ALIASES);
  const rightRaw = g(MATCH_RIGHT_ALIASES);
  const ansRaw = g(ANS_ALIASES);

  if (Array.isArray(leftRaw) && Array.isArray(rightRaw) && leftRaw.length > 0 && rightRaw.length > 0) {
    const left = leftRaw
      .map((item, idx) =>
        isObj(item)
          ? {
              id: String(item.id ?? `l${idx + 1}`),
              text: cleanText(textOf(item)),
            }
          : { id: `l${idx + 1}`, text: cleanText(textOf(item)) }
      )
      .filter((x) => x.text);
    const right = rightRaw
      .map((item, idx) =>
        isObj(item)
          ? {
              id: String(item.id ?? `r${idx + 1}`),
              text: cleanText(textOf(item)),
            }
          : { id: `r${idx + 1}`, text: cleanText(textOf(item)) }
      )
      .filter((x) => x.text);

    const correctMap: Record<string, string> = {};
    if (isObj(ansRaw)) {
      for (const [k, v] of Object.entries(ansRaw)) {
        if (typeof v === 'string') correctMap[k] = v;
      }
    } else {
      left.forEach((l, idx) => {
        if (right[idx]) correctMap[l.id] = right[idx].id;
      });
    }
    if (left.length >= 2 && right.length >= 2) {
      return { left, right, correctMap };
    }
  }

  const pairsRaw = g(PAIRS_ALIASES);
  if (Array.isArray(pairsRaw) && pairsRaw.length > 0) {
    const pairs: Array<{ left: string; right: string }> = [];
    for (const p of pairsRaw) {
      if (isObj(p)) {
        const pg = makeGetter(p);
        const l = cleanText(textOf(pg(A('left', 'a', 'term', 'key', 'prompt', 'item', 'العنصر', 'أ'))));
        const r = cleanText(textOf(pg(A('right', 'b', 'match', 'definition', 'value', 'answer', 'المقابل', 'ب'))));
        if (l && r) pairs.push({ left: l, right: r });
      } else if (Array.isArray(p) && p.length >= 2) {
        const l = cleanText(textOf(p[0]));
        const r = cleanText(textOf(p[1]));
        if (l && r) pairs.push({ left: l, right: r });
      } else if (typeof p === 'string') {
        const split = p.split(/\s*(?:<->|=>|->|←|→|=)\s*/);
        if (split.length >= 2) {
          const l = cleanText(split[0]);
          const r = cleanText(split.slice(1).join(' '));
          if (l && r) pairs.push({ left: l, right: r });
        }
      }
    }
    if (pairs.length >= 2) {
      const left = pairs.map((p, idx) => ({ id: `l${idx + 1}`, text: p.left }));
      const right = pairs.map((p, idx) => ({ id: `r${idx + 1}`, text: p.right }));
      const correctMap: Record<string, string> = {};
      pairs.forEach((_, idx) => {
        correctMap[`l${idx + 1}`] = `r${idx + 1}`;
      });
      return { left, right, correctMap };
    }
  }

  return null;
}

const CHOOSE_HINT_N: Record<string, number> = {
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
};

async function buildCandidateFromObj(
  entry: FoundEntry,
  index: number,
  opts: ImportParseOptions,
  existingFingerprints: Set<string>
): Promise<ImportedQuestionCandidate> {
  const g = makeGetter(entry.q);
  const issues: ImportIssue[] = [];
  const addIssue = (level: ImportIssueLevel, code: string, msg: string) =>
    issues.push({ level, code, msg });

  let prompt = cleanText(textOf(g(STRONG_Q_ALIASES) ?? g(WEAK_Q_ALIASES)))
    .replace(NUMBERING_RE, '')
    .trim();
  if (!prompt) {
    addIssue('error', 'empty_prompt', 'نص السؤال فارغ');
  } else if (prompt.length > 20000) {
    addIssue('error', 'prompt_too_long', 'نص السؤال يتجاوز 20,000 حرف');
    prompt = prompt.slice(0, 20000);
  }

  const unitVal = g(UNIT_ALIASES);
  let unitTag =
    typeof unitVal === 'string' && unitVal.trim()
      ? unitVal.trim()
      : typeof unitVal === 'number'
        ? `الوحدة ${unitVal}`
        : (entry.unitFromTree ?? '');
  if (opts.forceUnitTag && opts.defaultUnitTag) {
    unitTag = opts.defaultUnitTag;
  } else if (!unitTag) {
    unitTag = opts.defaultUnitTag?.trim() || 'عام';
  }
  unitTag = unitTag.replace(/\s+/g, ' ').slice(0, 120);

  let optRaw = g(OPTS_ALIASES);
  let ansRaw = g(ANS_ALIASES);
  if (optRaw === undefined && Array.isArray(ansRaw) && ansRaw.length > 0 && ansRaw.every(isObj)) {
    optRaw = ansRaw;
    ansRaw = undefined;
  }

  const explicitType = normQuestionType(g(TYPE_ALIASES));
  const matchingData = extractMatchingPairs(g);
  const ro = readOptionsField(optRaw);
  const st = stripOptionMarkers(ro.texts);
  const rawOptions = st.texts;

  const labelSets = rawOptions.map((_, i) => {
    const s = new Set<string>();
    if (ro.labels[i]) s.add(ro.labels[i]!.toUpperCase());
    if (st.letters[i]) s.add(st.letters[i]!);
    s.add(String.fromCharCode(65 + i));
    return s;
  });

  const ansItems = flattenAnswerField(ansRaw);
  const tfOpts = isTfOptionPair(rawOptions);
  const hintMatch = /\bchoose\s+(two|three|four|five|2|3|4|5)\b/i.exec(prompt);
  const chooseHint = hintMatch ? CHOOSE_HINT_N[hintMatch[1].toLowerCase()] : null;

  let questionType: QuestionType;
  if (explicitType === 'matching' || matchingData) {
    questionType = 'matching';
  } else if (
    explicitType === 'true_false' ||
    tfOpts ||
    (rawOptions.length === 0 && !explicitType && looksBooleanAnswer(ansItems))
  ) {
    questionType = 'true_false';
  } else if (explicitType === 'coding') {
    questionType = 'coding';
  } else if (explicitType === 'essay') {
    questionType = 'essay';
  } else if (explicitType === 'fill_blank') {
    questionType = 'fill_blank';
  } else if (
    rawOptions.length >= 1 ||
    explicitType === 'single_choice' ||
    explicitType === 'multiple_choice' ||
    explicitType === 'choice'
  ) {
    questionType = explicitType === 'multiple_choice' ? 'multiple_choice' : 'single_choice';
  } else {
    questionType = ansItems.length > 0 ? 'fill_blank' : 'essay';
  }

  let explanation = cleanText(textOf(g(EXPL_ALIASES))) || undefined;
  let options: QuestionOption[] | undefined;
  let matchingLeft: Array<{ id: string; text: string }> | undefined;
  let matchingRight: Array<{ id: string; text: string }> | undefined;
  let correctAnswer: QuestionKey['correctAnswer'] = null;
  let acceptedAnswers: string[] | undefined;
  let gradingInstructions: string | undefined;
  let aiGradingEnabled = false;

  if (questionType === 'matching') {
    if (!matchingData || matchingData.left.length < 2) {
      addIssue('error', 'invalid_matching', 'سؤال التوصيل يحتاج زوجين على الأقل');
    } else {
      matchingLeft = matchingData.left;
      matchingRight = matchingData.right;
      correctAnswer = matchingData.correctMap;
    }
  } else if (questionType === 'true_false') {
    let b: boolean | null = null;
    const flagged = ro.flags.map((f, i) => (f === true ? i : -1)).filter((i) => i >= 0);
    if (tfOpts && flagged.length === 1) {
      b = toBool(rawOptions[flagged[0]]);
    } else if (tfOpts && ansItems.length > 0) {
      const r = resolveOptionIndexes(ansItems, rawOptions, labelSets);
      if (r.indexes.length === 1) b = toBool(rawOptions[r.indexes[0]]);
    }
    if (b === null && ansItems.length === 1) b = toBool(ansItems[0]);
    if (b === null) {
      addIssue(
        'review',
        ansItems.length ? 'answer_not_found' : 'no_answer',
        ansItems.length ? 'إجابة الصح/الخطأ غير واضحة — يرجى مراجعتها' : 'لا توجد إجابة محددة لسؤال الصح/الخطأ'
      );
      correctAnswer = true;
    } else {
      correctAnswer = b;
    }
  } else if (questionType === 'coding') {
    const modelCode =
      cleanText(textOf(g(GRADING_ALIASES))) ||
      (ansItems.length ? cleanText(ansItems.map((x) => textOf(x)).join('\n')) : '');
    correctAnswer = modelCode || null;
    if (!modelCode) {
      addIssue('review', 'no_answer', 'لا يوجد حل نموذجي محدد لسؤال الكودينج');
    }
  } else if (questionType === 'essay') {
    const explicitRubric = cleanText(textOf(g(GRADING_ALIASES)));
    const modelText =
      explicitRubric ||
      (ansItems.length ? cleanText(ansItems.map((x) => textOf(x)).join('\n')) : '');
    const explicitAiFlag = g(AI_GRADING_ALIASES);
    if (modelText) {
      gradingInstructions = modelText;
      aiGradingEnabled = explicitAiFlag === undefined ? true : toBool(explicitAiFlag) !== false;
      if (!explanation) explanation = `الإجابة النموذجية:\n${modelText}`;
    } else {
      gradingInstructions = explanation || 'تصحيح يدوي بواسطة الأدمن';
      aiGradingEnabled = explicitAiFlag !== undefined && toBool(explicitAiFlag) === true;
    }
    if (rawOptions.length === 0 && !explicitType && ansItems.length === 0 && !explicitRubric) {
      addIssue('warn', 'inferred_essay', 'سؤال بدون اختيارات أو إجابة — تم اعتباره سؤالاً مقالياً');
    }
    correctAnswer = null;
  } else if (questionType === 'fill_blank') {
    const accepted = uniq(
      ansItems
        .flatMap((x) => (typeof x === 'string' ? x.split(/\s*[|;\n]\s*/) : [String(x)]))
        .map(cleanText)
        .filter(Boolean)
        .map((x) => x.slice(0, 500))
    ).slice(0, 20);
    if (accepted.length === 0) {
      addIssue('review', 'no_answer', 'لا توجد إجابات مقبولة لإكمال الفراغ');
    }
    acceptedAnswers = accepted;
    correctAnswer = accepted[0] ?? '';
  } else {
    // single_choice or multiple_choice
    if (rawOptions.length === 0) {
      addIssue('error', 'no_options', 'سؤال اختيارات بدون أي خيارات');
    } else if (rawOptions.length === 1) {
      addIssue('review', 'few_options', 'يحتوي على خيار واحد فقط');
    } else if (rawOptions.length > 26) {
      addIssue('error', 'too_many_options', 'أكثر من 26 اختيار غير مسموح');
    }

    const trimmedOpts = rawOptions.slice(0, 26);
    options = trimmedOpts.map((text, idx) => ({
      id: OPTION_IDS[idx] ?? `o${idx + 1}`,
      text,
    }));

    const flagged = ro.flags.map((f, i) => (f === true ? i : -1)).filter((i) => i >= 0);
    const idxField = g(IDX_ALIASES);
    let correctIdxs: number[] = [];
    let unresolved: string[] = [];

    if (flagged.length > 0) {
      correctIdxs = flagged;
    } else if (idxField !== undefined) {
      const idxList = Array.isArray(idxField) ? idxField : [idxField];
      for (const v of idxList) {
        const n = typeof v === 'number' ? v : Number(v);
        if (Number.isInteger(n) && n >= 0 && n < trimmedOpts.length) {
          correctIdxs.push(n);
        } else {
          unresolved.push(String(v));
        }
      }
    } else if (ansItems.length > 0) {
      const resolved = resolveOptionIndexes(ansItems, trimmedOpts, labelSets);
      correctIdxs = resolved.indexes;
      unresolved = resolved.unresolved;
      if (resolved.ambiguous.length > 0) {
        addIssue(
          'review',
          'ambiguous_index',
          `الإجابة الرقمية (${resolved.ambiguous.join(', ')}) قد تبدأ من 0 أو 1 — تأكد منها`
        );
      }
      if (resolved.fuzzy.length > 0) {
        addIssue(
          'warn',
          'fuzzy_match',
          `تمت مطابقة الإجابة بالتقريب: ${resolved.fuzzy.join(' | ').slice(0, 140)}`
        );
      }
    }

    correctIdxs = uniq(correctIdxs).sort((a, b) => a - b);

    if (correctIdxs.length === 0) {
      if (ansItems.length > 0 || unresolved.length > 0) {
        addIssue(
          'review',
          'answer_not_found',
          `لم نجد الإجابة بين الاختيارات: ${unresolved.join(' | ').slice(0, 160)}`
        );
      } else {
        addIssue('review', 'no_answer', 'لا توجد إجابة صحيحة محددة للسؤال');
      }
    } else if (unresolved.length > 0) {
      addIssue(
        'review',
        'answer_partial',
        `جزء من الإجابة لم يطابق الخيارات: ${unresolved.join(' | ').slice(0, 140)}`
      );
    }

    if (chooseHint && correctIdxs.length > 0 && correctIdxs.length !== chooseHint) {
      addIssue(
        'review',
        'choose_count_mismatch',
        `السؤال يطلب اختيار ${chooseHint} إجابات بينما المطابق ${correctIdxs.length}`
      );
    }

    if (correctIdxs.length > 1 || explicitType === 'multiple_choice' || (chooseHint && chooseHint > 1)) {
      questionType = 'multiple_choice';
      correctAnswer = correctIdxs.map((i) => options![i]?.id ?? 'a');
    } else {
      questionType = 'single_choice';
      correctAnswer = correctIdxs.length === 1 ? (options[correctIdxs[0]]?.id ?? 'a') : 'a';
    }

    const dupOpts = trimmedOpts.length - new Set(trimmedOpts.map(fingerprintNorm)).size;
    if (dupOpts > 0) {
      addIssue('warn', 'duplicate_options', 'يوجد خيارات مكررة داخل السؤال');
    }
  }

  const codeRaw = cleanText(textOf(g(CODE_ALIASES)));
  const codeSnippet = codeRaw ? codeRaw.slice(0, 20000) : undefined;
  const codeLangRaw = cleanText(textOf(g(CLANG_ALIASES)));
  const codeLanguage =
    codeLangRaw
      ? codeLangRaw.slice(0, 40)
      : questionType === 'coding'
        ? 'sql'
        : undefined;

  const mathRaw = cleanText(textOf(g(MATH_ALIASES)));
  const mathLatex = mathRaw ? mathRaw.slice(0, 2000) : undefined;

  const ptsVal = g(PTS_ALIASES);
  const ptsNum = ptsVal === undefined ? NaN : Number(ptsVal);
  const rawPoints =
    questionType === 'coding'
      ? 0
      : Number.isFinite(ptsNum) && ptsNum > 0 && ptsNum <= 1000
        ? ptsNum
        : 1;

  const pageVal = g(PAGE_ALIASES);
  const pageNum = pageVal === undefined ? NaN : parseInt(String(pageVal), 10);
  const sourcePage = Number.isFinite(pageNum) && pageNum > 0 ? pageNum : null;

  const question: Omit<StudentQuestion, 'id' | 'examId' | 'sortOrder'> = {
    questionType,
    prompt,
    ...(options ? { options } : {}),
    ...(matchingLeft ? { matchingLeft } : {}),
    ...(matchingRight ? { matchingRight } : {}),
    ...(codeSnippet ? { codeSnippet } : {}),
    ...(codeLanguage ? { codeLanguage } : {}),
    ...(mathLatex ? { mathLatex } : {}),
    rawPoints,
    unitTag,
    ...(questionType === 'essay' ? { aiGradingEnabled } : {}),
  };

  const key: Omit<QuestionKey, 'questionId'> = {
    correctAnswer,
    ...(acceptedAnswers ? { acceptedAnswers } : {}),
    ...(explanation ? { explanation } : {}),
    ...(gradingInstructions ? { gradingInstructions } : {}),
  };

  const fingerprint = await computeQuestionFingerprint(question);
  const isDuplicateInExam = existingFingerprints.has(fingerprint);
  const status: ImportItemStatus = issues.some((i) => i.level === 'error')
    ? 'invalid'
    : issues.some((i) => i.level === 'review')
      ? 'needs_review'
      : 'ready';

  return {
    index,
    question,
    key,
    status,
    issues,
    fingerprint,
    isDuplicateInExam,
    sourcePage,
  };
}

// ============================================================================
// Smart Plain-Text Parser (supports all 6 types + [[PAGE n]] markers)
// ============================================================================

function parsePlainTextToObjects(raw: string, defaultUnitTag: string): Obj[] {
  const normalized = raw.replace(/\r\n?/g, '\n').trim();
  if (!normalized) return [];

  const objects: Obj[] = [];
  let currentPage: number | null = null;
  let currentUnit = defaultUnitTag || 'عام';

  // Split into question blocks separated by blank lines
  const rawBlocks = normalized.split(/\n\s*\n+/).filter((b) => b.trim().length > 0);

  for (const block of rawBlocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    // Track [[PAGE n]] or Unit/Module heading lines
    const bodyLines: string[] = [];
    for (const line of lines) {
      const pageM = /^\[\[PAGE\s+(\d+)\]\]$/i.exec(line);
      if (pageM) {
        currentPage = parseInt(pageM[1], 10);
        continue;
      }
      const unitHeaderM = /^(?:Unit|Module|Chapter|الوحدة|التصنيف)\s*:\s*(.+)$/i.exec(line);
      if (unitHeaderM && bodyLines.length === 0 && lines.length === 1) {
        currentUnit = unitHeaderM[1].trim();
        continue;
      }
      bodyLines.push(line);
    }

    if (bodyLines.length === 0) continue;

    const promptLine = bodyLines[0].replace(NUMBERING_RE, '').trim();
    const opts: string[] = [];
    const pairs: Array<{ left: string; right: string }> = [];
    let answerVal: string | undefined;
    let explanationVal: string | undefined;
    let typeVal: string | undefined;
    let unitVal: string | undefined;
    let mathVal: string | undefined;
    let pointsVal: number | undefined;

    for (const line of bodyLines.slice(1)) {
      const typeM = /^(?:Type|النوع)\s*[:\-]\s*(.+)$/i.exec(line);
      const ansM = /^(?:Answer|Answers|Ans|Model Answer|الإجابة الصحيحة|الإجابة النموذجية|الإجابة|الاجابة)\s*[:\-]\s*(.+)$/i.exec(line);
      const expM = /^(?:Explanation|Rationale|الشرح|التفسير)\s*[:\-]\s*(.+)$/i.exec(line);
      const unitM = /^(?:Unit|Module|الوحدة|التصنيف)\s*[:\-]\s*(.+)$/i.exec(line);
      const mathM = /^(?:LaTeX|Math|Equation|المعادلة)\s*[:\-]\s*(.+)$/i.exec(line);
      const ptsM = /^(?:Points|Marks|الدرجة)\s*[:\-]\s*(\d+(?:\.\d+)?)$/i.exec(line);
      const optM = /^([A-Fa-f])\s*[\)\.\:\-]\s*(.+)$/.exec(line);
      const pairM = /^(.+?)\s*(?:<->|=>|->|←|→)\s*(.+)$/.exec(line);

      if (typeM) {
        typeVal = typeM[1].trim();
      } else if (ansM) {
        answerVal = ansM[1].trim();
      } else if (expM) {
        explanationVal = expM[1].trim();
      } else if (unitM) {
        unitVal = unitM[1].trim();
      } else if (mathM) {
        mathVal = mathM[1].trim();
      } else if (ptsM) {
        pointsVal = Number(ptsM[1]);
      } else if (optM) {
        opts.push(`${optM[1].toUpperCase()}) ${optM[2].trim()}`);
      } else if (pairM && opts.length === 0) {
        pairs.push({ left: pairM[1].trim(), right: pairM[2].trim() });
      }
    }

    const obj: Obj = {
      prompt: promptLine,
      unitTag: unitVal ?? currentUnit,
      ...(typeVal ? { type: typeVal } : {}),
      ...(opts.length > 0 ? { options: opts } : {}),
      ...(pairs.length >= 2 ? { pairs } : {}),
      ...(answerVal !== undefined ? { answer: answerVal } : {}),
      ...(explanationVal ? { explanation: explanationVal } : {}),
      ...(mathVal ? { mathLatex: mathVal } : {}),
      ...(pointsVal ? { rawPoints: pointsVal } : {}),
      ...(currentPage ? { source_page: currentPage } : {}),
    };

    // Detect fill-in-the-blank automatically when prompt contains ___ and answer exists
    if (!obj.type && !obj.options && !obj.pairs && /_{3,}|\[\s*\.{2,}\s*\]/.test(promptLine)) {
      obj.type = 'fill_blank';
    }

    objects.push(obj);
  }

  return objects;
}

// ============================================================================
// Public Entry Point
// ============================================================================

export async function parseQuestionImport(
  rawText: string,
  options: ImportParseOptions = {}
): Promise<ImportParseResult> {
  const trimmed = rawText.trim();
  const emptySummary = {
    total: 0,
    ready: 0,
    needsReview: 0,
    invalid: 0,
    duplicatesInExam: 0,
    duplicatesInInput: 0,
  };
  if (!trimmed) {
    return { items: [], format: 'text', notes: [], summary: emptySummary };
  }

  const existingFingerprints = await buildExistingFingerprintSet(options.existingQuestions ?? []);
  const jsonAttempt = parseJsonLenient(trimmed);

  const entries: FoundEntry[] = [];
  const notes: string[] = [];
  let format: 'json' | 'text' = 'text';

  if (jsonAttempt.ok && jsonAttempt.value !== undefined) {
    collectQuestionObjects(jsonAttempt.value, null, entries, 0);
    if (entries.length > 0) {
      format = 'json';
      notes.push(...jsonAttempt.notes);
    }
  }

  if (entries.length === 0) {
    const textObjs = parsePlainTextToObjects(trimmed, options.defaultUnitTag ?? 'عام');
    for (const o of textObjs) {
      entries.push({ q: o, unitFromTree: null });
    }
    format = 'text';
  }

  const items: ImportedQuestionCandidate[] = [];
  const seenInInput = new Map<string, { displayNum: number; index: number; unitTag?: string }>();
  let duplicatesInInput = 0;

  for (let i = 0; i < entries.length && i < MAX_QUESTIONS; i++) {
    const candidate = await buildCandidateFromObj(entries[i], i, options, existingFingerprints);
    const firstSeen = seenInInput.get(candidate.fingerprint);
    if (firstSeen) {
      duplicatesInInput++;
      if (options.keepInFileDuplicates) {
        items.push({
          ...candidate,
          isDuplicateInInput: true,
          duplicateOfIndex: firstSeen.index,
          duplicateOfUnitTag: firstSeen.unitTag,
        });
      }
      continue;
    }
    seenInInput.set(candidate.fingerprint, {
      displayNum: items.length + 1,
      index: candidate.index,
      unitTag: candidate.question.unitTag,
    });
    items.push(candidate);
  }

  if (duplicatesInInput > 0) {
    notes.push(
      options.keepInFileDuplicates
        ? `تم اكتشاف ${duplicatesInInput} سؤال مكرر داخل نفس الملف — يمكنك استعراضها من تبويب «مكرر داخل الملف» وتقرير إضافتها أو تخطيها.`
        : `تم تجاهل ${duplicatesInInput} سؤال مكرر داخل نفس الملف تلقائياً.`
    );
  }

  const summary = {
    total: items.length,
    ready: items.filter((i) => i.status === 'ready').length,
    needsReview: items.filter((i) => i.status === 'needs_review').length,
    invalid: items.filter((i) => i.status === 'invalid').length,
    duplicatesInExam: items.filter((i) => i.isDuplicateInExam).length,
    duplicatesInInput,
  };

  return { items, format, notes, summary };
}
