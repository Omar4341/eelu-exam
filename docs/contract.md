# EELU Exams — Backend & Data Contract (`docs/contract.md`)

هذا العقد هو المرجع التقني لقاعدة بيانات Postgres (Supabase) وسياسات RLS وواجهات دوال الخادم (RPCs).

## 1. الجداول الأساسية (Schema Overview)

| الجدول | الوصف | ملاحظات أمان |
| --- | --- | --- |
| `academic_years` | الفرق الدراسية (الفرقة 1..4) | قراءة عامة للمسجلين، تعديل للأدمن فقط |
| `profiles` | ملف المستخدم المرتبط بـ `auth.users(id)` | يقرأ الطالب ملفه ويحدّث اسمه/فرقته عند التسجيل؛ الأدمن يقرأ ويعدّل الكل |
| `user_roles` | مصدر الصلاحية الوحيد (`student` / `admin`) | **لا يستطيع الطالب التعديل أو الإدراج أبداً** |
| `folders` | المواد الدراسية لكل فرقة | قراءة لطلاب نفس الفرقة والأدمن |
| `folder_resources` | الموارد (PDF، فيديو YouTube، صورة، رابط) | قراءة لطلاب نفس الفرقة والأدمن |
| `exams` | بيانات الاختبار (المدة، عدد المحاولات، التوزيع المتساوي، سياسة المراجعة) | قراءة للمنشورة في فرقة الطالب |
| `exam_versions` | إصدارات الاختبار (تُنشأ عند تعديل الأسئلة) | يحفظ ترتيب الأسئلة الثابت لكل إصدار |
| `questions` | نص السؤال، النوع، الخيارات (بدون الإجابة الصحيحة)، النقاط، الأرشفة (`archived_at`) | **لا يحتوي أي إجابة صحيحة** |
| `question_keys` | **مفاتيح التصحيح:** `correct_answer`, `accepted_answers`, `answer_image`, `explanation`, `grading_instructions` | **RLS مغلق تماماً على الطالب** (الأدمن أو دوال الخادم `SECURITY DEFINER` فقط) |
| `attempts` | محاولات الطالب (`exam_version_id`, `question_order`, `started_at`, `ends_at`, `submitted_at`, `status`, `score`, `max_score`, `needs_manual_grading`) | الطالب يقرأ محاولاته فقط؛ الأدمن يقرأ الكل وينهى المحاولات الجارية |
| `attempt_answers` | إجابات الطالب لكل سؤال (`answer_payload`, `client_seq`, `auto_score`, `manual_score`, `final_score`, `graded_by`) | الحفظ عبر RPC مع التحقق من `client_seq` وعدم تجاوز الوقت |
| `grade_revisions` | سجل إعادة التصحيح (الدرجة القديمة، الجديدة، من عدّلها، السبب) | إدراج عند أي إعادة تصحيح |
| `tickets` | تذاكر الشكاوى (`open`, `replied`, `closed`) مع حد يومي للطالب | الطالب يرى تذاكره فقط؛ الأدمن يرى ويرد على الكل |
| `ticket_messages` | رسائل التذكرة + مرفقات صور خاصة (ممنوع SVG) | مرتبطة بصلاحية التذكرة |
| `notifications` | إشعارات الطالب داخل المنصة | الطالب يقرأ ويعلّم كمقروء لإشعاراته فقط |
| `audit_logs` | سجل متابعة SOC (دخول، تسليم، إنهاء محاولة، إعادة تصحيح، تعديل صلاحيات) | قراءة للأدمن فقط |

## 2. دوال الخادم (Server RPC Signatures)

### `start_attempt(p_exam_id uuid)`
- **الوظيفة:** تتحقق من صلاحية الطالب، عدد المحاولات المسموح، وجود محاولة جارية (ترجعها إن وجدت لاستكمالها بدلاً من إنشاء مكررة)، وتنشئ محاولة مرتبطة بأحدث `exam_version_id`.
- **الاستجابة:**
```json
{
  "attempt_id": "uuid",
  "exam_version_id": "uuid",
  "status": "in_progress",
  "server_now": "2026-12-23T19:00:00Z",
  "started_at": "2026-12-23T19:00:00Z",
  "ends_at": "2026-12-23T20:00:00Z",
  "question_order": ["q1", "q2"],
  "saved_answers": {}
}
```

### `save_attempt_answers(p_attempt_id uuid, p_answers jsonb, p_client_seq integer)`
- **الوظيفة:** تتحقق أن المحاولة تخص الطالب وحالتها `in_progress` والوقت لم ينتهِ (مع سماح 45 ثانية)، ولا تقبل `client_seq` أقدم من المحفوظ لكل سؤال.
- **الاستجابة:**
```json
{
  "ok": true,
  "server_now": "2026-12-23T19:15:00Z",
  "accepted_seq": 14
}
```

### `submit_attempt(p_attempt_id uuid, p_final_answers jsonb, p_client_seq integer)`
- **الوظيفة:**
  1. **Idempotent:** لو المحاولة مسلّمة بالفعل ترجع نفس النتيجة دون إعادة حساب مكرر.
  2. تقبل التسليم خلال فترة السماح (45 ثانية بعد `ends_at`).
  3. تحسب درجات الأسئلة التلقائية من `question_keys` على الخادم فقط.
  4. تطبق قاعدة **التوزيع المتساوي** (أو الأوزان الخام إن عُطّل) وتحسب `score` و`needs_manual_grading`.
- **الاستجابة:**
```json
{
  "attempt_id": "uuid",
  "status": "submitted",
  "score": 5.0,
  "max_score": 10.0,
  "needs_manual_grading": true,
  "submitted_at": "2026-12-23T19:40:00Z"
}
```

### `grade_essay_answer(p_attempt_id uuid, p_question_id uuid, p_manual_score numeric, p_feedback text, p_reason text)`
- **الصلاحية:** أدمن فقط (`is_admin(auth.uid())`).
- **الوظيفة:** تحفظ الدرجة المقالية، تسجّل أي تعديل سابق في `grade_revisions` و`audit_logs`، وتعيد حساب الدرجة النهائية للمحاولة (مع إزالة حالة `needs_manual_grading` عند اكتمال تصحيح كل المقالي).

### `reply_to_ticket(p_ticket_id uuid, p_body text, p_new_status text)`
- **الصلاحية:** أدمن فقط (أو صاحب التذكرة لإضافة رد متابعة).
- **الوظيفة:** تضيف الرسالة، تحدّث حالة التذكرة (`replied` / `closed`)، وتنشئ إشعاراً للطالب (وتُطلق Webhook/Edge Function لإرسال إيميل Brevo بالرابط فقط).

## 3. معادلة التوزيع المتساوي للدرجات (Equal-Weight Grading)
للامتحان ذي الدرجة الكلية $M$ وعدد الأسئلة $N$:
- نصيب كل سؤال: $W_q = \frac{M}{N}$
- درجة الطالب في السؤال $i$ (بدرجة خام $r_i$ من أصل $p_i$):
  $$\text{earned}_i = \frac{r_i}{p_i} \times W_q$$
- **مثال التحقق من `PLAN.md`:** امتحان من $10$، فيه سؤال اختيار من $2$ ومقال من $8$ ($N=2 \Rightarrow W_q = 5$):
  - الأول صحيح: $\frac{2}{2} \times 5 = 5.0$
  - المقال $4$ من $8$: $\frac{4}{8} \times 5 = 2.5$
  - المجموع: $5.0 + 2.5 = 7.5$ من $10$.
