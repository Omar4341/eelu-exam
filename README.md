# EELU EXAMS

منصة ويب عربية (RTL) للمذاكرة والامتحانات التفاعلية لطلاب الجامعة، مبنية بـ **React 19 + Vite + TypeScript + Tailwind CSS v4** مع مخطط قاعدة بيانات وصلاحيات **Supabase (Postgres + RLS + RPCs)**، ومصممة للعمل على الموبايل والديسكتوب.

> المرجع الكامل لخطة المشروع وحالة التطوير الحالية موجود في [`PLAN.md`](./PLAN.md)، وعقد الـ API والجداول في [`docs/contract.md`](./docs/contract.md).

---

## التقنيات المستخدمة

| الطبقة | التقنية |
| --- | --- |
| الواجهة الأمامية | React 19 + Vite 6 + TypeScript + Tailwind CSS v4 + GSAP (لانترو الماسكوت) + أنيميشن CSS/SVG |
| المعادلات والأكواد | KaTeX للمعادلات الرياضية + كتل كود LTR |
| الأيقونات | Lucide React + رسوم فيكتور SVG مخصصة (`BassthalkArt.tsx`، `AcademicBackdrop.tsx`) |
| قاعدة البيانات والدخول | Supabase (Postgres + RLS + Google/Email Auth + Storage + RPCs) |
| الوضع التجريبي المحلي | محرك حالة محلي في `AppContext.tsx` يعمل فوراً بدون إعداد سيرفر (يتحول لـ Supabase عند إضافة مفاتيح `.env`) |
| الاختبارات | Vitest لمنطق التصحيح والمزامنة (`tests/grading.test.ts`) |
| الاستضافة المستهدفة | Cloudflare Pages + Brevo للإيميلات |

---

## إزاي الموقع ماشي؟ (Architecture & Flows)

```mermaid
flowchart TD
    Visitor["زائر (Guest)"] --> Landing["/ الصفحة التعريفية"]
    Visitor --> SubjectsGuest["/subjects تصفح المواد"]
    SubjectsGuest --> FolderView["/subjects/:folderId محتوى المادة"]
    FolderView --> ExamGuest["/exam/:examId امتحان كزائر (في الذاكرة فقط)"]
    ExamGuest --> ResultGuest["/results/:attemptId نتيجة مؤقتة تُمسح عند الخروج"]

    Student["طالب مسجّل"] --> Login["/login دخول + اختيار الفرقة"]
    Login --> Dashboard["/ لوحة المذاكرة + KPIs + استكمال امتحان"]
    Dashboard --> Subjects["/subjects مجلدات الفرقة"]
    Subjects --> FolderView
    FolderView --> ExamSession["/exam/:examId جلسة الامتحان"]
    ExamSession -->|"حفظ محلي + مزامنة + قفل فوري للإجابة"| Submit["تسليم (Idempotent)"]
    Submit --> Results["/results/:attemptId النتيجة + المراجعة + ملخص الإجابات"]
    Dashboard --> MyResults["/results نتائجي ومحاولاتي"]
    Dashboard --> Tickets["/tickets الشكاوى (شات مع الأدمن)"]

    Admin["أدمن المنصة"] --> AdminPanel["/admin لوحة تحكم الأدمن"]
    AdminPanel --> Overview["تحليلات + محاولات جارية + تصدير CSV/Excel"]
    AdminPanel --> FoldersMgmt["إدارة المجلدات والموارد والأغلفة"]
    AdminPanel --> TestsMgmt["إدارة الاختبارات والأسئلة + استخراج AI + تنبيهات المنصة"]
    AdminPanel --> EssayGrading["تصحيح الأسئلة المقالية"]
    AdminPanel --> UsersMgmt["إدارة المستخدمين + بروفايل وتعديل كل طالب"]
    AdminPanel --> SOC["مركز العمليات الأمنية SOC"]
    Admin --> AdminTickets["/tickets شات الرد على شكاوى الطلاب + عداد حي وإشعارات"]
```

### 1. مسار الزائر (Guest Mode)
- يرى الصفحة التعريفية (`/`) ومستعرض المواد (`/subjects`) ويمكنه فتح أي مادة وتجربة الامتحانات بالتصحيح الفوري وترجمة الأسئلة.
- **لا يرى:** `نتائجي`، `الشكاوى`، `الإشعارات`، `حسابي`، أو `لوحة الأدمن`.
- **البيانات مؤقتة تماماً:** محاولات الزائر (`userId = 'guest'`) تعيش في الذاكرة فقط ولا تُحفظ في `localStorage`؛ تُمسح فوراً عند التحديث أو الخروج.

