# دليل تشغيل المشروع للفريق — Team Ao Nexus (إتقان / ETQAN)

هذا الدليل يشرح لأعضاء الفريق كيفية تشغيل المشروع محلياً والتعديل عليه بأمان على برانش `dev` وبيئة **Staging** بدون الحاجة لأي مفاتيح سرية (Backend Secrets).

---

## 1. المتطلبات
- **Node.js 20+**
- **pnpm** (`npm install -g pnpm`)
- **Git**

---

## 2. تنزيل المشروع وتثبيت الحزم
```bash
git clone https://github.com/Omar4341/eelu-exam.git
cd eelu-exam
git checkout dev
git pull origin dev
pnpm install
```

---

## 3. إعداد ملف `.env.local` (المفاتيح العامة فقط)
انسخ `.env.example` إلى `.env.local`:
```bash
cp .env.example .env.local
```
واطلب من قائد الفريق (عمر) الـ 3 قيم **العامة** لبيئة Staging (هذه القيم آمنة للواجهة الأمامية فقط، وممنوع رفع `.env.local` على Git — هو مضاف في `.gitignore`):
```env
VITE_SUPABASE_URL=https://ocnbcnhtuygpezbtdyoa.supabase.co
VITE_SUPABASE_ANON_KEY=<المفتاح العام Publishable لبيئة Staging>
VITE_TURNSTILE_SITE_KEY=<مفتاح Turnstile العام Site Key>
```

> **ممنوع تماماً** وضع `SUPABASE_SERVICE_ROLE_KEY` أو `GEMINI_API_KEY` أو `GMAIL_APP_PASSWORD` أو `TURNSTILE_SECRET_KEY` داخل `.env.local` أو أي متغير يبدأ بـ `VITE_`.

---

## 4. تشغيل المشروع محلياً
```bash
pnpm dev
```
افتح المتصفح على `http://localhost:5173`.
- أي طلب لـ `/api/*` (رفع الملفات، الذكاء الاصطناعي، إشعارات التذاكر، الـ SOC، نسيت كلمة السر) يُحوَّل تلقائياً عبر `vite.config.ts` إلى Staging Worker (`https://etqan-staging.etqan-ao.workers.dev`) — لذلك كل الميزات ستعمل لديك فوراً بدون تشغيل Worker محلياً أو امتلاك أسرار السيرفر!
- لو بتعدل داخل مجلد `worker/src/*` وعايز تختبر الـ Worker محلياً: شغّل `pnpm exec wrangler dev --env staging` مع ملف `.dev.vars` محلي (مُتجاهَل في Git).

---

## 5. تشغيل الاختبارات وفحص البناء
- **اختبارات الوحدات والأمان (تعمل بدون أي أسرار):**
  ```bash
  pnpm test
  ```
  *(ملاحظة: اختبارات `tests/stagingRls.integration.test.ts` تتخطى نفسها تلقائياً لو مفيش `.env.staging.test` على جهازك، فباقي اختبارات الوحدات تشتغل وتنجح بسلاسة).*
- **التأكد من البناء وTypeScript قبل أي Push:**
  ```bash
  pnpm build
  ```

---

## 6. قواعد شغل الفريق على Git
1. اشتغل دائماً على برانش جديد مأخوذ من `dev` (مثال: `git checkout -b feat/exam-ui-tweaks dev`) ثم افتح Pull Request إلى `dev`.
2. **لا ترفع مباشرة على `main`** ولا تلمس بيئة Production.
3. تأكد بـ `git status` إن مفيش أي ملف `.env*` قبل الكوميت.
4. لو عايز تختبر تعديلاتك لايف بعد دمجها في `dev`، بيئة التجارب الحية هي:
   `https://etqan-staging.etqan-ao.workers.dev`
