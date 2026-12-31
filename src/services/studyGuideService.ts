import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  ChapterStudyGuide,
  StudyDefinitionItem,
  StudyKeyPoint,
  StudyKeyPointKind,
  StudyKeyPointTable,
  UnitQuickReview,
} from '../types/domain';

function makeLocalId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function asString(v: unknown, maxLen = 4000): string {
  return typeof v === 'string' ? v.trim().slice(0, maxLen) : '';
}

export function normalizeDefinitions(raw: unknown): StudyDefinitionItem[] {
  if (!Array.isArray(raw)) return [];
  const items: StudyDefinitionItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const term = asString(obj.term ?? obj.name ?? obj.concept ?? obj.title, 200);
    const definition = asString(obj.definition ?? obj.meaning ?? obj.desc ?? obj.description, 2500);
    if (!term && !definition) continue;
    const arabicNote = asString(obj.arabicNote ?? obj.arabic_note ?? obj.note ?? obj.hint, 1200);
    const tag = asString(obj.tag ?? obj.category ?? obj.topic, 80);
    const example = asString(obj.example ?? obj.sample, 600);
    items.push({
      id: asString(obj.id, 64) || makeLocalId('def'),
      term: term || definition.slice(0, 60),
      definition: definition || term,
      ...(arabicNote ? { arabicNote } : {}),
      ...(tag ? { tag } : {}),
      ...(example ? { example } : {}),
    });
  }
  return items;
}

function normalizeKeyPointTable(raw: unknown): StudyKeyPointTable | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const rawHeaders = Array.isArray(obj.headers)
    ? obj.headers
    : Array.isArray(obj.columns)
      ? obj.columns
      : null;
  const rawRows = Array.isArray(obj.rows) ? obj.rows : null;
  if (!rawHeaders || !rawRows) return undefined;

  const headers = rawHeaders
    .map((h) => asString(h, 120))
    .filter((h) => h.length > 0)
    .slice(0, 8);
  if (headers.length < 2) return undefined;

  const rows: string[][] = [];
  for (const row of rawRows.slice(0, 40)) {
    if (!Array.isArray(row)) continue;
    const cells = headers.map((_, idx) => asString(row[idx], 800));
    if (cells.some((c) => c.length > 0)) {
      rows.push(cells);
    }
  }
  if (rows.length === 0) return undefined;
  return { headers, rows };
}

function normalizeKeyPointKind(raw: unknown): StudyKeyPointKind | undefined {
  const s = asString(raw, 32).toLowerCase();
  if (s === 'table' || s === 'comparison' || s === 'trap' || s === 'note') {
    return s;
  }
  return undefined;
}

export function normalizeKeyPoints(raw: unknown): StudyKeyPoint[] {
  if (!Array.isArray(raw)) return [];
  const items: StudyKeyPoint[] = [];
  for (const entry of raw) {
    if (typeof entry === 'string' && entry.trim()) {
      items.push({
        id: makeLocalId('kp'),
        title: 'نقطة مهمة',
        body: entry.trim().slice(0, 1500),
      });
      continue;
    }
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const title = asString(obj.title ?? obj.heading ?? obj.label, 160);
    const body = asString(obj.body ?? obj.text ?? obj.content ?? obj.description, 3000);
    const table = normalizeKeyPointTable(obj.table);
    const kind = normalizeKeyPointKind(obj.kind ?? obj.type) ?? (table ? 'table' : undefined);
    const badge = asString(obj.badge ?? obj.tag, 60);
    if (!title && !body && !table) continue;
    items.push({
      id: asString(obj.id, 64) || makeLocalId('kp'),
      title: title || 'نقطة مهمة',
      body: body || (table ? '' : title),
      ...(kind ? { kind } : {}),
      ...(table ? { table } : {}),
      ...(badge ? { badge } : {}),
    });
  }
  return items;
}

