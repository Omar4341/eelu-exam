import { ACADEMIC_YEARS } from '../data/academicYears';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { TicketCategory, UserProfile } from '../types/domain';

export type SupportBotMode = 'general' | 'change_year';

export interface SupportTicketDraft {
  subject: string;
  category: TicketCategory;
  body: string;
}

export type SupportBotAction =
  | {
      type: 'select_year';
      currentYearId: number | null;
      availableYears: Array<{ id: number; nameAr: string; shortLabel: string }>;
    }
  | {
      type: 'confirm_auto_year_change';
      fromYearId: number | null;
      toYearId: number;
      toYearName: string;
    }
  | {
      type: 'escalate_human';
      label: string;
      prefill: SupportTicketDraft;
    };

export interface SupportBotMessage {
  id: string;
  sender: 'bot' | 'user' | 'system';
  text: string;
  createdAt: string;
  action?: SupportBotAction;
  resolved?: boolean;
  sourceLabel?: string;
}

export interface SupportBotUserContext {
  user: UserProfile;
  pendingEssayAttempts: Array<{ examTitle: string; submittedAt?: string | null }>;
  inProgressAttempts: Array<{ examTitle: string; answeredCount: number }>;
  availableCatalog?: Array<{ folderTitle: string; folderCode?: string; examTitles: string[] }>;
}

export interface SupportBotReply {
  text: string;
  action?: SupportBotAction;
  sourceLabel?: string;
  suggestedEscalation?: boolean;
}

interface KnowledgeChunk {
  id: string;
  title: string;
  keywords: Array<{ term: string; weight: number }>;
  answer: string;
  category: TicketCategory;
  offerEscalation?: boolean;
}

/**
 * Local RAG knowledge chunks about Etqan platform policies & features.
 * SECURITY: Never includes exam answer keys, rubrics, or other students' data.
 * When Supabase + Gemini Edge Function (`support-assistant`) is enabled,
 * this same async `supportBotService.ask` signature swaps to the server endpoint.
 */
