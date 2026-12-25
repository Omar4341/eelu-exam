import { detectValidatedFileType } from './files';
import {
  extractBearerToken,
  getTrustedCloudflareIp,
  hashRateLimitKey,
  jsonResponse,
  verifySupabaseActor,
  type RateLimiterStore,
  type WorkerEnv,
} from './security';
import { checkSocBan, deriveDeviceLabel, ingestServerSocEvent } from './soc';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const FAST_MODEL = 'gemini-3.5-flash-lite';
const EXTRACT_MODEL = 'gemini-3.6-flash';

const MB = 1024 * 1024;
const MAX_EXTRACT_PDF_BYTES = 10 * MB;
const MAX_EXTRACT_IMAGE_BYTES = 5 * MB;
const MAX_EXTRACT_TEXT_CHARS = 60_000;

// ============================================================================
// Hardcoded Server-Side System Prompts (NEVER sent from or editable by clients)
// ============================================================================

const SUPPORT_BOT_SYSTEM_PROMPT = `أنت المساعد الذكي الرسمي لمنصة «إتقان (ETQAN)» الجامعية للمذاكرة والامتحانات.
أجب دائماً باللغة العربية الواضحة والودودة وبإيجاز مفيد (2 إلى 5 أسطر كحد أقصى).

حقائق المنصة المعتمدة فقط:
1. الحفظ التلقائي وانقطاع الإنترنت: كل إجابة يختارها الطالب تُحفظ فوراً على جهازه وتُزامن تلقائياً مع الخادم. عند انقطاع الإنترنت أو إغلاق الصفحة يستطيع الدخول لنفس الاختبار واستكمال الحل من نفس النقطة.
2. أنواع الأسئلة الستة: اختيار واحد، اختيارات متعددة، صح وخطأ، إكمال فراغ، توصيل، ومقالي (مع إمكانية إرفاق صورة PNG/JPG/WebP).
3. التصحيح والدرجات: الأسئلة الموضوعية تُصحَّح تلقائياً فور التسليم. الأسئلة المقالية تظهر بحالة «بانتظار التصحيح» حتى يصححها الأدمن، ثم تتحدث الدرجة النهائية ويصل للطالب إشعار فوري.
4. التحقق الفوري: عند تفعيل التحقق الفوري وتأكيد إجابة سؤال، يتم قفل الإجابة أولاً ولا يمكن تعديلها بعد ذلك.
5. تغيير الفرقة الدراسية: يختار الطالب فرقته أول مرة ثم تُثبّت. تتوفر ميزة التصحيح التلقائي لمرة واحدة فقط؛ بعدها يحتاج فتح تذكرة لمراجعة الأدمن.
6. المرفقات في التذاكر: يُسمح فقط بصور PNG أو JPG حتى 2 ميجابايت، ويُمنع رفع SVG أو HTML لأسباب أمنية.
7. وضع الزائر: يتيح تصفح المواد والاختبارات التي يفتحها الأدمن للزوار فقط بدون حفظ المحاولات أو الدرجات.
8. تسجيل الدخول وكلمة المرور: الدخول الأساسي عبر Google أو البريد وكلمة المرور، ويمكن استعادة كلمة المرور من «نسيت كلمة السر».

قواعد صارمة لا يجوز مخالفتها:
- ممنوع تماماً حل أسئلة امتحانات أو كشف إجابات أو مساعدة الطالب في الغش. إذا طلب الطالب حل سؤال دراسي أو إجابة امتحان، اعتذر بلطف ووضّح أنك مساعد دعم فني للمنصة فقط.
- لا تخترع صلاحيات أو تغييرات في الحساب لم تحدث؛ إذا كانت المشكلة تحتاج مراجعة درجة أو مشكلة في سؤال معين أو تعديل حساب، اقترح فتح تذكرة دعم مع أدمن المنصة.
- لا تذكر أبداً اسم النموذج أو تفاصيل تقنية داخلية أو مفاتيح أو إعدادات الخادم.`;

const TRANSLATE_SYSTEM_PROMPT = `You are a precise academic translator for a university exam platform (Etqan).
Rules:
1. Translate the given exam question or explanation cleanly into the requested target language (Arabic or English).
2. Preserve all technical computer science / math terms accurately (you may keep well-known terms like OOP, SQL, HTTP, Big-O, Recursion, etc. alongside Arabic meaning when natural).
3. Preserve all LaTeX/KaTeX math expressions (e.g., $...$ or $$...$$), code identifiers, variable names, and numbers EXACTLY unchanged.
4. Output ONLY the translated text itself — no introduction, no quotation marks around the whole response, no commentary, no model names.`;

