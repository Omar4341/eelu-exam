# QA Fix Plan — Etqan (إتقان)

## Release evidence for 25 December 2026

The 15 items below track the supplied review against base commit `79cce25`. Twelve changes have local test coverage. C1 and C3 share an environment check. L2 records a configuration decision. A checked implementation box means local completion only. Code excerpts and line numbers document the original report. The active files and tests define the current behavior.

`0009_atomic_exam_writes.sql` already owns version `0009`. Apply only missing versions in order. The two changes in this plan use `0010_question_select_rls_fix.sql` and `0011_terminate_attempt_soc_log.sql`. The workspace also contains a separate `0012` change. Confirm its inclusion in the release manifest independently.

Local evidence includes `pnpm test` with an in-memory PostgreSQL database and synthetic Auth fixtures, `pnpm build`, strict Worker TypeScript checks and a local Worker bundle. Wrangler served nine local routes under each environment configuration. Actual Staging, Production and R2 sign-off require separate evidence.

The original priorities are C and H for release blockers, M for the next release and L for improvements. Run the checklist below against the exact release candidate.

---

## Critical

### C1 — Confirm the migration history of each target environment

- [ ] Environment evidence required. Check the ledger for each target independently. The repository does not establish the state of either database.
- **Files:** `supabase/migrations/0002_auth_roles_mfa_hardening.sql` through `supabase/migrations/0008_soc_hardening.sql`
- **Reported baseline** The Worker and frontend code assume migrations 0002–0008 are applied. If the target database runs only migration 0001, the following regressions exist:
  - `is_admin(uid)` does not verify `uid = auth.uid()` (0001 definition, lines 95–99).
  - `start_attempt()` does not enforce academic-year isolation.
  - `save_attempt_answers()` can overwrite a `locked = true` answer.
  - `lock_and_check_answer()` and `get_attempt_review_keys()` do not exist.
  - Direct client INSERT into `tickets` / `ticket_messages` is permitted.
  - `file_assets` table does not exist.
  - SOC ban triggers on `attempts` / `tickets` are absent.
- **Release check** Compare each database’s migration ledger with the approved release manifest. Account for manual changes before applying any missing migration. Review the Staging results before the Production release.
- **Evidence** Record the target, migration versions, release commit, date and operator under D1 and D2.

---

### C2 — Guest check-answer endpoint discloses full answer keys

- [x] Implemented locally. The Worker returns only feedback.isCorrect. The client discards legacy extra fields and obtains partial matching credit from the batch grader. Covered by step2ExamsSecurity, attemptEngine, remoteContracts and examScreens tests.
- **File:** `worker/src/guestExam.ts`
- **Lines:** 131–133
- **Reported baseline**
  ```typescript
  return jsonResponse({ ok: true, feedback: {
    isCorrect: raw === question.raw_points, correctAnswer: key.correctAnswer, explanation: key.explanation,
  }}, 200, request, env);
  ```
  The `/api/public/exams/:id/check-answer` endpoint returns `correctAnswer` and `explanation` for any question in a `allow_guest=true` + `allow_instant_check=true` exam. A client can iterate all question IDs (up to 40 requests/minute) and extract the complete answer key without completing the exam.
- **Original proposal** Remove `correctAnswer` and `explanation` from the single-question check response. Return only `isCorrect` (boolean) and a generic message. The full feedback must remain available only through `get_attempt_review_keys()` for authenticated students after submission.
  ```typescript
  return jsonResponse({ ok: true, feedback: {
    isCorrect: raw === question.raw_points,
  }}, 200, request, env);
  ```
- **Acceptance check** Call `POST /api/public/exams/{examId}/check-answer` with a valid question payload. Assert the response body contains `isCorrect` and does NOT contain `correctAnswer` or `explanation` keys.

---

### C3 — `is_admin(uid)` accepts arbitrary UUID (migration 0001 only)