### 2. مسار الطالب المسجّل
- يسجّل دخوله ويختار فرقته الدراسية (`الفرقة 1..4`) لأول مرة.
- في **جلسة الامتحان (`/exam/:examId`)**:
  - يدعم **الأنواع الستة للأسئلة**: اختيار واحد، اختيارات متعددة، صح/خطأ، إكمال فراغ، توصيل، ومقالي (مع إرفاق صورة ومنع SVG).
  - **تصحيح تلقائي فوري مع قفل الإجابة:** بمجرد اختيار/تأكيد الإجابة، تُقفل الإجابة نهائياً (`locked: true`) ويظهر التصحيح والشرح فوراً ولا يمكن تغييرها حتى بعد عمل Refresh.
  - **ترجمة فورية:** زر `ترجمة السؤال` داخل السؤال و`ترجمة التصحيح` داخل الشرح (`src/lib/translate.ts`).
  - **حفظ تلقائي ومقاومة انقطاع النت:** حفظ فوري في `localStorage` ومزامنة دورية برقم تسلسلي (`client_seq`) مع زر حفظ يدوي (`حفظ التقدم`) يعرض وقت آخر حفظ دون مغادرة الامتحان.
- في **صفحة النتيجة (`/results/:attemptId`)**:
  - بطاقة نتيجة تفاعلية (عداد متحرك + فلترة بالنقر على المكتسبة/المفقودة).
  - **مراجعة الأسئلة:** كل الأسئلة مغلقة افتراضياً ويفتح الطالب السؤال الذي يريده.
  - **ملخص الإجابات:** شبكة في أسفل الصفحة للقفز السريع لأي سؤال وفتح شرحه.
- **نظام توزيع الدرجات المتساوي (`src/lib/grading.ts`):**
  - افتراضياً كل سؤال يأخذ وزناً متساوياً من الدرجة الكلية للامتحان (مثال: امتحان من 10 درجات فيه سؤال من درجتين ومقال من 8 → نصيب كل سؤال 5 درجات؛ لو الأول صح و4/8 في المقال = **7.5 / 10**).

### 3. مسار الأدمن
- **لوحة التحكم (`/admin`):** تحليلات الامتحانات، مراقبة المحاولات الجارية وإنهاؤها (`إنهاء ⚡`)، تصدير النتائج (CSV / Excel)، إدارة المجلدات والأغلفة والموارد، إدارة الاختبارات والأسئلة وتصنيفاتها (`↑/↓`)، تصدير JSON، مودال استخراج الأسئلة بالـ AI، تصحيح المقالي، إدارة المستخدمين مع **بروفايل شامل لتعديل بيانات كل طالب ومشاهدة شكاواه وامتحاناته**، ومركز العمليات الأمنية (SOC).
- **الشكاوى (`/tickets`):** نظام شات موحّد مع الطلاب مع عداد حي للشكاوى المفتوحة وإشعار فوري على الجرس عند وصول شكوى جديدة.
- **تنبيهات وإعلانات المنصة:** نشر تنبيهات عامة تظهر للجميع وتتغير هويتها حسب النوع (`حدث بالمنصة` / `تنويه عام` / `تحذير` / `تنبيه عاجل`).

---

## سكيما قاعدة البيانات (Database Schema)

ملف الـ SQL الكامل موجود في [`supabase/migrations/0001_initial_schema.sql`](./supabase/migrations/0001_initial_schema.sql) ومصمم على Postgres (Supabase) مع تفعيل **RLS على كل جدول**.

### مخطط العلاقات (ERD)

```mermaid
erDiagram
    academic_years ||--o{ profiles : "belongs_to"
    academic_years ||--o{ folders : "contains"
    profiles ||--|| user_roles : "has_role"
    folders ||--o{ folder_resources : "has_resources"
    folders ||--o{ exams : "contains"
    exams ||--o{ exam_versions : "versions"
    exams ||--o{ questions : "has_questions"
    questions ||--|| question_keys : "locked_key"
    exams ||--o{ attempts : "taken_in"
    exam_versions ||--o{ attempts : "pinned_version"
    attempts ||--o{ attempt_answers : "has_answers"
    questions ||--o{ attempt_answers : "answered_by"
    attempts ||--o{ grade_revisions : "audited_by"
    profiles ||--o{ tickets : "opens"
    tickets ||--o{ ticket_messages : "has_messages"
    profiles ||--o{ notifications : "receives"
```