const SUPPORT_KB_CHUNKS: KnowledgeChunk[] = [
  {
    id: 'offline_resume',
    title: 'الحفظ التلقائي وانقطاع الإنترنت',
    keywords: [
      { term: 'النت فصل', weight: 4 },
      { term: 'انقطع النت', weight: 4 },
      { term: 'فصل النت', weight: 4 },
      { term: 'انترنت', weight: 3 },
      { term: 'اوفلاين', weight: 3 },
      { term: 'بدون نت', weight: 4 },
      { term: 'قفلت الصفحه', weight: 4 },
      { term: 'ريفرش', weight: 3 },
      { term: 'اجاباتي ضاعت', weight: 4 },
      { term: 'استكمال الامتحان', weight: 4 },
      { term: 'حفظ تلقائي', weight: 3 },
      { term: 'انقطع', weight: 2 },
      { term: 'ضاعت', weight: 2 },
      { term: 'فصل', weight: 2 },
    ],
    answer:
      'كل إجابة تختارها تُحفظ فوراً على جهازك وتتم مزامنتها تلقائياً عند تغيير السؤال أو كل بضع ثوانٍ. لو النت فصل أو الصفحة اتقفلت، ادخل على نفس الاختبار تاني وهتلاقي كل إجاباتك محفوظة في مكانها وتقدر تكمّل من نفس النقطة.',
    category: 'technical',
  },
  {
    id: 'attachments_upload',
    title: 'رفع الصور والمرفقات',
    keywords: [
      { term: 'svg', weight: 5 },
      { term: 'png', weight: 4 },
      { term: 'jpg', weight: 4 },
      { term: 'يرفع صوره', weight: 5 },
      { term: 'يرفع الصوره', weight: 5 },
      { term: 'رفع صوره', weight: 4 },
      { term: 'ارفاق صوره', weight: 4 },
      { term: 'مش بيرفع', weight: 4 },
      { term: 'حجم الصوره', weight: 4 },
      { term: 'مرفق', weight: 3 },
      { term: 'صوره', weight: 2 },
      { term: 'الصوره', weight: 2 },
    ],
    answer:
      'المنصة تقبل رفع الصور بصيغة PNG أو JPG فقط وبحد أقصى 2 ميجابايت للمرفق، ويُمنع رفع ملفات SVG لأسباب أمنية. لو الصورة حجمها أكبر من 2 ميجابايت، صغّرها أو التقط لقطة شاشة بصيغة JPG وجرّب تاني.',
    category: 'technical',
  },
  {
    id: 'exam_issue_report',
    title: 'مشكلة في سؤال أو اختبار',
    keywords: [
      { term: 'سؤال غلط', weight: 5 },
      { term: 'خطا في سؤال', weight: 5 },
      { term: 'خطا في السؤال', weight: 5 },
      { term: 'مشكله في الامتحان', weight: 5 },
      { term: 'مشكله في الاختبار', weight: 5 },
      { term: 'الاجابه الصحيحه غلط', weight: 5 },
      { term: 'الامتحان مش بيفتح', weight: 5 },
      { term: 'الاختبار مقفول', weight: 4 },
      { term: 'الوقت خلص', weight: 4 },
      { term: 'ابلاغ عن خطا', weight: 4 },
      { term: 'بلغ عن خطا', weight: 4 },
    ],
    answer:
      'لو لاحظت خطأ في سؤال أو مشكلة داخل اختبار معين، تقدر تفتح صفحة نتيجة الاختبار وتضغط «مشكلة في الامتحان» فيترفق اسم الاختبار ورقم محاولتك تلقائياً للأدمن. وتقدر كمان تفتح تذكرة للأدمن من هنا مباشرة وتكتب رقم السؤال.',
    category: 'exam_issue',
    offerEscalation: true,
  },
  {
    id: 'grading_system',
    title: 'التصحيح وتوزيع الدرجات والمقالي',
    keywords: [
      { term: 'توزيع الدرجات', weight: 5 },
      { term: 'حساب الدرجه', weight: 5 },
      { term: 'مراجعه درجه', weight: 5 },
      { term: 'درجتي غلط', weight: 5 },
      { term: 'التصحيح التلقائي', weight: 4 },
      { term: 'تصحيح المقالي', weight: 4 },
      { term: 'بانتظار التصحيح', weight: 4 },
      { term: 'الدرجه النهائيه', weight: 4 },
      { term: 'درجتي', weight: 3 },
      { term: 'الدرجه', weight: 2 },
      { term: 'درجات', weight: 2 },
      { term: 'تصحيح', weight: 2 },
      { term: 'نتيجتي', weight: 2 },
    ],
    answer:
      'الأسئلة الموضوعية (الاختيار، صح/خطأ، الإكمال، والتوصيل) بتتصحح تلقائياً بمجرد التسليم. أما الأسئلة المقالية فتظهر بحالة «بانتظار التصحيح» لحد ما يراجعها الأدمن، وأول ما تتصحح بتتحدث درجتك النهائية ويوصلك إشعار فوري. لو حابب تطلب مراجعة درجة اختبار محدد، أقدر أحوّلك للأدمن الآن.',
    category: 'grade_review',
    offerEscalation: true,
  },
  {
    id: 'exam_review_translation',
    title: 'مراجعة الإجابات والترجمة والتحقق الفوري',
    keywords: [
      { term: 'ترجمه السؤال', weight: 5 },
      { term: 'ترجمه', weight: 4 },
      { term: 'التحقق الفوري', weight: 5 },
      { term: 'تغيير الاجابه', weight: 4 },
      { term: 'اغير اجابتي', weight: 4 },
      { term: 'شرح الاجابه', weight: 4 },
      { term: 'شرح السؤال', weight: 4 },
      { term: 'مراجعه الاجابات', weight: 4 },
    ],
    answer:
      'يمكنك تفعيل ترجمة السؤال للعربية داخل شاشة الاختبار، وبعد التسليم تظهر لك صفحة النتائج كاملة متضمنةً ملخص الإجابات والشرح لكل سؤال. لاحظ أنه عند تفعيل التحقق الفوري وتأكيد إجابة سؤال، يتم تثبيت الإجابة فوراً ولا يمكن تعديلها بعد ذلك.',
    category: 'exam_issue',
  },
  {
    id: 'guest_mode',
    title: 'وضع الزائر وحفظ المحاولات',
    keywords: [
      { term: 'وضع الزائر', weight: 5 },
      { term: 'زائر', weight: 4 },
      { term: 'جيست', weight: 4 },
      { term: 'guest', weight: 4 },
      { term: 'المواد مقفوله', weight: 4 },
      { term: 'مواد مش ظاهره', weight: 4 },
      { term: 'مش ظاهر عندي', weight: 3 },
    ],
    answer:
      'في وضع الزائر تقدر تتصفح المواد والاختبارات اللي يتيحها الأدمن للزوار فقط، ولا يتم حفظ محاولاتك أو درجاتك بعد الخروج. سجّل الدخول بحسابك لتظهر لك كل مواد فرقتك الدراسية وتُحفظ نتائجك بالكامل.',
    category: 'general',
  },
  {
    id: 'account_login',
    title: 'الحساب وتسجيل الدخول',
    keywords: [
      { term: 'كلمه السر', weight: 5 },
      { term: 'الباسورد', weight: 5 },
      { term: 'باسورد', weight: 4 },
      { term: 'تسجيل الدخول', weight: 4 },
      { term: 'حساب جوجل', weight: 4 },
      { term: 'تغيير الاسم', weight: 4 },
      { term: 'الايميل', weight: 3 },
      { term: 'تعديل بياناتي', weight: 4 },
    ],
    answer:
      'تقدر تدخل بحسابك الجامعي أو حساب Google من صفحة تسجيل الدخول. لو محتاج تعدّل اسمك أو بيانات حسابك أو واجهتك مشكلة في الدخول، أقدر أحوّلك لأدمن المنصة لمراجعة حسابك.',
    category: 'technical',
    offerEscalation: true,
  },
];