export function normalizeUnitReviews(raw: unknown): UnitQuickReview[] {
  if (!Array.isArray(raw)) return [];
  const items: UnitQuickReview[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const unitTag = asString(obj.unitTag ?? obj.unit_tag ?? obj.chapter ?? obj.unit, 160);
    const title = asString(obj.title ?? obj.heading, 200);
    const summary = asString(obj.summary ?? obj.overview ?? obj.description, 3000);
    const rawBullets = Array.isArray(obj.bullets ?? obj.points ?? obj.highlights)
      ? ((obj.bullets ?? obj.points ?? obj.highlights) as unknown[])
      : [];
    const bullets = rawBullets
      .map((b) => asString(b, 800))
      .filter((b) => b.length > 0)
      .slice(0, 20);
    const sqlSyntax = asString(obj.sqlSyntax ?? obj.sql_syntax ?? obj.codeSyntax ?? obj.code_syntax, 3000);
    const rawTraps = Array.isArray(obj.traps ?? obj.warnings)
      ? ((obj.traps ?? obj.warnings) as unknown[])
      : [];
    const traps = rawTraps
      .map((t) => asString(t, 600))
      .filter((t) => t.length > 0)
      .slice(0, 12);
    if (!unitTag && !title) continue;
    items.push({
      unitTag: unitTag || title,
      title: title || `مراجعة سريعة — ${unitTag}`,
      summary,
      bullets,
      ...(sqlSyntax ? { sqlSyntax } : {}),
      ...(traps.length > 0 ? { traps } : {}),
    });
  }
  return items;
}

export function mapStudyGuideRow(row: Record<string, unknown>): ChapterStudyGuide {
  const unitReviews = normalizeUnitReviews(row.unit_reviews);
  return {
    examId: String(row.exam_id ?? row.folder_id ?? ''),
    title: asString(row.title, 200) || 'ملخص وتعريفات الامتحان',
    subtitle: asString(row.subtitle, 300),
    overview: asString(row.overview, 4000),
    definitions: normalizeDefinitions(row.definitions),
    keyPoints: normalizeKeyPoints(row.key_points),
    ...(unitReviews.length > 0 ? { unitReviews } : {}),
    isPublished: row.is_published !== false,
    allowGuest: Boolean(row.allow_guest),
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : new Date().toISOString(),
  };
}

export interface ParsedStudyGuideImport {
  title?: string;
  subtitle?: string;
  overview?: string;
  definitions: StudyDefinitionItem[];
  keyPoints: StudyKeyPoint[];
}

export function parseStudyGuideJson(raw: string): {
  ok: true;
  data: ParsedStudyGuideImport;
} | {
  ok: false;
  error: string;
} {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (!cleaned) {
    return { ok: false, error: 'يرجى لصق كود JSON أولاً.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return {
      ok: false,
      error: 'صيغة JSON غير صحيحة. تأكد من عدم وجود نص إضافي قبل أو بعد الأقواس { } أو [ ].',
    };
  }

  if (Array.isArray(parsed)) {
    const definitions = normalizeDefinitions(parsed);
    if (definitions.length === 0) {
      return { ok: false, error: 'المصفوفة لا تحتوي على تعريفات صالحة (يجب وجود term و definition).' };
    }
    return { ok: true, data: { definitions, keyPoints: [] } };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'يجب أن يكون JSON كائناً أو مصفوفة من التعريفات.' };
  }

  const obj = parsed as Record<string, unknown>;
  const definitions = normalizeDefinitions(obj.definitions ?? obj.terms ?? obj.cards ?? obj.items);
  const keyPoints = normalizeKeyPoints(obj.keyPoints ?? obj.key_points ?? obj.notes ?? obj.points);
  const title = asString(obj.title, 200) || undefined;
  const subtitle = asString(obj.subtitle, 300) || undefined;
  const overview = asString(obj.overview ?? obj.summary, 4000) || undefined;

  if (definitions.length === 0 && keyPoints.length === 0 && !overview) {
    return {
      ok: false,
      error: 'لم يتم العثور على تعريفات (definitions) أو نقاط مهمة (keyPoints) أو ملخص (overview) داخل JSON.',
    };
  }

  return {
    ok: true,
    data: { title, subtitle, overview, definitions, keyPoints },
  };
}