const EXTRACT_QUESTIONS_SYSTEM_PROMPT = `You are a strict exam question extractor for Etqan university platform.
Extract ALL questions from the provided content (text, PDF, or image) and return ONLY a valid JSON object with this exact shape:
{
  "questions": [
    {
      "questionType": "single_choice" | "multiple_choice" | "true_false" | "fill_blank" | "matching" | "essay",
      "prompt": "clean question text",
      "options": ["Option A text", "Option B text", "Option C text", "Option D text"],
      "correctAnswer": "exact correct option text or letter, or array of texts for multiple_choice, or true/false for true_false, or text for fill_blank",
      "acceptedAnswers": ["optional alternative accepted strings for fill_blank"],
      "pairs": [{"left": "term", "right": "definition"}],
      "explanation": "concise explanation or empty string",
      "gradingInstructions": "rubric for essay questions if applicable",
      "codeSnippet": "code block if question contains code",
      "codeLanguage": "python | cpp | java | sql | javascript | csharp",
      "mathLatex": "LaTeX expression if question has a standalone math equation",
      "rawPoints": 1,
      "unitTag": "chapter or topic name if clear"
    }
  ]
}

Rules:
- Support both Arabic and English faithfully in their original language (do not translate unless the source itself is bilingual).
- Strip leading option prefixes like "A) ", "B. ", "1) " from option texts.
- For true_false questions, omit options or use true/false boolean for correctAnswer.
- For matching questions, put all pairs inside "pairs": [{"left": "...", "right": "..."}].
- If an answer key is not explicitly marked in the source, provide your best accurate academic answer AND mention "يرجى مراجعة الإجابة" inside explanation so the admin reviews it.
- Output ONLY valid JSON — no markdown prose outside JSON.`;

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function isMostlyArabic(text: string): boolean {
  const ar = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  const en = (text.match(/[A-Za-z]/g) ?? []).length;
  return ar >= en;
}

interface GeminiPart {
  text?: string;
  inlineData?: { mimeType: string; data: string };
}

interface GeminiContent {
  role?: 'user' | 'model';
  parts: GeminiPart[];
}

/**
 * Calls Google AI Studio Gemini REST API strictly server-side with `x-goog-api-key` header.
 * NEVER exposes model names, token usage, or raw API errors to callers.
 */