- [ ] Covered by 0002 in the local schema. Confirm the deployed version under C1. No additional migration is needed.
- **File:** `supabase/migrations/0001_initial_schema.sql`
- **Lines:** 95–99
- **Reported baseline**
  ```sql
  create or replace function public.is_admin(uid uuid)
  returns boolean ... as $$
    select exists (select 1 from public.user_roles where user_id = uid and role = 'admin');
  $$;
  ```
  The function does not verify `uid = auth.uid()`. Any authenticated user calling `is_admin('<admin_uuid>')` receives `true`.
- **Original proposal** Migration 0002 (lines 128–138) redefines `is_admin` to require `uid = auth.uid() and public.is_verified_admin()`. This fix is delivered by applying migration 0002 (tracked by C1). No separate code change is needed beyond C1.
- **Acceptance check** Confirm `0002` in the target ledger. This migration revokes direct execution of `is_admin(uuid)` from application roles. A direct client call cannot be expected to return a boolean. Use the application role flow for acceptance.

---

## High

### H1 — `questions_select` RLS policy allows reading questions outside the attempt's version

- [x] Implemented locally in 0010. A student starts or resumes the attempt before the client loads missing assigned questions. Covered by examDatabase, attemptEngine and remoteContracts tests.
- **File:** `supabase/migrations/0004_exams_folders_hardening.sql`
- **Lines:** 192–202
- **Reported baseline**
  ```sql
  create policy "questions_select" on public.questions
    for select to authenticated using (
      public.is_verified_admin()
      or (
        archived_at is null
        and exists (
          select 1 from public.attempts a
          where a.exam_id = questions.exam_id and a.user_id = auth.uid()
        )
      )
    );
  ```
  The policy checks only that an attempt exists for the same `exam_id`. It does not verify that the specific question was included in that attempt's `question_order`. The intended behavior is to show the questions assigned in at least one of the student’s own attempts.
- **Original proposal** Add a condition that the question ID must be present in the attempt's `question_order` array. Create a new migration `0010_question_select_rls_fix.sql`:
  ```sql
  drop policy if exists "questions_select" on public.questions;
  create policy "questions_select" on public.questions
    for select to authenticated using (
      public.is_verified_admin()
      or (
        archived_at is null
        and exists (
          select 1 from public.attempts a
          where a.exam_id = questions.exam_id
            and a.user_id = auth.uid()
            and questions.id = any(a.question_order)
        )
      )
    );
  ```
- **Acceptance check** As a student with an old attempt for exam X, query `select id from questions where exam_id = 'X' and archived_at is null;`. Assert only questions whose IDs appear in `attempts.question_order` for that student are returned. Add a new question to the exam (as admin) and confirm the student cannot read it until they start a new attempt that includes it.

---

### H2 — Unauthenticated SOC event ingestion allows spoofed `actor_email`

- [x] Implemented locally. Only verified identity populates the email field. Anonymous failed logins retain the trusted IP. Covered by step6SocSecurity and remoteContracts tests.
- **File:** `worker/src/soc.ts`
- **Lines:** 270–275
- **Reported baseline**
  ```typescript
  const emailToStore =
    verifiedEmail ??
    (action === 'login_failure' && typeof body.actor_email === 'string'
      ? body.actor_email.trim().toLowerCase().slice(0, 180)
      : null);
  ```
  The `/api/soc/events` endpoint accepts `actor_email` from the client body when the request is unauthenticated and `action === 'login_failure'`. The supplied email was unverified. The rule in 0008 correlates failed logins by user ID or IP. The report does not establish an automatic ban based on this field.
- **Original proposal** Remove the client-supplied `actor_email` path entirely. For unauthenticated `login_failure` events, store `null` as the email and rely solely on `CF-Connecting-IP` (already recorded by the Worker) for correlation.
  ```typescript
  const emailToStore = verifiedEmail ?? null;
  ```
- **Acceptance check** Send `POST /api/soc/events` without an Authorization header with body `{"action":"login_failure","result":"failure","summary":"test","actor_email":"victim@example.com"}`. Query `soc_events` and assert the `actor_email` column is `null` for the inserted row. Confirm the `ip_address` column contains the request's CF-Connecting-IP.