function normalizeArabic(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\s+/g, ' ')
    .trim();
}

export function getYearNameAr(yearId: number | null | undefined): string {
  return ACADEMIC_YEARS.find((y) => y.id === yearId)?.nameAr ?? 'غير محددة';
}

const YEAR_TOKENS: Array<{ id: number; patterns: RegExp[] }> = [
  { id: 1, patterns: [/\b1\b/, /الاولي/, /اولي/, /سنه اولي/, /فرقه 1/, /الفرقه 1/] },
  { id: 2, patterns: [/\b2\b/, /الثانيه/, /التانيه/, /ثانيه/, /تانيه/, /فرقه 2/, /الفرقه 2/] },
  { id: 3, patterns: [/\b3\b/, /الثالثه/, /التالته/, /ثالثه/, /تالته/, /فرقه 3/, /الفرقه 3/] },
  { id: 4, patterns: [/\b4\b/, /الرابعه/, /رابعه/, /فرقه 4/, /الفرقه 4/] },
];

function parseSingleYearToken(token: string): number | null {
  if (token === '1' || token.includes('اول')) return 1;
  if (token === '2' || token.includes('ثاني') || token.includes('تاني')) return 2;
  if (token === '3' || token.includes('ثالث') || token.includes('تالت')) return 3;
  if (token === '4' || token.includes('رابع')) return 4;
  return null;
}

/**
 * Smartly extracts the requested target academic year from Arabic/English text.
 * Handles sentences mentioning both the mistaken year and real year, e.g.:
 * "عملت فرقة تانية بالغلط وانا فرقة اولى" -> returns 1 (when currentYearId === 2).
 */
export function extractTargetAcademicYear(
  rawText: string,
  currentYearId: number | null
): number | null {
  const norm = normalizeArabic(rawText);

  // 1. Prefer explicit destination phrases ("وانا فرقة اولى", "تحويل الى فرقة 3", "المفروض رابعة")
  const destRe =
    /(?:وانا|انا|المفروض|حولني|احول|تحويل|انقلني|الي|لـ|ل|في|علي|عايز)\s+(?:ال)?(?:فرقه|فرقتي|سنه)?\s*(الاولي|اولي|الثانيه|التانيه|ثانيه|تانيه|الثالثه|التالته|ثالثه|تالته|الرابعه|رابعه|[1-4])\b/g;
  const destMatches: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = destRe.exec(norm)) !== null) {
    const parsed = parseSingleYearToken(m[1]);
    if (parsed !== null) destMatches.push(parsed);
  }
  const destNonCurrent = destMatches.filter((id) => id !== currentYearId);
  if (destNonCurrent.length > 0) return destNonCurrent[destNonCurrent.length - 1];
  if (destMatches.length > 0) return destMatches[destMatches.length - 1];

  // 2. Scan all mentioned years and pick the one different from currentYearId
  const mentioned: number[] = [];
  for (const yt of YEAR_TOKENS) {
    if (yt.patterns.some((re) => re.test(norm))) {
      mentioned.push(yt.id);
    }
  }
  const nonCurrent = mentioned.filter((id) => id !== currentYearId);
  if (nonCurrent.length === 1) return nonCurrent[0];
  if (nonCurrent.length > 1) return nonCurrent[nonCurrent.length - 1];
  if (mentioned.length === 1) return mentioned[0];

  return null;
}

