# إتقان — ETQAN

منصة ويب عربية (RTL) للمذاكرة والامتحانات التفاعلية لطلاب الجامعة، مبنية بواسطة **Team Ao Nexus** على:
**React 19 + Vite 6 + TypeScript + Tailwind CSS v4** مع **Supabase (Postgres + Auth + RLS + RPCs)**، **Cloudflare Workers + Static Assets + Private R2**، **Gmail SMTPS**، و**Google Gemini AI** على الخادم.

> **أدلة المشروع:**
> - خطة الإنتاج وحالة الخطوات: [`PLAN.md`](./PLAN.md)
> - دليل تشغيل المشروع للفريق (Team Ao Nexus): [`docs/TEAM_SETUP.md`](./docs/TEAM_SETUP.md)
> - خطوات إعداد بيئة Staging (Auth / OAuth / SMTP / Turnstile): [`docs/STAGING_STEP1_SETUP.md`](./docs/STAGING_STEP1_SETUP.md)

---

## البنية التقنية (Stack)

| الطبقة | التقنية |
| --- | --- |
| الواجهة الأمامية | React 19 + Vite 6 + TypeScript + Tailwind CSS v4 + KaTeX + GSAP + Lucide |
| قاعدة البيانات والدخول | Supabase (Postgres + RLS + RPCs + Google/Email Auth + Admin TOTP MFA `aal2`) |
| الاستضافة والـ Backend API | Cloudflare Workers with Static Assets (`worker/src/*` + `dist/`) |
| تخزين الملفات والصور | Cloudflare R2 (Bucket خاص خلف `/api/files/*` مع فحص magic bytes ومنع SVG/HTML) |
| الإيميلات | Gmail SMTPS (`smtp.gmail.com:465`) عبر Supabase Auth وWorker Actions فقط |
| الذكاء الاصطناعي | Google AI Studio Gemini API من الخادم فقط (`worker/src/ai.ts` — بدون أي مفاتيح في المتصفح) |
| الأمان وSOC | مركز عمليات أمنية حقيقي (5 قواعد كشف + حظر مستخدم/IP + تنظيف Cron كل 3 أيام) |
| الاختبارات | Vitest (اختبارات وحدة وأمان + اختبارات RLS حقيقية على Staging) |

---

## أبرز المميزات
- **بوابة الضيوف (Guest Mode):** تصفح المواد والاختبارات المتاحة للزوار لكل فرقة بدون تسجيل، مع حجب المحتوى الخاص برسالة تسجيل واضحة.
- **جلسة امتحان آمنة ومقاومة لانقطاع النت:**
  - دعم 6 أنواع أسئلة (اختيار واحد، متعدد، صح/خطأ، أكمل، توصيل، مقالي بمرفق صورة).
  - فصل تام لمفاتيح الإجابات (`question_keys`) — لا تصل لمتصفح الطالب قبل القفل أو التسليم.
  - يتلقى الزائر نتيجة صح أو خطأ فقط، ويحتسب الخادم درجات التوصيل الجزئية عند التسليم.
  - التصحيح الفوري للطالب المسجّل يقفل إجابة السؤال على السيرفر أولاً (`lock_and_check_answer`) قبل عرض النتيجة.
  - توزيع الدرجات المتساوي (`src/lib/grading.ts`) والمزامنة التسلسلية (`client_seq`).
- **الذكاء الاصطناعي من الخادم (Gemini):**
  - استخراج الأسئلة من النصوص وملفات PDF والصور للأدمن (`aal2`).
  - ترجمة الأسئلة والشرح للعربية مع الحفاظ على معادلات KaTeX وأكواد البرمجة.
  - مساعد دعم ذكي مع إمكانية تصحيح الفرقة الدراسية تلقائياً لمرة واحدة.
- **التذاكر والإشعارات:** محادثات دعم محمية بـ RPCs + قفل التذاكر المغلقة + إشعارات فورية وإيميل برابط فقط عند رد الأدمن.
- **لوحة الأدمن + SOC (`/admin`):** محملة بـ Lazy Loading ومحمية بـ MFA إلزامي (`aal2`)، تشمل إدارة المجلدات والاختبارات وتصحيح المقالي وسجل التدقيق ومركز العمليات الأمنية (SOC).

---

## التشغيل السريع (Local Development)

للتفاصيل الكاملة راجع [`docs/TEAM_SETUP.md`](./docs/TEAM_SETUP.md):

```bash
git checkout dev
git pull origin dev
pnpm install
cp .env.example .env.local   # أضف الـ 3 قيم العامة لبيئة Staging فقط
pnpm dev                     # يفتح http://localhost:5173 مع Proxy تلقائي لـ /api/*
```

### أوامر الاختبار والبناء
```bash
pnpm test          # اختبارات محلية تشمل PostgreSQL في الذاكرة عبر PGlite، من دون اتصال بـ Staging
pnpm test:staging  # تشغيل اختبارات SQL/RLS الحقيقية على بيئة Staging فقط
pnpm build         # فحص TypeScript (بما فيه noUnusedLocals/Parameters) وبناء dist/
```

---

## هيكل المشروع

```text
etqan/
├── PLAN.md                      # خطة الإنتاج والأمان وحالة كل خطوة
├── wrangler.toml                # إعدادات Cloudflare Worker (staging & production + R2 + Cron)
├── docs/
│   ├── TEAM_SETUP.md            # دليل إعداد الفريق والعمل على dev
│   └── STAGING_STEP1_SETUP.md   # مرجع إعداد OAuth وSMTP وTurnstile وأول أدمن
├── supabase/migrations/         # ملفات SQL مرتبة حسب الإصدار، وتشمل RLS وRPCs وSOC
├── worker/src/                  # Cloudflare Worker (Auth, R2 Files, Tickets Email, SOC, Gemini AI)
├── src/
│   ├── components/              # Layout, Admin tabs, SOC drawers, Auth/MFA/Turnstile, Tickets
│   ├── context/AppContext.tsx   # إدارة الحالة وربط خدمات Supabase
│   ├── lib/                     # grading, safeUrl, imageValidation, questionImporter, translate
│   ├── pages/                   # Landing, About, Dashboard, Subject, Exam, Results, Tickets, Account, Admin
│   └── services/                # authService, examService, fileService, ticketService, platformService, socService, supportBotService
└── tests/                       # اختبارات Vitest (الوحدة، أمان Worker، وتكامل Staging RLS)
```