---

### H3 — `socService.recordEvent` silently returns `{ ok: true }` for server-only actions

- [x] Implemented locally for the connected service. Local-only event storage retains its existing behavior. Covered by remoteContracts tests.
- **File:** `src/services/socService.ts`
- **Lines:** 335–339
- **Reported baseline**
  ```typescript
  if (isSupabaseConfigured && supabase) {
    if (!CLIENT_TELEMETRY_ACTIONS.has(input.action)) {
      return { ok: true };
    }
  ```
  Actions like `admin_action` and `data_export` are not in `CLIENT_TELEMETRY_ACTIONS`. The function returns `{ ok: true }` without sending anything to the server. Callers that depend on the return value for audit confirmation incorrectly believe the event was recorded.
- **Original proposal** Return an explicit non-success result with a descriptive error so callers can handle it correctly.
  ```typescript
  if (!CLIENT_TELEMETRY_ACTIONS.has(input.action)) {
    return { ok: false, error: 'This action is server-only and cannot be recorded from the client.' };
  }
  ```
- **Acceptance check** Call `socService.recordEvent({ action: 'admin_action', result: 'success', summary: 'test' })` in a test harness. Assert the return value is `{ ok: false, error: 'This action is server-only and cannot be recorded from the client.' }`.

---

### H4 — `answer_image` download authorization does not enforce academic-year isolation