export function isConfirmationText(rawText: string): boolean {
  const norm = normalizeArabic(rawText);
  return /^(نعم|ايوه|ايوا|اه|اكيد|موافق|تاكيد|تمام|حولني|نفذ|اوك|ok|yes)$/.test(norm);
}

function isPureGreeting(norm: string): boolean {
  return (
    norm.length <= 28 &&
    /^(اهلا|اهلين|السلام عليكم|سلام عليكم|سلام|مرحبا|ازيك|ازيكم|عامل ايه|هاي|هلو|صباح الخير|مساء الخير|الو|hi|hello)/.test(
      norm
    )
  );
}

function isThanksOrClosing(norm: string): boolean {
  return (
    norm.length <= 36 &&
    /(شكرا|تسلم|متشكر|الف شكر|يعطيك العافيه|خلاص اتحلت|اتحلت|تمام شكرا|كده تمام|ربنا يبارك)/.test(
      norm
    )
  );
}

function isCatalogQueryIntent(norm: string): boolean {
  const hasCatalogNoun =
    /(امتحان|امتحانات|اختبار|اختبارات|كويز|كويزات|ماده|مواد|مجلد|مجلدات|فولدر|فولدرات)/.test(norm);
  const hasAvailabilityCue =
    /(متاح|متاحه|متاحلي|متاح ليا|متاح لي|موجود|موجوده|عندي|فيها|ايه اللي|اي اللي|اي الامتحان|ايه الامتحان|قائمه|عرض)/.test(
      norm
    );
  return hasCatalogNoun && hasAvailabilityCue;
}

function isAcademicYearChangeIntent(norm: string): boolean {
  const hasYearNoun = /(فرقه|فرقتي|الفرقه|سنه|سنتي|السنه الدراسيه|الصف الدراسي|الدفعه)/.test(norm);
  const hasExplicitChangeVerb =
    /(تغيير|تغير|غير|اغير|نغير|تعديل|اعدل|غلط|بالغلط|غلطت|خطا|حول|احول|تحويل|انقل|نقل|بدل|ابدل|تبديل|مش فرقتي|عملت.*غلط|سجلت.*غلط|اخترت.*غلط)/.test(
      norm
    );

  // Questions asking about available exams/folders in the student's year must NEVER trigger year change
  if (isCatalogQueryIntent(norm) && !hasExplicitChangeVerb) {
    return false;
  }

  if (hasYearNoun && hasExplicitChangeVerb) {
    return true;
  }

  // Handle implicit self-correction statements like "أنا رابعة مش تانية" or "عملت تانية وأنا أولى"
  const hasMistakenIdentity =
    /(عملت|اخترت|سجلت|مش|بدل)/.test(norm) &&
    /(اولي|ثانيه|تانيه|ثالثه|تالته|رابعه|[1-4])/.test(norm);
  return hasMistakenIdentity && !isCatalogQueryIntent(norm);
}

function isHumanEscalationIntent(norm: string): boolean {
  return /(عنصر بشري|بشري|موظف|شخص حقيقي|كلم حد|اتكلم مع|حولني للادمن|حولني لعنصر|افتح تذكره|فتح تذكره|اعمل تذكره|ابعت شكوي|ارسل شكوي|تواصل مع الادمن|تواصل مع ادمن|كلم الادمن|كلم ادمن|عايز الادمن)/.test(
    norm
  );
}

