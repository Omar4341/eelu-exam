import { ACADEMIC_YEARS } from '../data/seedData';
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
  keywords: string[];
  answer: string;
  category: TicketCategory;
}

/**
 * Local RAG knowledge chunks about EELU EXAMS platform policies & features.
 * SECURITY: Never includes exam answer keys, rubrics, or other students' data.
 * When Supabase + Gemini Edge Function (`support-assistant`) is enabled,
 * this same async `supportBotService.ask` signature swaps to the server endpoint.
 */
const SUPPORT_KB_CHUNKS: KnowledgeChunk[] = [
  {
    id: 'offline_resume',
    title: 'الحفظ التلقائي وانقطاع الإنترنت',
    keywords: [
      'انقطع',
      'فصل',
      'النت',
      'انترنت',
      'إنترنت',
      'اوفلاين',
      'أوفلاين',
      'قفل',
      'قفلت',
      'ريفرش',
      'تحديث',
      'حفظ',
      'ضاعت',
      'استكمال',
      'اكمل',
    ],
    answer:
      'كل إجابة تختارها تُحفظ فوراً على جهازك وتتم مزامنتها تلقائياً عند تغيير السؤال أو كل بضع ثوانٍ. لو النت فصل أو الصفحة اتقفلت، ادخل على نفس الاختبار وهتلاقي كل إجاباتك في مكانها وتقدر تكمّل من نفس النقطة.',
    category: 'technical',
  },
  {
    id: 'grading_system',
    title: 'التصحيح وتوزيع الدرجات والمقالي',
    keywords: [
      'درجة',
      'درجات',
      'الدرجة',
      'تصحيح',
      'مقالي',
      'المقالي',
      'معلق',
      'معلّق',
      'بانتظار',
      'نتيجة',
      'نتيجتي',
      'مراجعة',
      'غلط',
    ],
    answer:
      'الأسئلة الموضوعية (الاختيار، صح/خطأ، الإكمال، والتوصيل) بتتصحح تلقائياً بمجرد التسليم. أما الأسئلة المقالية فتظهر بحالة «بانتظار التصحيح» لحد ما يراجعها الأدمن، وأول ما تتصحح بيوصلك إشعار فوري بالدرجة النهائية.',
    category: 'grade_review',
  },
  {
    id: 'attachments_upload',
    title: 'رفع الصور والمرفقات',
    keywords: [
      'صورة',
      'صوره',
      'رفع',
      'مرفق',
      'ملف',
      'svg',
      'png',
      'jpg',
      'حجم',
      'ميجا',
      'مش بيرفع',
    ],
    answer:
      'المنصة تقبل رفع صور بصيغة PNG أو JPG فقط وبحد أقصى 2 ميجابايت للمرفق (ويُمنع رفع ملفات SVG لأسباب أمنية). لو الصورة حجمها أكبر، صغّرها أو التقط لقطة شاشة بصيغة JPG وجرّب تاني.',
    category: 'technical',
  },
  {
    id: 'exam_review_translation',
    title: 'مراجعة الإجابات والترجمة والشرح',
    keywords: [
      'شرح',
      'ترجمة',
      'ترجمه',
      'اجابة',
      'إجابة',
      'الاجابات',
      'الإجابات',
      'مراجعة',
      'تحقق',
      'تغيير الاجابة',
    ],
    answer:
      'يمكنك تفعيل ترجمة السؤال للعربية داخل شاشة الاختبار، وبعد تسليم الاختبار تظهر لك صفحة النتائج الكاملة متضمنةً ملخص الإجابات والشرح لكل سؤال. لاحظ أنه في حالة تفعيل التحقق الفوري وتأكيد إجابة سؤال، يتم تثبيت الإجابة ولا يمكن تعديلها بعد ذلك.',
    category: 'exam_issue',
  },
  {
    id: 'guest_mode',
    title: 'وضع الزائر وحفظ المحاولات',
    keywords: ['زائر', 'جيست', 'guest', 'حساب', 'تسجيل', 'مقفول', 'مقفل', 'مش ظاهر'],
    answer:
      'في وضع الزائر يمكنك معاينة المواد والاختبارات التي يتيحها الأدمن للزوار فقط، ولا يتم حفظ محاولاتك أو درجاتك بعد الخروج. سجّل الدخول بحسابك لتظهر لك كل مواد فرقتك الدراسية وتُحفظ نتائجك بالكامل.',
    category: 'general',
  },
  {
    id: 'academic_year_policy',
    title: 'سياسة الفرقة الدراسية',
    keywords: ['فرقة', 'فرقه', 'الفرقة', 'الفرقه', 'سنة', 'سنه', 'تغيير الفرقة', 'نقل'],
    answer:
      'بعد اختيار فرقتك الدراسية يتم تثبيتها على حسابك. لو اخترتها بالخطأ، أقدر أصححها لك تلقائياً الآن (لمرة واحدة فقط)، وبعدها أي تعديل إضافي بيتم عبر طلب يراجعه أدمن المنصة.',
    category: 'general',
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
    /(?:وانا|انا|المفروض|حولني|احول|تحويل|انقلني|الي|لـ|ل|في|علي)\s+(?:ال)?(?:فرقه|سنه)?\s*(الاولي|اولي|الثانيه|التانيه|ثانيه|تانيه|الثالثه|التالته|ثالثه|تالته|الرابعه|رابعه|[1-4])\b/g;
  const destMatches: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = destRe.exec(norm)) !== null) {
    const token = m[1];
    const parsed = parseSingleYearToken(token);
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

function parseSingleYearToken(token: string): number | null {
  if (token === '1' || token.includes('اول')) return 1;
  if (token === '2' || token.includes('ثاني') || token.includes('تاني')) return 2;
  if (token === '3' || token.includes('ثالث') || token.includes('تالت')) return 3;
  if (token === '4' || token.includes('رابع')) return 4;
  return null;
}

function isAcademicYearChangeIntent(norm: string): boolean {
  return (
    /(فرقه|سنه|السنه الدراسيه)/.test(norm) &&
    /(تغيير|تغير|غير|غلط|بالغلط|خطا|حول|تحويل|تعديل|اعدل|نقل|انا|عملت|اخترت|مش)/.test(norm)
  );
}

function isHumanEscalationIntent(norm: string): boolean {
  return /(عنصر بشري|بشري|موظف|شخص حقيقي|كلم حد|اتكلم مع|حولني|افتح تذكره|فتح تذكره|اعمل تذكره|ابعت شكوي|ارسل شكوي|تواصل مع الادمن|تواصل مع ادمن|كلم الادمن|كلم ادمن)/.test(
    norm
  );
}

function isPendingEssayIntent(norm: string): boolean {
  return /(مقالي|المقالي|معلق|بانتظار التصحيح|متصححش|لم يصحح|درجه المقالي)/.test(norm);
}

function isAttemptResumeIntent(norm: string): boolean {
  return /(امتحان مفتوح|محاوله مفتوحه|النت فصل|قفلت الصفحه|اكمل الامتحان|استكمال)/.test(norm);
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
    else if (/(نت|خطا|مشكله|صوره|رفع|لا يعمل|باج)/.test(combined)) category = 'technical';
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
          text: `أهلاً يا ${firstName} 👋\nفرقتك الحالية هي **${currentYearName}**.\nلاحظت إنك استخدمت ميزة التصحيح التلقائي للفرقة مرة واحدة مسبقاً، لذلك أي تعديل إضافي يحتاج مراجعة سريعة من أدمن المنصة.\nاكتب لي الفرقة اللي محتاج تحوّل لها أو اضغط الزر بالأسفل لإرسال الطلب مباشرة للأدمن.`,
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
        text: `أهلاً يا ${firstName} 👋\nفرقتك الحالية المسجلة هي **${currentYearName}**.\nلو اخترتها بالغلط، أقدر أصححها لك **تلقائياً وفي نفس اللحظة** (متاحة لمرة واحدة لكل طالب) ويُغلق الطلب فوراً!\nاختر فرقتك الصحيحة من الأزرار بالأسفل أو اكتب لي اللي حصل:`,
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
      text: `أهلاً يا ${firstName} 👋 أنا المساعد الذكي لمنصة EELU EXAMS.\nأقدر أساعدك فوراً في:\n• تصحيح الفرقة الدراسية تلقائياً لو اخترتها بالغلط\n• متابعة حالة تصحيح الأسئلة المقالية أو الامتحانات المفتوحة\n• الإجابة عن أي استفسار بخصوص المنصة\nولو المشكلة محتاجة أدمن المنصة، هحوّلك لعنصر بشري في ضغطة واحدة.`,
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

    // 1. Direct request for human agent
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

    // 2. Academic Year Correction Tool (handles both explicit requests and quick replies with a year)
    const lastBotAskedForYear =
      history.length > 0 &&
      history[history.length - 1]?.sender === 'bot' &&
      history[history.length - 1]?.action?.type === 'select_year';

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
          text: `ولا يهمك! فرقتك الحالية هي **${getYearNameAr(user.academicYearId)}**. اختر فرقتك الصحيحة من الأزرار بالأسفل عشان أحوّلك فوراً وأقفل الطلب تلقائياً:`,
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
        text: `تمام، فهمت إنك سجّلت **${getYearNameAr(user.academicYearId)}** بالخطأ ومحتاج تحوّل إلى **${targetName}**.\nأقدر أنفّذ التحويل الآن تلقائياً وأغلق الطلب فوراً (متاحة مرة واحدة لكل طالب). هل نؤكد التحويل؟`,
        sourceLabel: 'التصحيح التلقائي للفرقة',
        action: {
          type: 'confirm_auto_year_change',
          fromYearId: user.academicYearId,
          toYearId: extractedYear,
          toYearName: targetName,
        },
      };
    }

    // 3. Pending Essay Status Tool (personalized to current student only)
    if (isPendingEssayIntent(norm)) {
      if (ctx.pendingEssayAttempts.length > 0) {
        const list = ctx.pendingEssayAttempts
          .map((a, idx) => `${idx + 1}. ${a.examTitle}`)
          .join('\n');
        return {
          text: `عندك حالياً ${ctx.pendingEssayAttempts.length} اختبار بانتظار تصحيح الأسئلة المقالية:\n${list}\n\nبمجرد انتهاء الأدمن من تصحيح المقالي، هتتحدث درجتك النهائية تلقائياً وهيوصلك إشعار فوري.`,
          sourceLabel: 'متابعة محاولاتك',
        };
      }
      return {
        text: 'راجعت محاولاتك الحالية ومفيش عندك أي اختبار مقالي معلّق حالياً — كل اختباراتك المكتملة تم تصحيحها بالكامل. لو فيه استفسار عن درجة اختبار معين تقدر تفتح تذكرة مراجعة درجة للأدمن.',
        sourceLabel: 'متابعة محاولاتك',
        suggestedEscalation: true,
      };
    }

    // 4. In-Progress / Resume Attempt Check
    if (isAttemptResumeIntent(norm) && ctx.inProgressAttempts.length > 0) {
      const list = ctx.inProgressAttempts
        .map((a) => `• ${a.examTitle} (محفوظ ${a.answeredCount} إجابة)`)
        .join('\n');
      return {
        text: `اطمئن! إجاباتك محفوظة تلقائياً. عندك حالياً اختبارات مفتوحة تقدر تكملها من نفس المكان:\n${list}\n\nافتح الاختبار من صفحتك الرئيسية وهتلاقي كل إجاباتك موجودة.`,
        sourceLabel: 'الحفظ التلقائي والاستكمال',
      };
    }

    // 5. Local RAG Retrieval over Platform Knowledge Chunks
    let bestChunk: KnowledgeChunk | null = null;
    let bestScore = 0;
    for (const chunk of SUPPORT_KB_CHUNKS) {
      let score = 0;
      for (const kw of chunk.keywords) {
        if (norm.includes(normalizeArabic(kw))) {
          score += kw.length >= 5 ? 2 : 1;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestChunk = chunk;
      }
    }

    if (bestChunk && bestScore >= 1) {
      return {
        text: `${bestChunk.answer}\n\nهل ده حل مشكلتك، ولا تحب أحوّلك لأدمن المنصة؟`,
        sourceLabel: bestChunk.title,
        suggestedEscalation: true,
      };
    }

    // 6. Polite fallback with instant human escalation
    return {
      text: 'محتاج تفاصيل أكتر أو مراجعة مباشرة من أدمن المنصة عشان نساعدك بدقة في النقطة دي.\nتقدر توضّح المشكلة أكتر هنا، أو تضغط الزر بالأسفل لفتح تذكرة مباشرة مع عنصر بشري.',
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