### ملخص الجداول وقواعد الصلاحيات (RLS)

| الجدول | الوظيفة | قاعدة الأمان (RLS) |
| --- | --- | --- |
| `academic_years` | الفرق الدراسية (1 إلى 4) | قراءة للجميع، تعديل للأدمن فقط |
| `profiles` | بيانات الطالب (الاسم، الفرقة، الصورة) | الطالب يقرأ/يعدّل ملفه فقط، الأدمن يقرأ ويعدّل الكل |
| `user_roles` | **المصدر الوحيد للصلاحيات** (`student` / `admin`) | الطالب يقرأ دوره فقط ولا يمكنه ترقية نفسه أبداً |
| `folders` | مجلدات المواد الدراسية لكل فرقة | قراءة للطلاب حسب الفرقة، إدارة للأدمن فقط |
| `folder_resources` | ملفات PDF، فيديوهات YouTube، صور، وروابط | قراءة للمحتوى غير المؤرشف، إدارة للأدمن |
| `exams` | تعريف الامتحانات (المدة، الدرجة، عدد المحاولات، التوزيع المتساوي) | الطالب يرى المنشور فقط، الأدمن يرى ويدير الكل |
| `exam_versions` | إصدارات الامتحان (ترتيب `question_ids` بدون نسخ الأسئلة) | يضمن ثبات الأسئلة لأي محاولة بدأت على إصدار سابق |
| `questions` | نص السؤال، الكود، المعادلة، الخيارات (**بدون الإجابة الصحيحة**) | قراءة للطلاب للامتحانات المنشورة، وتُؤرشف ولا تُحذف |
| `question_keys` | **جدول مقفول:** `correct_answer`, `accepted_answers`, `explanation`, `grading_instructions` | **ممنوع تماماً قراءته من متصفح الطالب** — يقرؤه الخادم/الأدمن فقط |
| `attempts` | محاولات الطلاب (الإصدار، الترتيب، `ends_at`، الدرجة، الحالة) | الطالب يقرأ محاولاته فقط؛ الإنشاء والتسليم عبر RPC |
| `attempt_answers` | إجابات كل سؤال داخل المحاولة + `client_seq` + الدرجات | الطالب لا يعدّل الدرجات ولا الإجابات بعد التسليم/القفل |
| `grade_revisions` | سجل تعديل الدرجات (الدرجة القديمة، الجديدة، من غيّرها، السبب) | قراءة وكتابة للأدمن/الخادم فقط |
| `tickets` & `ticket_messages` | شكاوى الطلاب وسلاسل المحادثات والمرفقات | الطالب يرى تذاكره فقط، الأدمن يرى ويرد على الكل |
| `notifications` | إشعارات المنصة للطلاب والأدمن | كل مستخدم يقرأ إشعاراته فقط |
| `audit_logs` | سجل التدقيق الأمني (SOC) لكل عملية حساسة | قراءة للأدمن فقط |

### دوال الخادم (Postgres RPCs)
1. `start_or_resume_attempt(p_exam_id)` — يبدأ محاولة جديدة مثبتة على `current_version_id` أو يستكمل الجارية، ويرجع `server_now` و`ends_at`.
2. `save_attempt_answers(p_attempt_id, p_answers)` — يدمج الإجابات حسب `client_seq` مع احترام نافذة الوقت.
3. `submit_attempt(p_attempt_id, p_final_answers)` — تسليم Idempotent مع فترة سماح (45 ثانية) وتصحيح تلقائي على الخادم.
4. `grade_essay_answer(p_attempt_id, p_question_id, p_raw_score, p_feedback, p_reason)` — تصحيح المقالي وإعادة حساب الدرجة مع حفظ سجل `grade_revisions`.
5. `get_attempt_review(p_attempt_id)` — يرجع مفاتيح الإجابة والشرح فقط بعد التسليم وحسب `review_policy`.

---

## هيكل المشروع (Folder Structure)