function isPendingEssayIntent(norm: string): boolean {
  return /(مقالي|المقالي|معلق|بانتظار التصحيح|متصححش|لم يصحح|درجه المقالي)/.test(norm);
}

function isAttemptResumeIntent(norm: string): boolean {
  return /(امتحان مفتوح|محاوله مفتوحه|النت فصل|انقطع النت|قفلت الصفحه|اكمل الامتحان|استكمال)/.test(
    norm
  );
}

export function buildHandoffDraft(
  messages: SupportBotMessage[],
  user: UserProfile,
  overrideCategory?: TicketCategory,
  overrideSubject?: string
): SupportTicketDraft {
  const userMsgs = messages
    .filter((m) => m.sender === 'user')
    .map((m) => m.text.trim())
    .filter(Boolean);

  const combined = normalizeArabic(userMsgs.join(' '));
  let category: TicketCategory = overrideCategory ?? 'general';
  if (!overrideCategory) {
    if (/(درجه|تصحيح|مقالي)/.test(combined)) category = 'grade_review';
    else if (/(امتحان|اختبار|سؤال)/.test(combined)) category = 'exam_issue';
    else if (/(نت|خطا|صوره|رفع|لا يعمل|باج)/.test(combined)) category = 'technical';
  }

  const subject =
    overrideSubject ??
    (isAcademicYearChangeIntent(combined)
      ? `طلب تغيير الفرقة الدراسية (${getYearNameAr(user.academicYearId)})`
      : userMsgs[0]?.slice(0, 72) || 'طلب مساعدة من الدعم الفني');

  const body =
    userMsgs.length > 0
      ? `ملخص المحادثة مع المساعد الذكي:\n${userMsgs.map((t, i) => `${i + 1}) ${t}`).join('\n')}\n\nالفرقة الحالية: ${getYearNameAr(user.academicYearId)}`
      : '';

  return { subject, category, body };
}

export function createInitialBotMessages(
  mode: SupportBotMode,
  user: UserProfile
): SupportBotMessage[] {
  const firstName = user.fullName.split(' ')[0] || 'صديقي';
  const currentYearName = getYearNameAr(user.academicYearId);
  const now = new Date().toISOString();

  if (mode === 'change_year') {
    if (user.academicYearAutoChangedAt && user.role !== 'admin') {
      return [
        {
          id: `bot-init-${Date.now()}`,
          sender: 'bot',
          createdAt: now,
          sourceLabel: 'سياسة الفرقة الدراسية',
          text: `أهلاً يا ${firstName} 👋\nفرقتك الحالية هي **${currentYearName}**.\nلاحظت إنك استخدمت ميزة التصحيح التلقائي للفرقة مرة واحدة مسبقاً، لذلك أي تعديل إضافي يحتاج مراجعة سريعة من أدمن المنصة.\nاضغط الزر بالأسفل لإرسال الطلب مباشرة للأدمن:`,
          action: {
            type: 'escalate_human',
            label: 'إرسال طلب تغيير الفرقة للأدمن',
            prefill: {
              subject: `طلب تغيير الفرقة الدراسية (الحالية: ${currentYearName})`,
              category: 'general',
              body: `أرغب في تعديل فرقتي الدراسية من ${currentYearName} إلى الفرقة: (اكتب الفرقة المطلوبة وسبب التعديل هنا).`,
            },
          },
        },
      ];
    }

    return [
      {
        id: `bot-init-${Date.now()}`,
        sender: 'bot',
        createdAt: now,
        sourceLabel: 'التصحيح التلقائي للفرقة',
        text: `أهلاً يا ${firstName} 👋\nفرقتك المسجلة حالياً هي **${currentYearName}**.\nلو اخترتها بالغلط، أقدر أصححها لك **تلقائياً وفي نفس اللحظة** (متاحة لمرة واحدة لكل طالب) ويُغلق الطلب فوراً!\nاختر فرقتك الصحيحة من الأزرار بالأسفل أو اكتب لي:`,
        action: {
          type: 'select_year',
          currentYearId: user.academicYearId,
          availableYears: ACADEMIC_YEARS,
        },
      },
    ];
  }

  return [
    {
      id: `bot-init-${Date.now()}`,
      sender: 'bot',
      createdAt: now,
      text: `أهلاً يا ${firstName} 👋 أنا المساعد الذكي لمنصة إتقان.\nأقدر أساعدك فوراً في:\n• تصحيح الفرقة الدراسية تلقائياً لو اخترتها بالغلط\n• متابعة حالة تصحيح الأسئلة المقالية أو الامتحانات المفتوحة\n• الإجابة عن أي استفسار بخصوص المنصة\nولو المشكلة محتاجة أدمن المنصة، هحوّلك لعنصر بشري في ضغطة واحدة.`,
    },
  ];
}