export const STUDY_GUIDE_EXTERNAL_LLM_PROMPT = `حول محتوى هذا الشابتر إلى JSON جاهز للاستيراد في منصة إتقان (ETQAN) لملخص الشابتر والتعريفات والجداول المنظمة.
ارجع ONLY كود JSON صالح بدون أي كلام خارج الـ JSON بالشكل ده بالظبط:
{
  "title": "ملخص Chapter X — اسم الشابتر",
  "overview": "ملخص عام للشابتر في 2-4 جمل بالعربي مع إبقاء كل المصطلحات العلمية والتقنية بالإنجليزي",
  "definitions": [
    {
      "term": "المصطلح بالإنجليزي (مثل: OSI Model أو Encapsulation)",
      "definition": "التعريف الدقيق والمختصر للامتحان",
      "arabicNote": "شرح مبسط بالعربي يساعد الطالب يفهمه ويحفظه بسرعة (مع إبقاء المصطلحات بالإنجليزي)",
      "tag": "تصنيف قصير اختياري (مثل: Protocols أو Layer 3)",
      "example": "مثال قصير اختياري"
    }
  ],
  "keyPoints": [
    {
      "title": "TCP vs UDP",
      "kind": "table",
      "badge": "مهم في الامتحان",
      "body": "ملاحظة تمهيدية قصيرة اختيارية قبل الجدول (أو اتركها فارغة)",
      "table": {
        "headers": ["وجه المقارنة", "TCP", "UDP"],
        "rows": [
          ["Reliability", "Reliable, in-order delivery", "Unreliable, unordered"],
          ["Connection", "Connection-oriented (3-way handshake)", "Connectionless (no handshaking)"],
          ["Control", "Flow control & Congestion control", "None"]
        ]
      }
    },
    {
      "title": "فخاخ الامتحان — Exam Traps",
      "kind": "trap",
      "body": "- النقطة الأولى أو الخطأ الشائع في الامتحان\\n- النقطة الثانية اللي الطلبة بتتلخبط فيها"
    },
    {
      "title": "قواعد أو قوانين مهمة",
      "kind": "note",
      "body": "- قاعدة 1 مع المصطلحات بالإنجليزي\\n- قاعدة 2"
    }
  ]
}
قواعد صارمة:
1. أي مقارنة أو تصنيف (مثل TCP vs UDP، الطبقات، البروتوكولات، الأكواد، الأنواع) حطه في "kind": "table" مع "table": { "headers": [...], "rows": [[...]] } عشان يظهر كجدول منظم في الصفحة وفي ملف الـ PDF.
2. أضف عنصر "kind": "trap" بعنوان "فخاخ الامتحان" يجمع أهم اللخبطات اللي بتيجي في الامتحان.
3. استخرج كل التعريفات المهمة للامتحان بدون تكرار، ولا تخترع معلومات غير موجودة في الملف، ولا تترجم المصطلحات التقنية للعربي.
4. لو في أي رمز رياضي أو معادلة وسط الكلام اكتبه داخل $...$ مع ترك مسافة قبله وبعده (مثل $O(n \\log n)$)، وأي كود قصير داخل backticks مثل \`SELECT *\`.`;