- [x] Implemented locally. The exam query includes its folder. The Worker checks the current year, active folder, review policy and a qualifying attempt. Covered by step3FilesSecurity tests.
- **File:** `worker/src/files.ts`
- **Lines:** 644–666 (the `answer_image` branch of `canStudentReadAsset`)
- **Reported baseline**
  ```typescript
  if (asset.purpose === 'answer_image') {
    if (!asset.exam_id) return false;
    const [eRes, aRes] = await Promise.all([
      fetchFn(/* exam review_policy */),
      fetchFn(/* student attempts for exam */),
    ]);
    const policy = eRows[0]?.review_policy;
    if (policy === 'after_submit') {
      return aRows.some((a) => a.status === 'submitted' || a.status === 'graded');
    }
    if (policy === 'after_grading') {
      return aRows.some((a) => a.status === 'graded');
    }
    return false;
  }
  ```
  The check verifies `review_policy` and attempt status but does not verify that the student's `academic_year_id` matches the folder's `academic_year_id`. If a student somehow has an attempt for an exam outside their year (possible if migration 0004's `start_attempt` year check was bypassed or not yet applied), they can download answer images for that exam.
- **Implementation** Read the folder using the exam’s foreign key and fetch the student profile in parallel. Check review eligibility with an attempt query filtered by the allowed statuses before applying the row limit.
- **Acceptance check** Run `tests/step3FilesSecurity.test.ts`. Confirm that matching years, an active folder, and the correct status are all required. Test a real R2 review image on Staging under D3.

---

### H5 — `terminate_attempt` RPC does not log a SOC event

- [x] Implemented locally in 0011. The SOC event and audit entry share the termination transaction. The attempt owner is user_id and the administrator is identified by metadata.terminated_by. Covered by examDatabase tests, including repeated termination and previously submitted attempts.
- **File:** `supabase/migrations/0007_announcements_audit.sql`
- **Lines:** 200–344 (the `terminate_attempt` function body)
- **Reported baseline** The function writes to `audit_logs` (line 321) but does not insert a row into `soc_events`. Administrative termination of a student's attempt is a high-sensitivity operation that should appear in the SOC dashboard alongside other `admin_action` events. The frontend `platformService.terminateAttempt` (`src/services/platformService.ts` lines 188–197) also does not log a SOC event.
- **Implementation** `0011_terminate_attempt_soc_log.sql` keeps the original grading path and grants. The RPC calls `soc_ingest_event` between updating the attempt and inserting the audit row. The metadata holds the IDs and score. Retries return the existing receipt before either log write.
- **Acceptance check** Run `tests/examDatabase.test.ts`. Confirm one high-severity administrative event and one audit row for an actual termination, with no duplicates on retry.

---

## Medium

### M2 — `csvCell` has no output length cap

- [x] Implemented locally. The limit is 5000 UTF-16 units before quoting. A surrogate pair at the cut point stays intact. Covered by csv tests.
- **File:** `src/lib/csv.ts`
- **Lines:** 1–8
- **Reported baseline**
  ```typescript
  export function csvCell(value: string | number | null | undefined): string {
    const text = String(value ?? '');
    const prefix = typeof value === 'string' && FORMULA_PREFIX.test(text) ? "'" : '';
    return '"' + prefix + text.replace(/"/g, '""') + '"';
  }
  ```
  The formula-injection guard is present, but there is no limit on the cell text length. A very long string (e.g. 100 KB) passes through and can cause issues when opening the CSV in spreadsheet applications.
- **Original proposal** Add a length cap before escaping:
  ```typescript
  export function csvCell(value: string | number | null | undefined): string {
    const raw = String(value ?? '');
    const text = raw.length > 5000 ? raw.slice(0, 5000) : raw;
    const prefix = typeof value === 'string' && FORMULA_PREFIX.test(text) ? "'" : '';
    return '"' + prefix + text.replace(/"/g, '""') + '"';
  }
  ```
- **Acceptance check** Verify the input limit, formula prefix protection, escaped quotes, numeric grades and Unicode boundaries with `tests/csv.test.ts`. Escaping may make the serialized CSV longer than the cell content.

---

### M3 — `examDraft` localStorage entries are never cleaned up

- [x] Implemented locally. Only the first save of an opened attempt scans older, dated drafts for the same account. The current attempt, undated drafts and later edits in other tabs are preserved. Covered by attemptEngine tests.
- **File:** `src/lib/examDraft.ts`
- **Lines:** 14–26 (the `save` function) and 7–8 (key construction)
- **Reported baseline** Drafts are stored under `etqan_draft_v2_{userId}_{attemptId}`. The `clearSubmitted` function (lines 96–110) removes a draft only after a confirmed submission. If a student abandons an attempt without submitting, the draft remains in localStorage indefinitely. Over time, multiple abandoned drafts can fill the 5–10 MB localStorage quota and block new saves.
- **Implementation** Save an ISO `savedAt` value and expire other same-account snapshots older than seven days. A failed cleanup must leave the active save usable. The old index is a question position.
- **Acceptance check** Run the account-specific draft tests in `tests/attemptEngine.test.ts` to exercise retention, cross-tab edits and storage failures.

---

### M6 — CSP `img-src` allows any HTTPS origin

- [x] Implemented locally. The Worker and image preview helper share the same avatar origin. External question images and image resources outside the list open only through an explicit link. Covered by step1AuthSecurity and examScreens tests.
- **File:** `worker/src/security.ts`
- **Line:** 152
- **Reported baseline**
  ```typescript
  "img-src 'self' data: blob: https:",
  ```
  The `https:` source permits images from any HTTPS origin. This allows external pixel-tracking and broadens the content surface.
- **Acceptance check** Confirm the local Worker’s `img-src` directive, same-origin images, uploaded files and Google avatars. Exercise external study links and existing covers on Staging. Re-upload third-party covers as managed assets if needed.

---

## Low

### L1 — `verifySupabaseActor` does not explicitly check JWT `exp` claim

- [x] Implemented locally. After Supabase verification the Worker rejects an expired or malformed exp when present, before reading the role. Covered by step1AuthSecurity tests.
- **File:** `worker/src/security.ts`
- **Lines:** 367–382
- **Reported baseline** The Worker validates the token by calling Supabase `/auth/v1/user`. If Supabase Auth is misconfigured or has a bug that accepts expired tokens, the Worker will accept them too. The `decodeVerifiedJwtPayload` function (lines 321–332) decodes the payload but the `exp` claim is never checked.
- **Acceptance check** Use the local verified-session fixtures in `tests/step1AuthSecurity.test.ts` for expired, malformed and current timestamps.

---

### L2 — Public Supabase project origin

- [x] Configuration decision. Keep the public project origin in environment-specific settings. The pending production placeholder must be replaced with the approved origin before release. See D8.
- **Reason** `config/publicEnv.ts` intentionally supplies the origin to the browser. `tests/stagingTargetGuard.ts` also reads the production origin from `wrangler.toml` to guard against running the Staging suite on Production. Keep service credentials in Worker secrets.
- **Acceptance check** Confirm that the frontend and Worker point to the same target project and that the Staging and Production origins are distinct.

---

### L3 — `_headers` does not set HSTS for static assets

- [x] Implemented locally. Static assets and HTML carry HSTS. Cache rules remain path-specific. Covered by staticAssets tests and local Wrangler responses.
- **File:** `public/_headers`
- **Lines:** 1–17
- **Reported baseline** The Worker adds `Strict-Transport-Security` to HTML responses (index.ts line 72), but static assets served from `/assets/*` and `/team/*` via the `_headers` file do not receive the HSTS header.
- **Original proposal** Add a catch-all rule at the top of `public/_headers`:
  ```
  /*
    Strict-Transport-Security: max-age=31536000; includeSubDomains
  ```
- **Acceptance check** Confirm one-year HSTS with `includeSubDomains` on HTML and a built asset. Retain the other HSTS directives in the release configuration.

---

### L4 — `attemptEngine` uses `Math.random()` for question shuffling

- [x] Implemented locally. Local and guest shuffling uses crypto.getRandomValues with rejection sampling to avoid modulo bias. The assigned server order stays intact. Covered by a deterministic attemptEngine test.
- **File:** `src/services/attemptEngine.ts`
- **Lines:** 71–74
- **Reported baseline**
  ```typescript
  const j = Math.floor(Math.random() * (i + 1));
  [blocks[i], blocks[j]] = [blocks[j], blocks[i]];
  ```
  `Math.random()` is not cryptographically secure. For high-stakes exams, the shuffle sequence could be predictable.
- **Acceptance check** Verify that a draw outside the largest complete range is retried, each question appears once and grouped questions stay in order. Use the deterministic fixture in `tests/attemptEngine.test.ts`.

---

## Deployment & Out-of-Code Checklist

Record the commit, target, date and responsible reviewer for each environment. Keep credentials out of the evidence.

- [ ] **D1** Reconcile Staging history through `0009_atomic_exam_writes.sql`. Apply only approved missing versions.
- [ ] **D2** Roll out the compatible frontend and Worker together. Confirm `0010` and `0011` on Staging in numeric order. Reconcile any later migrations separately with the release manifest. Retain the previous build for rollback.
- [ ] **D3** Complete a Staging run with a first attempt, a later version, reconnection, save, lock, submission, review, file upload, answer image and the 7.5/10 grading example. Check a guest matching question and a retried administrative termination.
- [ ] **D4** Match the deployed RLS policies to the role, year and ownership matrix in the hardening plan.
- [ ] **D5** Confirm the correct private R2 bucket binding for each environment.
- [ ] **D6** Confirm deployment secrets for Supabase service access, Turnstile, rate limits, mail and Gemini for each enabled service. Record only configuration status.
- [ ] **D7** Confirm `ALLOW_LOCALHOST = "false"` on the deployed production Worker. The local production configuration has this value.
- [ ] **D8** Confirm each exact `APP_ORIGIN`. Replace `REPLACE_WITH_PROD_REF` with the approved Production project reference in the release configuration. Match the frontend’s public origin to the correct Worker environment.
- [ ] **D9** Repeat `pnpm build`, `pnpm test` and the strict Worker type check on the final release commit. Record the Staging suite separately.
- [ ] **D10** Record the five acceptance groups and release owner’s decision in `docs/PRODUCTION_HARDENING_PLAN_AR.md`, including the rollback plan.
- [ ] **D11** After approved Production deployment, confirm migration history, target bindings and read-only service health. Keep the integration test suite restricted to Staging.