async function callGemini(
  params: {
    model: string;
    fallbackModel?: string;
    systemPrompt: string;
    contents: GeminiContent[];
    thinkingLevel?: 'MINIMAL' | 'LOW' | 'MEDIUM';
    maxOutputTokens?: number;
    jsonMode?: boolean;
  },
  env: Pick<WorkerEnv, 'GEMINI_API_KEY'>,
  fetchFn: typeof fetch
): Promise<{ ok: true; text: string } | { ok: false; status: number; error: string }> {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      error: 'خدمة الذكاء الاصطناعي غير مفعّلة على الخادم حالياً.',
    };
  }

  const modelsToTry = params.fallbackModel
    ? [params.model, params.fallbackModel]
    : [params.model];

  const requestBody: Record<string, unknown> = {
    systemInstruction: {
      parts: [{ text: params.systemPrompt }],
    },
    contents: params.contents,
    generationConfig: {
      maxOutputTokens: params.maxOutputTokens ?? 1024,
      ...(params.thinkingLevel
        ? { thinkingConfig: { thinkingLevel: params.thinkingLevel } }
        : {}),
      ...(params.jsonMode ? { responseMimeType: 'application/json' } : {}),
    },
  };

  let lastStatus = 502;
  for (const model of modelsToTry) {
    try {
      const res = await fetchFn(`${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(requestBody),
      });

      if (res.status === 429) {
        console.error(JSON.stringify({ event: 'gemini_upstream_429', model }));
        lastStatus = 429;
        continue;
      }
      if (!res.ok) {
        const errPayload = (await res.json().catch(() => ({}))) as {
          error?: { code?: number; status?: string; message?: string };
        };
        const safeMsg = String(errPayload.error?.message ?? '')
          .replace(/AIza[0-9A-Za-z_-]+/g, '[REDACTED]')
          .slice(0, 180);
        console.error(
          JSON.stringify({
            event: 'gemini_upstream_error',
            httpStatus: res.status,
            apiStatus: errPayload.error?.status ?? 'UNKNOWN',
            message: safeMsg,
          })
        );
        lastStatus = res.status >= 500 ? 502 : 502;
        continue;
      }

      const data = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const text = (data.candidates?.[0]?.content?.parts ?? [])
        .map((p) => p.text ?? '')
        .join('')
        .trim();

      if (text) {
        return { ok: true, text };
      }
    } catch {
      lastStatus = 502;
    }
  }

  return {
    ok: false,
    status: lastStatus === 429 ? 429 : 502,
    error:
      lastStatus === 429
        ? 'خدمة الذكاء الاصطناعي مشغولة مؤقتاً. يرجى المحاولة بعد دقيقة.'
        : 'تعذر الحصول على رد من خدمة الذكاء الاصطناعي حالياً. حاول مرة أخرى.',
  };
}

/**
 * POST /api/ai/support-chat
 * Authenticated users ONLY, ban-checked, 10 req/min/user persistent Postgres rate limit.
 */
export async function handleAiSupportChat(
  request: Request,
  env: WorkerEnv,
  rateLimiter: RateLimiterStore,
  fetchFn: typeof fetch
): Promise<Response> {
  const verified = await verifySupabaseActor(request, env, fetchFn);
  if (!verified.ok) {
    return jsonResponse(
      { ok: false, code: verified.code, error: verified.error },
      verified.status,
      request,
      env
    );
  }

  const userBan = await checkSocBan({ userId: verified.actor.userId }, env, fetchFn);
  if (userBan.banned) {
    return jsonResponse(
      { ok: false, code: 'BANNED', error: 'حسابك مقيّد حالياً من قِبل إدارة الأمان.' },
      403,
      request,
      env
    );
  }

  // Security Rule #5: AI/LLM calls = 10 requests per minute per user
  const pepper = env.RATE_LIMIT_PEPPER ?? '';
  const rlHash = await hashRateLimitKey('ai:user', verified.actor.userId, pepper);
  const rl = await rateLimiter.consume(rlHash, 10, 60);
  if (rl.storageError) {
    return jsonResponse({ ok: false, code: 'SERVICE_UNAVAILABLE', error: 'الخدمة غير متاحة مؤقتاً.' }, 503, request, env);
  }
  if (!rl.allowed) {
    return jsonResponse(
      { ok: false, code: 'RATE_LIMITED', error: 'وصلت للحد المسموح من رسائل المساعد في الدقيقة. انتظر قليلاً.' },
      429,
      request,
      env,
      { 'Retry-After': String(rl.retryAfterSec) }
    );
  }

  let body: {
    message?: string;
    history?: Array<{ sender?: string; text?: string }>;
    context?: {
      academicYearName?: string;
      pendingEssayCount?: number;
      inProgressCount?: number;
    };
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse({ ok: false, error: 'بيانات الرسالة غير صالحة.' }, 400, request, env);
  }

  const message = String(body.message ?? '').trim();
  if (!message || message.length > 1000) {
    return jsonResponse(
      { ok: false, error: 'يرجى كتابة رسالة صالحة (بحد أقصى 1000 حرف).' },
      400,
      request,
      env
    );
  }

  const contents: GeminiContent[] = [];
  if (Array.isArray(body.history)) {
    const recent = body.history.slice(-8);
    for (const item of recent) {
      const text = String(item?.text ?? '').trim().slice(0, 500);
      if (!text) continue;
      if (item.sender === 'user') {
        contents.push({ role: 'user', parts: [{ text }] });
      } else if (item.sender === 'bot') {
        contents.push({ role: 'model', parts: [{ text }] });
      }
    }
  }

  const ctxBits: string[] = [];
  if (body.context?.academicYearName) {
    ctxBits.push(`الفرقة الدراسية المسجلة: ${String(body.context.academicYearName).slice(0, 40)}`);
  }
  if (typeof body.context?.pendingEssayCount === 'number' && body.context.pendingEssayCount > 0) {
    ctxBits.push(`عدد الاختبارات ذات المقالي المعلق: ${Math.min(50, Math.max(0, body.context.pendingEssayCount))}`);
  }
  if (typeof body.context?.inProgressCount === 'number' && body.context.inProgressCount > 0) {
    ctxBits.push(`عدد المحاولات المفتوحة حالياً: ${Math.min(50, Math.max(0, body.context.inProgressCount))}`);
  }

  const promptText =
    ctxBits.length > 0
      ? `[سياق حساب الطالب: ${ctxBits.join(' | ')}]\nسؤال الطالب: ${message}`
      : message;

  contents.push({ role: 'user', parts: [{ text: promptText }] });

  const aiRes = await callGemini(
    {
      model: FAST_MODEL,
      fallbackModel: EXTRACT_MODEL,
      systemPrompt: SUPPORT_BOT_SYSTEM_PROMPT,
      contents,
      thinkingLevel: 'MINIMAL',
      maxOutputTokens: 512,
    },
    env,
    fetchFn
  );

  if (!aiRes.ok) {
    return jsonResponse({ ok: false, error: aiRes.error }, aiRes.status, request, env);
  }

  const suggestEscalation = /(تذكرة|أدمن|الأدمن|عنصر بشري|الدعم الفني|مراجعة)/.test(aiRes.text);
  return jsonResponse(
    { ok: true, reply: aiRes.text, suggestEscalation },
    200,
    request,
    env
  );
}

/**
 * POST /api/ai/translate-question
 * Translates exam question prompts & explanations (EN <-> AR) while preserving math & code.
 * - Authenticated user: 10 req/min/user (shared AI bucket)
 * - Guest on public practice exam: 6 req/min/IP
 */
export async function handleAiTranslateQuestion(
  request: Request,
  env: WorkerEnv,
  rateLimiter: RateLimiterStore,
  fetchFn: typeof fetch
): Promise<Response> {
  const pepper = env.RATE_LIMIT_PEPPER ?? '';
  const hasBearer = Boolean(extractBearerToken(request));

  if (hasBearer) {
    const verified = await verifySupabaseActor(request, env, fetchFn);
    if (!verified.ok) {
      return jsonResponse(
        { ok: false, code: verified.code, error: verified.error },
        verified.status,
        request,
        env
      );
    }
    const userBan = await checkSocBan({ userId: verified.actor.userId }, env, fetchFn);
    if (userBan.banned) {
      return jsonResponse(
        { ok: false, code: 'BANNED', error: 'حسابك مقيّد حالياً من قِبل إدارة الأمان.' },
        403,
        request,
        env
      );
    }
    const rlHash = await hashRateLimitKey('ai:user', verified.actor.userId, pepper);
    const rl = await rateLimiter.consume(rlHash, 10, 60);
    if (rl.storageError) {
      return jsonResponse({ ok: false, code: 'SERVICE_UNAVAILABLE', error: 'الخدمة غير متاحة مؤقتاً.' }, 503, request, env);
    }
    if (!rl.allowed) {
      return jsonResponse(
        { ok: false, code: 'RATE_LIMITED', error: 'تم تجاوز حد طلبات الترجمة في الدقيقة. انتظر لحظة.' },
        429,
        request,
        env,
        { 'Retry-After': String(rl.retryAfterSec) }
      );
    }
  } else {
    const cfIp = getTrustedCloudflareIp(request) ?? 'unknown';
    const rlHash = await hashRateLimitKey('ai:translate:guest-ip', cfIp, pepper);
    const rl = await rateLimiter.consume(rlHash, 6, 60);
    if (rl.storageError) {
      return jsonResponse({ ok: false, code: 'SERVICE_UNAVAILABLE', error: 'الخدمة غير متاحة مؤقتاً.' }, 503, request, env);
    }
    if (!rl.allowed) {
      return jsonResponse(
        { ok: false, code: 'RATE_LIMITED', error: 'تم تجاوز حد الترجمة في وضع الزائر. سجّل دخولك أو انتظر قليلاً.' },
        429,
        request,
        env,
        { 'Retry-After': String(rl.retryAfterSec) }
      );
    }
  }

  let body: { text?: string; targetLang?: 'ar' | 'en' };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse({ ok: false, error: 'بيانات النص غير صالحة.' }, 400, request, env);
  }

  const text = String(body.text ?? '').trim();
  if (!text || text.length > 3000) {
    return jsonResponse(
      { ok: false, error: 'النص المطلوب ترجمته غير صالح أو طويل جداً.' },
      400,
      request,
      env
    );
  }

  const targetLang =
    body.targetLang === 'ar' || body.targetLang === 'en'
      ? body.targetLang
      : isMostlyArabic(text)
        ? 'en'
        : 'ar';

  const direction =
    targetLang === 'ar'
      ? 'Translate the following academic text to clear Modern Standard Arabic:'
      : 'Translate the following academic text to clear academic English:';

  const aiRes = await callGemini(
    {
      model: FAST_MODEL,
      fallbackModel: EXTRACT_MODEL,
      systemPrompt: TRANSLATE_SYSTEM_PROMPT,
      contents: [{ role: 'user', parts: [{ text: `${direction}\n\n${text}` }] }],
      thinkingLevel: 'MINIMAL',
      maxOutputTokens: 1024,
    },
    env,
    fetchFn
  );

  if (!aiRes.ok) {
    return jsonResponse({ ok: false, error: aiRes.error }, aiRes.status, request, env);
  }

  return jsonResponse(
    { ok: true, translatedText: aiRes.text, targetLang },
    200,
    request,
    env
  );
}

/**
 * POST /api/ai/extract-questions
 * Verified Admin (`role='admin'` + MFA `aal2`) ONLY!
 * Accepts either:
 * - `application/json`: `{ text: string, defaultUnitTag?: string }`
 * - `multipart/form-data`: `file` (PDF <= 10MB or PNG/JPG/WebP <= 5MB, magic-bytes verified, SVG/HTML forbidden)
 *   + optional `text` + optional `defaultUnitTag`
 * Returns clean structured JSON string consumable directly by `parseQuestionImport()`.
 */
export async function handleAiExtractQuestions(
  request: Request,
  env: WorkerEnv,
  rateLimiter: RateLimiterStore,
  fetchFn: typeof fetch
): Promise<Response> {
  const verified = await verifySupabaseActor(request, env, fetchFn);
  if (!verified.ok) {
    return jsonResponse(
      { ok: false, code: verified.code, error: verified.error },
      verified.status,
      request,
      env
    );
  }

  if (verified.actor.role !== 'admin') {
    void ingestServerSocEvent(
      {
        action: 'permission_denied',
        result: 'blocked',
        severity: 'high',
        summary: 'محاولة غير مصرح بها لاستخدام أداة استخراج الأسئلة بالذكاء الاصطناعي من حساب طالب',
        userId: verified.actor.userId,
        actorEmail: verified.actor.email,
        ipAddress: getTrustedCloudflareIp(request),
        deviceInfo: deriveDeviceLabel(request),
        metadata: { endpoint: '/api/ai/extract-questions' },
      },
      env,
      fetchFn
    );
    return jsonResponse(
      { ok: false, code: 'FORBIDDEN', error: 'أداة استخراج الأسئلة بالذكاء الاصطناعي متاحة للأدمن فقط.' },
      403,
      request,
      env
    );
  }

  if (verified.actor.aal !== 'aal2') {
    return jsonResponse(
      {
        ok: false,
        code: 'MFA_REQUIRED',
        error: 'يتطلب التحقق بخطوتين (MFA) لحساب الأدمن قبل استخدام استخراج الأسئلة.',
      },
      403,
      request,
      env
    );
  }

  // Security Rule #5: AI/LLM calls = 10 requests per minute per user
  const pepper = env.RATE_LIMIT_PEPPER ?? '';
  const rlHash = await hashRateLimitKey('ai:user', verified.actor.userId, pepper);
  const rl = await rateLimiter.consume(rlHash, 10, 60);
  if (rl.storageError) {
    return jsonResponse({ ok: false, code: 'SERVICE_UNAVAILABLE', error: 'الخدمة غير متاحة مؤقتاً.' }, 503, request, env);
  }
  if (!rl.allowed) {
    return jsonResponse(
      { ok: false, code: 'RATE_LIMITED', error: 'تم تجاوز الحد المسموح لطلبات استخراج الأسئلة في الدقيقة.' },
      429,
      request,
      env,
      { 'Retry-After': String(rl.retryAfterSec) }
    );
  }

  const contentType = (request.headers.get('Content-Type') ?? '').toLowerCase();
  const parts: GeminiPart[] = [];
  let defaultUnitTag = '';
  let sourceKind: 'text' | 'pdf' | 'image' = 'text';

  if (contentType.includes('multipart/form-data')) {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return jsonResponse({ ok: false, error: 'صيغة رفع الملف غير صالحة.' }, 400, request, env);
    }

    defaultUnitTag = String(form.get('defaultUnitTag') ?? '').trim().slice(0, 80);
    const extraText = String(form.get('text') ?? '').trim().slice(0, MAX_EXTRACT_TEXT_CHARS);
    const fileEntry = form.get('file');

    if (fileEntry && typeof fileEntry !== 'string') {
      const file = fileEntry as File;
      if (file.size <= 0) {
        return jsonResponse({ ok: false, error: 'الملف فارغ.' }, 400, request, env);
      }
      if (file.size > MAX_EXTRACT_PDF_BYTES) {
        return jsonResponse(
          { ok: false, code: 'FILE_TOO_LARGE', error: 'حجم الملف يتجاوز 10 ميجابايت.' },
          413,
          request,
          env
        );
      }

      const bytes = new Uint8Array(await file.arrayBuffer());
      const detected = detectValidatedFileType(bytes, [
        'application/pdf',
        'image/png',
        'image/jpeg',
        'image/webp',
      ]);
      if (!detected.ok) {
        void ingestServerSocEvent(
          {
            action: 'upload_rejected',
            result: 'blocked',
            severity: detected.code === 'FORBIDDEN_FILE_TYPE' ? 'high' : 'medium',
            summary: `رفض ملف مرفوع لاستخراج الأسئلة (${detected.code})`,
            userId: verified.actor.userId,
            actorEmail: verified.actor.email,
            ipAddress: getTrustedCloudflareIp(request),
            deviceInfo: deriveDeviceLabel(request),
            metadata: { endpoint: '/api/ai/extract-questions', code: detected.code },
          },
          env,
          fetchFn
        );
        return jsonResponse({ ok: false, code: detected.code, error: detected.error }, 415, request, env);
      }

      if (detected.mime !== 'application/pdf' && bytes.byteLength > MAX_EXTRACT_IMAGE_BYTES) {
        return jsonResponse(
          { ok: false, code: 'FILE_TOO_LARGE', error: 'الحد الأقصى لحجم الصورة 5 ميجابايت.' },
          413,
          request,
          env
        );
      }

      sourceKind = detected.mime === 'application/pdf' ? 'pdf' : 'image';
      parts.push({
        inlineData: {
          mimeType: detected.mime,
          data: bytesToBase64(bytes),
        },
      });
    }

    if (extraText) {
      parts.push({ text: extraText });
    }
  } else {
    let body: { text?: string; defaultUnitTag?: string };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return jsonResponse({ ok: false, error: 'بيانات الطلب غير صالحة.' }, 400, request, env);
    }

    defaultUnitTag = String(body.defaultUnitTag ?? '').trim().slice(0, 80);
    const text = String(body.text ?? '').trim();
    if (text.length > MAX_EXTRACT_TEXT_CHARS) {
      return jsonResponse(
        { ok: false, error: 'النص طويل جداً (الحد الأقصى 60,000 حرف في المرة الواحدة).' },
        400,
        request,
        env
      );
    }
    if (text) {
      parts.push({ text });
    }
  }

  if (parts.length === 0) {
    return jsonResponse(
      { ok: false, error: 'يرجى إدخال نص الأسئلة أو رفع ملف PDF أو صورة.' },
      400,
      request,
      env
    );
  }

  parts.unshift({
    text: defaultUnitTag
      ? `Extract all exam questions into the required JSON schema. Use "${defaultUnitTag}" as default unitTag if no chapter/topic is specified in the source.`
      : 'Extract all exam questions into the required JSON schema.',
  });

  const aiRes = await callGemini(
    {
      model: EXTRACT_MODEL,
      fallbackModel: FAST_MODEL,
      systemPrompt: EXTRACT_QUESTIONS_SYSTEM_PROMPT,
      contents: [{ role: 'user', parts }],
      thinkingLevel: 'LOW',
      maxOutputTokens: 8192,
      jsonMode: true,
    },
    env,
    fetchFn
  );

  if (!aiRes.ok) {
    return jsonResponse({ ok: false, error: aiRes.error }, aiRes.status, request, env);
  }

  void ingestServerSocEvent(
    {
      action: 'admin_action',
      result: 'success',
      severity: 'low',
      summary: `استخدام أداة استخراج الأسئلة بالذكاء الاصطناعي (المصدر: ${sourceKind})`,
      userId: verified.actor.userId,
      actorEmail: verified.actor.email,
      ipAddress: getTrustedCloudflareIp(request),
      deviceInfo: deriveDeviceLabel(request),
      metadata: { source_kind: sourceKind },
    },
    env,
    fetchFn
  );

  // NEVER return model name, token counts, or API usage metadata!
  return jsonResponse({ ok: true, rawJson: aiRes.text }, 200, request, env);
}