async function getAccessToken(): Promise<string | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export const studyGuideService = {
  async upsertStudyGuideRemote(
    guide: ChapterStudyGuide,
    adminUserId: string
  ): Promise<{ ok: true; guide: ChapterStudyGuide } | { ok: false; error: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { ok: true, guide: { ...guide, updatedAt: new Date().toISOString() } };
    }
    const nowIso = new Date().toISOString();
    const { data, error } = await supabase
      .from('exam_study_guides')
      .upsert(
        {
          exam_id: guide.examId,
          title: guide.title.trim() || 'ملخص وتعريفات الامتحان',
          subtitle: guide.subtitle.trim(),
          overview: guide.overview.trim(),
          definitions: guide.definitions,
          key_points: guide.keyPoints,
          unit_reviews: guide.unitReviews ?? [],
          is_published: guide.isPublished,
          allow_guest: guide.allowGuest,
          updated_by: adminUserId,
          updated_at: nowIso,
        },
        { onConflict: 'exam_id' }
      )
      .select('*')
      .single();

    if (error || !data) {
      const msg = error?.message ?? '';
      if (error?.code === '42501' || /rls|policy|forbidden|mfa|aal2/i.test(msg)) {
        return {
          ok: false,
          error: 'يتطلب الحفظ صلاحية أدمن مفعّل بالتحقق بخطوتين (MFA). تأكد من جلستك وحاول مجدداً.',
        };
      }
      return { ok: false, error: 'تعذر حفظ ملخص الامتحان على الخادم. حاول مرة أخرى.' };
    }

    return { ok: true, guide: mapStudyGuideRow(data as Record<string, unknown>) };
  },

  async deleteStudyGuideRemote(
    examId: string
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    if (!isSupabaseConfigured || !supabase) return { ok: true };
    const { error } = await supabase
      .from('exam_study_guides')
      .delete()
      .eq('exam_id', examId);
    if (error) {
      return { ok: false, error: 'تعذر حذف ملخص الامتحان. تأكد من صلاحية الأدمن وMFA.' };
    }
    return { ok: true };
  },

  async extractStudyGuideWithAi(params: {
    file?: File | null;
    text?: string;
    chapterTitle?: string;
  }): Promise<{ ok: true; data: ParsedStudyGuideImport } | { ok: false; error: string }> {
    const token = await getAccessToken();
    if (!token) {
      return { ok: false, error: 'يلزم تسجيل الدخول بحساب الأدمن لاستخدام الاستخراج الذكي.' };
    }

    let response: Response;
    try {
      if (params.file) {
        const form = new FormData();
        form.append('file', params.file);
        if (params.text?.trim()) form.append('text', params.text.trim());
        if (params.chapterTitle?.trim()) form.append('chapterTitle', params.chapterTitle.trim());
        response = await fetch('/api/ai/extract-study-guide', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: form,
        });
      } else {
        response = await fetch('/api/ai/extract-study-guide', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            text: params.text?.trim() ?? '',
            chapterTitle: params.chapterTitle?.trim() ?? '',
          }),
        });
      }
    } catch {
      return { ok: false, error: 'تعذر الاتصال بخدمة الذكاء الاصطناعي. تحقق من الإنترنت.' };
    }

    const payload = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      rawJson?: string;
      error?: string;
    };

    if (!response.ok || !payload.ok || !payload.rawJson) {
      return {
        ok: false,
        error: payload.error ?? 'تعذر استخراج ملخص الشابتر حالياً. حاول مرة أخرى.',
      };
    }

    return parseStudyGuideJson(payload.rawJson);
  },

  async refineDefinitionWithAi(params: {
    term: string;
    definition: string;
    arabicNote?: string;
    example?: string;
    tag?: string;
    mode: 'simplify' | 'arabic_hook' | 'academic' | 'custom';
    instruction?: string;
    chapterTitle?: string;
  }): Promise<
    | { ok: true; item: Omit<StudyDefinitionItem, 'id'> }
    | { ok: false; error: string }
  > {
    const token = await getAccessToken();
    if (!token) {
      return { ok: false, error: 'يلزم تسجيل الدخول بحساب الأدمن لاستخدام التحسين الذكي.' };
    }

    let response: Response;
    try {
      response = await fetch('/api/ai/refine-definition', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(params),
      });
    } catch {
      return { ok: false, error: 'تعذر الاتصال بخدمة الذكاء الاصطناعي.' };
    }

    const payload = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      item?: Omit<StudyDefinitionItem, 'id'>;
      error?: string;
    };

    if (!response.ok || !payload.ok || !payload.item) {
      return {
        ok: false,
        error: payload.error ?? 'تعذر تحسين التعريف حالياً. حاول مرة أخرى.',
      };
    }

    return { ok: true, item: payload.item };
  },
};