```text
eelu-exam/
├── PLAN.md                              # المرجع الموحّد للخطة، حالة المشروع، والمهام المتبقية
├── README.md                            # هذا الملف (التوثيق، السكيما، الفلو، التشغيل)
├── docs/
│   └── contract.md                      # عقد قاعدة البيانات والـ APIs بالتفصيل
├── supabase/
│   └── migrations/
│       └── 0001_initial_schema.sql      # Schema + RLS + 5 Postgres RPCs
├── public/
│   └── eelu-logo.png                    # اللوجو الرسمي الشفاف للمنصة
├── src/
│   ├── App.tsx                          # التوجيه (Routes) + ProtectedRoute + ScrollToTop
│   ├── index.css                        # متغيرات الثيم (Light/Dark)، الخطوط، والأنيميشن
│   ├── types/domain.ts                  # تعريفات TypeScript الكاملة لكل الكيانات
│   ├── context/AppContext.tsx           # إدارة الحالة، وضع الزائر، محرك المحاولات، والتنبيهات
│   ├── data/seedData.ts                 # بيانات تجريبية وهمية (بدون أي بيانات طلاب حقيقية)
│   ├── lib/
│   │   ├── grading.ts                   # محرك التصحيح، التوزيع المتساوي، الدمج بالـ seq، ومنع SVG
│   │   ├── supabase.ts                  # تهيئة عميل Supabase (يفعّل تلقائياً مع .env)
│   │   └── translate.ts                 # ترجمة فورية للأسئلة والشرح
│   ├── components/
│   │   ├── Layout.tsx                   # الهيدر العائم، مؤشر التنقل الانزلاقي، زرار Dark/Light بالموجة الدائرية، الإشعارات، والفوتر
│   │   ├── BassthalkArt.tsx             # شعار EELU EXAMS المرسوم (SVG Line Drawing) ورسوم الفيكتور المتحركة
│   │   ├── AcademicBackdrop.tsx         # خلفية علمية متحركة هادية برموز الكتب والدراسة
│   │   ├── MascotIntro.tsx              # انترو الطالب الخريج المتحرك بـ GSAP عند فتح الموقع
│   │   ├── SiteEntrySplash.tsx          # شاشة الدخول وتنسيق بداية أنميشن الرسم بعد الانترو
│   │   ├── MathBlock.tsx                # عرض معادلات KaTeX
│   │   └── admin/                       # مكونات لوحة الأدمن (Overview, Tests, SOC, UserProfileModal)
│   └── pages/
│       ├── LandingPage.tsx              # الصفحة التعريفية للزائر
│       ├── LoginPage.tsx                # تسجيل الدخول واختيار الفرقة
│       ├── DashboardPage.tsx            # الرئيسية للطالب + مستعرض المواد (/subjects)
│       ├── SubjectDetailPage.tsx        # داخل مجلد المادة (الامتحانات والموارد والفلاتر)
│       ├── ExamSessionPage.tsx          # شاشة الامتحان
│       ├── ResultsPage.tsx              # نتائجي + شاشة النتيجة والمراجعة وملخص الإجابات
│       ├── TicketsPage.tsx              # نظام شات الشكاوى (للطالب والأدمن)
│       ├── AccountPage.tsx              # إعدادات حساب الطالب
│       └── AdminPage.tsx                # لوحة تحكم الأدمن
└── tests/
    └── grading.test.ts                  # اختبارات Vitest لمنطق التصحيح والمزامنة
```

---

## التشغيل المحلي (Local Development)

### المتطلبات
- Node.js 20+
- `pnpm`

### الأوامر
```bash
# 1. تثبيت الاعتماديات
pnpm install

# 2. تشغيل سيرفر التطوير (يفتح على http://localhost:5173)
pnpm dev

# 3. تشغيل اختبارات الوحدة (Vitest)
pnpm test

# 4. فحص TypeScript وبناء نسخة الإنتاج
pnpm build
```

### ربط Supabase (اختياري — للتشغيل الفعلي بدل الوضع التجريبي)
أنشئ ملف `.env.local` في جذر المشروع (لا ترفعه على Git أبداً):
```env
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_KEY
```
ثم نفّذ ملف [`supabase/migrations/0001_initial_schema.sql`](./supabase/migrations/0001_initial_schema.sql) في Supabase SQL Editor.

---

## أحدث التحديثات والتحسينات (Changelog — برانش `dev`)

ملخص سريع للتعديلات الأخيرة علشان الفريق يتابع اللي اتضاف والملفات اللي اتعدّلت:

- **الإشعارات (`Layout.tsx` + `AppContext.tsx`):**
  - الضغط على أي إشعار بيحوّله تلقائياً لمقروء (`markNotificationRead`) ويحدّث عداد الجرس فوراً.
  - تمييز بصري واضح بين الإشعار الجديد (`جديد` + نقطة زرقاء) والمقروء (`✓✓ مقروء`)، مع إغلاق القائمة عند الضغط خارجها أو بزر `Esc`.
- **شات الشكاوى والدعم الفني (`TicketsPage.tsx` + `index.css`):**
  - إصلاح مشكلة السكرول على اللاب توب (إزالة قفل `overscroll-behavior-y` وضبط ارتفاع البانل و`min-h-0` عشان الشات ومربع الرد يظهروا كاملين ويسكرولوا بسلاسة).
  - إضافة زرار **«تكبير الشات»** جنب شارة الحالة لفتح المحادثة بملء الشاشة بالكامل (مع زر «تصغير» أو `Esc`).
- **صفحة «نتائجي ومحاولاتي» (`ResultsPage.tsx`):**
  - تقسيم النتائج تلقائياً داخل **مجلدات لكل مادة** (مقفولة افتراضياً) مع عرض عدد المحاولات ومتوسط الدرجات وفلترة سريعة بالمواد.
  - إضافة أنيميشن فتح وطي ناعم (CSS Grid Accordion + دوران السهم `180°`) بدون أي نطة أو lag.
- **الـ Navbar وتجربة التنقل والثيم (`Layout.tsx` + `BassthalkArt.tsx` + `index.css`):**
  - إزالة كلمة «منصة الامتحانات» من الـ Navbar، وتطوير كلمة `EELU EXAMS` لحركة رسم حقيقية (**SVG Line Drawing Animation**) في الـ Navbar وفي الهيرو الدهبي.
  - إضافة مؤشر انزلاقي ناعم (`Gliding Active Indicator`) بين أزرار الـ Navbar + أنيميشن دخول سلس للصفحات (`page-route-enter`) + `scrollbar-gutter: stable` لمنع اهتزاز الصفحة.
  - تكبير زرار الدارك/لايت (`40×76px`) وإضافة انتقال **موجة دائرية ناعمة** عبر `View Transitions API` (مع fallback سلس لباقي المتصفحات).
  - تظبيط **الوضع النهاري (Light Mode)** بلون سماوي هادي مريح للعين (`#D8ECFA`) مع الحفاظ على الوضع الليلي (`#0B111E`).
- **الهوية البصرية والانترو وصفحة «عن المنصة» (`SiteEntrySplash.tsx`, `MascotIntro.tsx`, `AcademicBackdrop.tsx`, `LandingPage.tsx`):**
  - إضافة **انترو الطالب الخريج المتحرك بـ GSAP** عند فتح الموقع (مع زر «تخطي الانترو» أو `Esc`).
  - إضافة **خلفية علمية متحركة هادية** برموز الكتب والعلم خلف صفحات المنصة.
  - تحريك رسمة المفتاح وبوابة القفل (`LoginKeyholeArt`) في صفحة الدخول/إنشاء الحساب.
  - تحسين صفحة **«عن المنصة» (`/welcome`)**: إزالة مربع الهيرو المكرر ومربع تصفح المواد، تناسق وتكبير رسومات وخطوط كروت الخطوات الأربعة (1–4)، وإضافة دائرة شخبطة يدوية متحركة تترسم حول `EELU EXAMS`.

---

## حالة العمل الجماعي (برانش `dev`)

للمتابعة السريعة للفريق قبل الدمج في `main`:
- **صفحة الأدمن (`AdminPage.tsx`):** لا تزال تحتاج تظبيط UX/UI إضافي وربطها الكامل بـ Supabase.
- **صفحة الاختبار (`ExamSessionPage.tsx`):** لا تزال تحتاج تظبيط و**اختبار بشري شامل (Human QA)** على موبايل وديسكتوب.
- **اختبار اللوجيك الكامل:** التحقق الشامل من لوجيك الدرجات، الصلاحيات (RLS)، وحالات الزائر مقابل المسجّل.
- **الخطوات القادمة:** ربط موديل استخراج الأسئلة بالـ AI + موديل تصحيح المقالي بالـ AI + Brevo للإيميلات + اختبارات Playwright.