/**
 * Single async entry point for the Support RAG Bot.
 * Currently runs locally with structured Arabic RAG + safe tool proposals;
 * swap the body with `supabase.functions.invoke('support-assistant', ...)`
 * backed by Gemini Flash-Lite later without changing any UI component.
 */
export const supportBotService = {
  async ask(
    userMessage: string,
    ctx: SupportBotUserContext,
    history: SupportBotMessage[] = []
  ): Promise<SupportBotReply> {
    const trimmed = userMessage.trim();
    const norm = normalizeArabic(trimmed);
    const { user } = ctx;
    const firstName = user.fullName.split(' ')[0] || 'صديقي';

    // 1. Friendly Greeting / Thanks
    if (isPureGreeting(norm)) {
      return {
        text: `أهلاً بيك يا ${firstName} 👋 منوّر إتقان! قولي إيه المشكلة أو الاستفسار اللي بيواجهك وهساعدك فوراً، أو اختار من الأسئلة السريعة تحت.`,
      };
    }

    if (isThanksOrClosing(norm)) {
      return {
        text: `العفو يا ${firstName}! تحت أمرك في أي وقت وبالتوفيق في امتحاناتك 🎓 لو احتجت أي حاجة تانية اكتب لي هنا أو افتح تذكرة للأدمن.`,
      };
    }

    // 2. Direct request for human agent
    if (isHumanEscalationIntent(norm) && !isAcademicYearChangeIntent(norm)) {
      return {
        text: 'تحت أمرك! جهزتلك تذكرة دعم جاهزة بملخص رسالتك عشان يتواصل معاك أدمن المنصة في أقرب وقت.',
        suggestedEscalation: true,
        action: {
          type: 'escalate_human',
          label: 'فتح تذكرة مع أدمن المنصة الآن',
          prefill: buildHandoffDraft(
            [
              ...history,
              {
                id: 'tmp',
                sender: 'user',
                text: trimmed,
                createdAt: new Date().toISOString(),
              },
            ],
            user
          ),
        },
      };
    }

    // 3. Academic Year Correction Tool (highest business priority!)
    const lastBotMsg = [...history].reverse().find((m) => m.sender === 'bot');
    const lastBotAskedForYear = lastBotMsg?.action?.type === 'select_year';
    const extractedYear = extractTargetAcademicYear(trimmed, user.academicYearId);

    if (isAcademicYearChangeIntent(norm) || (lastBotAskedForYear && extractedYear !== null)) {
      if (user.academicYearAutoChangedAt && user.role !== 'admin') {
        const targetText = extractedYear ? `إلى ${getYearNameAr(extractedYear)}` : '';
        return {
          text: `فهمتك! لأنك استخدمت التصحيح التلقائي للفرقة مرة واحدة مسبقاً، لازم أدمن المنصة يراجع طلب التحويل ${targetText}. جهزتلك الطلب جاهز للإرسال بضغطة واحدة:`,
          sourceLabel: 'سياسة الفرقة الدراسية',
          action: {
            type: 'escalate_human',
            label: 'إرسال طلب تغيير الفرقة للأدمن',
            prefill: {
              subject: `طلب تغيير الفرقة الدراسية ${targetText}`.trim(),
              category: 'general',
              body: `رسالة الطالب: ${trimmed}\nالفرقة الحالية: ${getYearNameAr(user.academicYearId)}${
                extractedYear ? `\nالفرقة المطلوبة: ${getYearNameAr(extractedYear)}` : ''
              }`,
            },
          },
        };
      }

      if (extractedYear === null) {
        return {
          text: `ولا يهمك يا ${firstName}! فرقتك المسجلة حالياً هي **${getYearNameAr(user.academicYearId)}**.\nاختر فرقتك الصحيحة من الأزرار بالأسفل عشان أحوّلك تلقائياً وأقفل الطلب فوراً:`,
          sourceLabel: 'التصحيح التلقائي للفرقة',
          action: {
            type: 'select_year',
            currentYearId: user.academicYearId,
            availableYears: ACADEMIC_YEARS,
          },
        };
      }

      if (extractedYear === user.academicYearId) {
        return {
          text: `حسابك مسجل بالفعل على **${getYearNameAr(extractedYear)}**! لو تقصد التحويل لفرقة تانية، اختارها من هنا:`,
          sourceLabel: 'التصحيح التلقائي للفرقة',
          action: {
            type: 'select_year',
            currentYearId: user.academicYearId,
            availableYears: ACADEMIC_YEARS,
          },
        };
      }

      const targetName = getYearNameAr(extractedYear);
      return {
        text: `تمام يا ${firstName}، فهمت إنك سجّلت **${getYearNameAr(user.academicYearId)}** بالخطأ ومحتاج تحوّل إلى **${targetName}**.\nأقدر أنفّذ التحويل الآن تلقائياً وأقفل الطلب فوراً (متاحة مرة واحدة لكل طالب). اضغط تأكيد أو اكتب «نعم»:`,
        sourceLabel: 'التصحيح التلقائي للفرقة',
        action: {
          type: 'confirm_auto_year_change',
          fromYearId: user.academicYearId,
          toYearId: extractedYear,
          toYearName: targetName,
        },
      };
    }

    // 4. Pending Essay Status Tool (personalized to current student only)
    if (isPendingEssayIntent(norm)) {
      if (ctx.pendingEssayAttempts.length > 0) {
        const list = ctx.pendingEssayAttempts
          .map((a, idx) => `${idx + 1}. ${a.examTitle}`)
          .join('\n');
        return {
          text: `عندك حالياً ${ctx.pendingEssayAttempts.length} اختبار بانتظار تصحيح الأسئلة المقالية:\n${list}\n\nبمجرد انتهاء الأدمن من التصحيح، هتتحدث درجتك النهائية تلقائياً وهيوصلك إشعار فوري.`,
          sourceLabel: 'متابعة محاولاتك',
        };
      }
      return {
        text: 'راجعت محاولاتك الحالية ومفيش عندك أي اختبار مقالي معلّق حالياً — كل اختباراتك المكتملة تم تصحيحها بالكامل. لو عندك استفسار عن درجة اختبار معين تقدر تفتح تذكرة مراجعة للأدمن.',
        sourceLabel: 'متابعة محاولاتك',
        suggestedEscalation: true,
      };
    }

    // 5. In-Progress / Resume Attempt Check
    if (isAttemptResumeIntent(norm) && ctx.inProgressAttempts.length > 0) {
      const list = ctx.inProgressAttempts
        .map((a) => `• ${a.examTitle} (محفوظ ${a.answeredCount} إجابة)`)
        .join('\n');
      return {
        text: `اطمئن! إجاباتك محفوظة تلقائياً. عندك حالياً اختبارات مفتوحة تقدر تكملها من نفس المكان:\n${list}\n\nافتح الاختبار من صفحتك الرئيسية وهتلاقي كل إجاباتك موجودة.`,
        sourceLabel: 'الحفظ التلقائي والاستكمال',
      };
    }

    // 5.5 Live Server-Side AI Support Assistant (via Worker `/api/ai/support-chat` when online & signed in)
    if (isSupabaseConfigured && supabase) {
      try {
        const { data: sess } = await supabase.auth.getSession();
        const token = sess.session?.access_token;
        if (token) {
          const res = await fetch('/api/ai/support-chat', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              message: trimmed,
              history: history.slice(-8).map((m) => ({
                sender: m.sender,
                text: m.text.slice(0, 500),
              })),
              context: {
                academicYearName: getYearNameAr(user.academicYearId),
                pendingEssayCount: ctx.pendingEssayAttempts.length,
                inProgressCount: ctx.inProgressAttempts.length,
              },
            }),
          });

          if (res.ok) {
            const payload = (await res.json().catch(() => ({}))) as {
              ok?: boolean;
              reply?: string;
              suggestEscalation?: boolean;
            };
            if (payload.ok && payload.reply?.trim()) {
              const aiReply: SupportBotReply = {
                text: payload.reply.trim(),
                sourceLabel: 'المساعد الذكي',
                suggestedEscalation: Boolean(payload.suggestEscalation),
              };
              if (payload.suggestEscalation) {
                aiReply.action = {
                  type: 'escalate_human',
                  label: 'فتح تذكرة لأدمن المنصة',
                  prefill: buildHandoffDraft(
                    [
                      ...history,
                      {
                        id: 'tmp',
                        sender: 'user',
                        text: trimmed,
                        createdAt: new Date().toISOString(),
                      },
                    ],
                    user
                  ),
                };
              }
              return aiReply;
            }
          }
        }
      } catch {
        // Gracefully fall back to local Arabic RAG knowledge chunks if offline
      }
    }

    // 5.8 Offline / Local Catalog Listing (when Worker AI is offline or unconfigured)
    if (isCatalogQueryIntent(norm)) {
      const yearName = getYearNameAr(user.academicYearId);
      const catalog = ctx.availableCatalog ?? [];
      if (catalog.length === 0) {
        return {
          text: `لا توجد حالياً مجلدات أو اختبارات منشورة لـ **${yearName}**. بمجرد إضافة الأدمن اختبارات جديدة ستظهر في صفحتك الرئيسية فوراً.`,
          sourceLabel: 'المواد والاختبارات المتاحة',
        };
      }
      const lines = catalog.map((f) => {
        const label = f.folderCode ? `${f.folderTitle} (${f.folderCode})` : f.folderTitle;
        if (f.examTitles.length === 0) {
          return `• فولدر **${label}**: لا توجد اختبارات منشورة بعد`;
        }
        return `• فولدر **${label}**: ${f.examTitles.map((t) => `«${t}»`).join('، ')}`;
      });
      return {
        text: `المجلدات والاختبارات المتاحة حالياً لـ **${yearName}**:\n${lines.join('\n')}`,
        sourceLabel: 'المواد والاختبارات المتاحة',
      };
    }

    // 6. Weighted Local RAG Retrieval over Platform Knowledge Chunks (Offline Fallback)
    let bestChunk: KnowledgeChunk | null = null;
    let bestScore = 0;
    for (const chunk of SUPPORT_KB_CHUNKS) {
      let score = 0;
      for (const kw of chunk.keywords) {
        if (norm.includes(normalizeArabic(kw.term))) {
          score += kw.weight;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestChunk = chunk;
      }
    }

    if (bestChunk && bestScore >= 2) {
      const reply: SupportBotReply = {
        text: `${bestChunk.answer}\n\nهل ده حل مشكلتك، ولا تحب أحوّلك لعنصر بشري؟`,
        sourceLabel: bestChunk.title,
        suggestedEscalation: true,
      };
      if (bestChunk.offerEscalation) {
        reply.action = {
          type: 'escalate_human',
          label: 'فتح تذكرة لأدمن المنصة',
          prefill: buildHandoffDraft(
            [
              ...history,
              {
                id: 'tmp',
                sender: 'user',
                text: trimmed,
                createdAt: new Date().toISOString(),
              },
            ],
            user,
            bestChunk.category
          ),
        };
      }
      return reply;
    }

    // 7. Polite fallback with instant human escalation
    return {
      text: 'محتاج تفاصيل أكتر أو مراجعة مباشرة من أدمن المنصة عشان أساعدك بدقة في النقطة دي.\nتقدر توضّح المشكلة أكتر هنا، أو تضغط الزر بالأسفل لفتح تذكرة مباشرة مع عنصر بشري بملخص رسالتك.',
      suggestedEscalation: true,
      action: {
        type: 'escalate_human',
        label: 'تحويل المشكلة لعنصر بشري (الأدمن)',
        prefill: buildHandoffDraft(
          [
            ...history,
            {
              id: 'tmp',
              sender: 'user',
              text: trimmed,
              createdAt: new Date().toISOString(),
            },
          ],
          user
        ),
      },
    };
  },
};
