/**
 * REAL Staging Supabase SQL / RLS Integration Test Suite.
 *
 * - Reads credentials ONLY from gitignored local `.env.staging.test` (never committed).
 * - STRICTLY REFUSES to run against production (`assertSafeStagingTarget`).
 * - Creates its own unique ephemeral test users and deletes ALL of them in `afterAll`.
 * - Skipped automatically during normal `pnpm test` when `.env.staging.test` is absent.
 * - Run explicitly via: `pnpm test:staging`
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorkerHandler } from '../worker/src/index';
import { hashRateLimitKey, type WorkerEnv } from '../worker/src/security';
import {
  assertSafeStagingTarget,
  extractProductionSupabaseUrlFromWrangler,
} from './stagingTargetGuard';

interface NodeProcessLike {
  env?: Record<string, string | undefined>;
  cwd?: () => string;
}

interface NodeFsLike {
  existsSync(p: string): boolean;
  readFileSync(p: string, enc: 'utf8'): string;
}

interface NodePathLike {
  join(...paths: string[]): string;
}

const nodeProcess = (globalThis as unknown as { process?: NodeProcessLike }).process;
const nodeEnv = nodeProcess?.env ?? {};
const fsMod = (await import(/* @vite-ignore */ 'node:' + 'fs')) as NodeFsLike;
const pathMod = (await import(/* @vite-ignore */ 'node:' + 'path')) as NodePathLike;

function loadDotEnvFile(filePath: string): Record<string, string> {
  if (!fsMod.existsSync(filePath)) return {};
  const out: Record<string, string> = {};
  const lines = fsMod.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '');
    out[key] = val;
  }
  return out;
}

const rootDir = nodeProcess?.cwd?.() ?? '.';
const envFilePath = pathMod.join(rootDir, '.env.staging.test');
const fileVars = loadDotEnvFile(envFilePath);
const wranglerPath = pathMod.join(rootDir, 'wrangler.toml');
const wranglerContent = fsMod.existsSync(wranglerPath)
  ? fsMod.readFileSync(wranglerPath, 'utf8')
  : '';
const prodUrlInWrangler = extractProductionSupabaseUrlFromWrangler(wranglerContent);

const stagingUrl = fileVars.STAGING_SUPABASE_URL || nodeEnv.STAGING_SUPABASE_URL || '';
const stagingAnonKey =
  fileVars.STAGING_SUPABASE_ANON_KEY || nodeEnv.STAGING_SUPABASE_ANON_KEY || '';
const stagingServiceKey =
  fileVars.STAGING_SUPABASE_SERVICE_ROLE_KEY || nodeEnv.STAGING_SUPABASE_SERVICE_ROLE_KEY || '';
const allowRun = fileVars.STAGING_TEST_ALLOW_RUN || nodeEnv.STAGING_TEST_ALLOW_RUN || '';
const projectEnv = fileVars.STAGING_PROJECT_ENV || nodeEnv.STAGING_PROJECT_ENV || '';
const stagingWorkerOrigin =
  fileVars.STAGING_WORKER_ORIGIN || nodeEnv.STAGING_WORKER_ORIGIN || '';
const stagingTurnstileSecret =
  fileVars.STAGING_TURNSTILE_SECRET_KEY ||
  nodeEnv.STAGING_TURNSTILE_SECRET_KEY ||
  // Cloudflare's official dummy always-fail Turnstile secret for staging verification
  '2x0000000000000000000000000000000AA';
const expectSupabaseCaptcha =
  (fileVars.STAGING_EXPECT_SUPABASE_CAPTCHA || nodeEnv.STAGING_EXPECT_SUPABASE_CAPTCHA || 'true')
    .toLowerCase() !== 'false';

const hasStagingConfig = Boolean(stagingUrl && stagingAnonKey && stagingServiceKey);

describe.skipIf(!hasStagingConfig)(
  'Real Staging Supabase SQL & RLS Integration Tests (Refuses Production)',
  () => {
    let serviceClient: SupabaseClient;
    let anonClient: SupabaseClient;
    let studentAClient: SupabaseClient;
    let studentBClient: SupabaseClient;
    let adminAal1Client: SupabaseClient;

    const createdUserIds: string[] = [];
    const createdFolderIds: string[] = [];
    const createdRateLimitHashes: string[] = [];
    const runTag = `stgtest_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    let studentAId = '';
    let studentAEmail = '';
    let studentBId = '';
    let adminAal1Id = '';
    let normalizedStagingUrl = '';

    // Step 2 ephemeral exam fixtures (deleted automatically in afterAll)
    let year1GuestExamId = '';
    let year1McqQuestionId = '';
    let year1EssayQuestionId = '';
    let year2PrivateFolderId = '';
    let year2PrivateExamId = '';

    beforeAll(async () => {
      // 1. Refuse to run unless target is proven to be Staging (never Production)
      const safe = assertSafeStagingTarget({
        allowRun,
        projectEnv,
        nodeEnv: nodeEnv.NODE_ENV,
        stagingUrl,
        productionUrlFromConfig: prodUrlInWrangler,
      });
      normalizedStagingUrl = safe.normalizedUrl;

      const noPersist = { auth: { persistSession: false, autoRefreshToken: false } };
      serviceClient = createClient(safe.normalizedUrl, stagingServiceKey, noPersist);
      anonClient = createClient(safe.normalizedUrl, stagingAnonKey, noPersist);

      // 2. Create ephemeral test users (always cleaned up in afterAll)
      const password = `TmpPass!${Date.now()}Aa1`;

      const createUser = async (email: string, fullName: string) => {
        const res = await serviceClient.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { full_name: fullName },
        });
        if (res.error || !res.data.user) {
          throw new Error(`Failed creating test user ${email}: ${res.error?.message}`);
        }
        createdUserIds.push(res.data.user.id);
        return res.data.user.id;
      };

      const emailA = `${runTag}_stu_a@example.test`;
      const emailB = `${runTag}_stu_b@example.test`;
      const emailAdmin = `${runTag}_admin@example.test`;

      studentAEmail = emailA;
      studentAId = await createUser(emailA, 'Test Student A');
      studentBId = await createUser(emailB, 'Test Student B');
      adminAal1Id = await createUser(emailAdmin, 'Test Admin AAL1');

      // Promote admin user in user_roles (without MFA -> remains aal1!)
      const promote = await serviceClient
        .from('user_roles')
        .upsert({ user_id: adminAal1Id, role: 'admin' });
      if (promote.error) throw promote.error;

      // Sign in as studentA, studentB, and admin (aal1)
      studentAClient = createClient(safe.normalizedUrl, stagingAnonKey, noPersist);
      const loginA = await studentAClient.auth.signInWithPassword({ email: emailA, password });
      if (loginA.error) throw loginA.error;

      studentBClient = createClient(safe.normalizedUrl, stagingAnonKey, noPersist);
      const loginB = await studentBClient.auth.signInWithPassword({ email: emailB, password });
      if (loginB.error) throw loginB.error;

      adminAal1Client = createClient(safe.normalizedUrl, stagingAnonKey, noPersist);
      const loginAdmin = await adminAal1Client.auth.signInWithPassword({
        email: emailAdmin,
        password,
      });
      if (loginAdmin.error) throw loginAdmin.error;

      // Seed ephemeral Step 2 fixtures (Year 1 allow_guest=true exam + Year 2 private exam)
      const f1 = await serviceClient
        .from('folders')
        .insert({
          academic_year_id: 1,
          title: `Test Folder Y1 ${runTag}`,
          code: 'TST1',
          allow_guest: true,
        })
        .select('id')
        .single();
      if (f1.error || !f1.data) throw f1.error;
      createdFolderIds.push(f1.data.id);

      const f2 = await serviceClient
        .from('folders')
        .insert({
          academic_year_id: 2,
          title: `Test Folder Y2 ${runTag}`,
          code: 'TST2',
          allow_guest: false,
        })
        .select('id')
        .single();
      if (f2.error || !f2.data) throw f2.error;
      year2PrivateFolderId = f2.data.id;
      createdFolderIds.push(f2.data.id);

      const e1 = await serviceClient
        .from('exams')
        .insert({
          folder_id: f1.data.id,
          title: `Test Exam Y1 ${runTag}`,
          total_points: 10,
          equal_weight: true,
          max_attempts: 2,
          is_published: true,
          allow_guest: true,
          allow_instant_check: true,
        })
        .select('id')
        .single();
      if (e1.error || !e1.data) throw e1.error;
      year1GuestExamId = e1.data.id;

      const e2 = await serviceClient
        .from('exams')
        .insert({
          folder_id: f2.data.id,
          title: `Test Exam Y2 ${runTag}`,
          total_points: 10,
          equal_weight: true,
          max_attempts: 1,
          is_published: true,
          allow_guest: false,
        })
        .select('id')
        .single();
      if (e2.error || !e2.data) throw e2.error;
      year2PrivateExamId = e2.data.id;

      // 2-pt MCQ + 8-pt Essay (tests 7.5/10 equal-weight & instant lock!)
      const qMcq = await serviceClient
        .from('questions')
        .insert({
          exam_id: year1GuestExamId,
          question_type: 'single_choice',
          prompt: `MCQ ${runTag}`,
          options: [
            { id: 'a', text: 'Wrong' },
            { id: 'b', text: 'Right' },
          ],
          raw_points: 2,
          sort_order: 1,
        })
        .select('id')
        .single();
      if (qMcq.error || !qMcq.data) throw qMcq.error;
      year1McqQuestionId = qMcq.data.id;

      const qEssay = await serviceClient
        .from('questions')
        .insert({
          exam_id: year1GuestExamId,
          question_type: 'essay',
          prompt: `Essay ${runTag}`,
          raw_points: 8,
          sort_order: 2,
        })
        .select('id')
        .single();
      if (qEssay.error || !qEssay.data) throw qEssay.error;
      year1EssayQuestionId = qEssay.data.id;

      await serviceClient.from('question_keys').insert([
        {
          question_id: year1McqQuestionId,
          correct_answer: 'b',
          explanation: 'Because B is right',
          grading_instructions: 'SECRET_RUBRIC_DO_NOT_LEAK',
        },
        {
          question_id: year1EssayQuestionId,
          correct_answer: null,
          grading_instructions: 'SECRET_ESSAY_RUBRIC',
        },
      ]);

      const ver1 = await serviceClient
        .from('exam_versions')
        .insert({
          exam_id: year1GuestExamId,
          version_number: 1,
          question_ids: [year1McqQuestionId, year1EssayQuestionId],
        })
        .select('id')
        .single();
      if (ver1.error || !ver1.data) throw ver1.error;

      await serviceClient
        .from('exams')
        .update({ current_version_id: ver1.data.id })
        .eq('id', year1GuestExamId);
    }, 30000);

    afterAll(async () => {
      if (!serviceClient) return;
      for (const fid of createdFolderIds) {
        await serviceClient.from('folders').delete().eq('id', fid);
      }
      for (const h of createdRateLimitHashes) {
        await serviceClient.from('rate_limit_buckets').delete().eq('key_hash', h);
      }
      for (const uid of createdUserIds) {
        await serviceClient.from('audit_logs').delete().eq('actor_id', uid);
        await serviceClient.from('audit_logs').delete().eq('target_id', uid);
        await serviceClient.auth.admin.deleteUser(uid);
      }
    }, 30000);

    it('refuses anon calls to all sensitive RPCs and rate-limit functions', async () => {
      const r1 = await anonClient.rpc('change_my_academic_year', { p_year: 2 });
      expect(r1.error).not.toBeNull();

      const r2 = await anonClient.rpc('admin_list_users');
      expect(r2.error).not.toBeNull();

      const r3 = await anonClient.rpc('is_admin', { uid: adminAal1Id });
      expect(r3.error).not.toBeNull();

      const fakeHash = await hashRateLimitKey('test', 'anon', 'p');
      const r4 = await anonClient.rpc('consume_rate_limit', {
        p_key_hash: fakeHash,
        p_max_requests: 5,
        p_window_seconds: 60,
      });
      expect(r4.error).not.toBeNull();
    });

    it('prevents a student from self-promoting, reading other profiles, reading question_keys, or directly updating academic_year_id', async () => {
      // Cannot self-promote in user_roles (with .select() + authoritative service_role DB check)
      const promo = await studentAClient
        .from('user_roles')
        .update({ role: 'admin' })
        .eq('user_id', studentAId)
        .select('role');
      expect(promo.error !== null || (promo.data ?? []).length === 0).toBe(true);

      const verifyRole = await serviceClient
        .from('user_roles')
        .select('role')
        .eq('user_id', studentAId)
        .single();
      expect(verifyRole.error).toBeNull();
      expect(verifyRole.data?.role).toBe('student');

      // Cannot directly UPDATE academic_year_id on profiles (revoked at column level!)
      const directYear = await studentAClient
        .from('profiles')
        .update({ academic_year_id: 4 })
        .eq('user_id', studentAId);
      expect(directYear.error).not.toBeNull();

      // Cannot read Student B's profile
      const crossProfile = await studentAClient
        .from('profiles')
        .select('user_id')
        .eq('user_id', studentBId);
      expect(crossProfile.data ?? []).toHaveLength(0);

      // Cannot read question_keys
      const keysRes = await studentAClient.from('question_keys').select('*').limit(5);
      expect(keysRes.data ?? []).toHaveLength(0);

      // Refused from admin RPCs
      const admList = await studentAClient.rpc('admin_list_users');
      expect(admList.error).not.toBeNull();

      const admPatch = await studentAClient.rpc('admin_update_user_profile', {
        p_target_user_id: studentBId,
        p_academic_year_id: 3,
      });
      expect(admPatch.error).not.toBeNull();
    });

    it('enforces initial year pick + 1-time student year correction via change_my_academic_year RPC', async () => {
      const initial = await studentAClient.rpc('change_my_academic_year', { p_year: 2 });
      expect(initial.error).toBeNull();
      expect((initial.data as { ok?: boolean; initial?: boolean })?.ok).toBe(true);

      const oneTimeFix = await studentAClient.rpc('change_my_academic_year', { p_year: 1 });
      expect(oneTimeFix.error).toBeNull();
      expect((oneTimeFix.data as { ok?: boolean; initial?: boolean })?.ok).toBe(true);

      const secondAttempt = await studentAClient.rpc('change_my_academic_year', { p_year: 3 });
      expect(secondAttempt.error).toBeNull();
      expect((secondAttempt.data as { ok?: boolean; reason?: string })?.ok).toBe(false);
      expect((secondAttempt.data as { reason?: string })?.reason).toBe('already_used');
    });

    it('refuses an admin WITHOUT verified MFA (aal1) from admin RPCs', async () => {
      const admList = await adminAal1Client.rpc('admin_list_users');
      expect(admList.error).not.toBeNull();

      const admPatch = await adminAal1Client.rpc('admin_update_user_profile', {
        p_target_user_id: studentAId,
        p_academic_year_id: 4,
      });
      expect(admPatch.error).not.toBeNull();
    });

    it('enforces service_role-only atomic hashed rate limits in Postgres', async () => {
      const keyHash = await hashRateLimitKey('staging_test', `${runTag}@example.test`, 'pepper');
      createdRateLimitHashes.push(keyHash);

      // Authenticated student MUST be refused from calling consume_rate_limit
      const stuRl = await studentAClient.rpc('consume_rate_limit', {
        p_key_hash: keyHash,
        p_max_requests: 2,
        p_window_seconds: 60,
      });
      expect(stuRl.error).not.toBeNull();

      // service_role succeeds atomically: 1st & 2nd allowed, 3rd blocked
      const c1 = await serviceClient.rpc('consume_rate_limit', {
        p_key_hash: keyHash,
        p_max_requests: 2,
        p_window_seconds: 60,
      });
      expect(c1.error).toBeNull();
      expect((c1.data as { allowed?: boolean })?.allowed).toBe(true);

      const c2 = await serviceClient.rpc('consume_rate_limit', {
        p_key_hash: keyHash,
        p_max_requests: 2,
        p_window_seconds: 60,
      });
      expect(c2.error).toBeNull();
      expect((c2.data as { allowed?: boolean })?.allowed).toBe(true);

      const c3 = await serviceClient.rpc('consume_rate_limit', {
        p_key_hash: keyHash,
        p_max_requests: 2,
        p_window_seconds: 60,
      });
      expect(c3.error).toBeNull();
      expect((c3.data as { allowed?: boolean })?.allowed).toBe(false);
    });

    it('rejects forgot-password with a fake captcha token and sends NO email (Worker + direct anon Supabase call)', async () => {
      // 1. Real Worker handler wired to real Staging Postgres rate limiter + real Cloudflare Turnstile siteverify
      let recoverCalledCount = 0;
      const liveSpyFetch: typeof fetch = async (input, init) => {
        if (String(input).includes('/auth/v1/recover')) {
          recoverCalledCount += 1;
        }
        return fetch(input, init);
      };

      const testIp = `198.51.100.${Math.floor(Math.random() * 200) + 10}`;
      const ipHash = await hashRateLimitKey('forgot:ip', testIp, '');
      createdRateLimitHashes.push(ipHash);

      const workerEnv: WorkerEnv = {
        ENVIRONMENT: 'staging',
        APP_ORIGIN: stagingWorkerOrigin || 'http://localhost:5173',
        SUPABASE_URL: normalizedStagingUrl,
        SUPABASE_ANON_KEY: stagingAnonKey,
        SUPABASE_SERVICE_ROLE_KEY: stagingServiceKey,
        TURNSTILE_SECRET_KEY: stagingTurnstileSecret,
        TURNSTILE_REQUIRED: 'true',
        ALLOW_LOCALHOST: 'true',
      };

      const handler = createWorkerHandler({ fetchFn: liveSpyFetch });
      const workerRes = await handler.fetch(
        new Request(`${workerEnv.APP_ORIGIN}/api/auth/forgot-password`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'CF-Connecting-IP': testIp,
          },
          body: JSON.stringify({
            email: studentAEmail,
            turnstileToken: 'fake-captcha-token-must-fail',
          }),
        }),
        workerEnv
      );

      expect(workerRes.status).toBe(400);
      const workerBody = (await workerRes.json()) as { ok?: boolean; code?: string };
      expect(workerBody.ok).toBe(false);
      expect(workerBody.code).toBe('CAPTCHA_FAILED');
      // Proves /auth/v1/recover was NEVER called -> zero email sent!
      expect(recoverCalledCount).toBe(0);

      // 2. If a live deployed Staging Worker origin is configured, verify it rejects the fake token too
      if (stagingWorkerOrigin) {
        const deployedRes = await fetch(`${stagingWorkerOrigin.replace(/\/+$/, '')}/api/auth/forgot-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: studentAEmail,
            turnstileToken: 'fake-captcha-token-must-fail',
          }),
        });
        // On repeated runs within the same hour from the same IP, persistent Postgres rate limit (429)
        // may trigger before Turnstile (400); both strictly reject without sending any email.
        expect([400, 429]).toContain(deployedRes.status);
        const deployedBody = (await deployedRes.json()) as { code?: string };
        expect(deployedRes.status === 400 ? 'CAPTCHA_FAILED' : 'RATE_LIMITED').toBe(
          deployedBody.code
        );
      }

      // 3. Direct browser call with the anon key MUST still be rejected by Supabase Auth CAPTCHA
      if (expectSupabaseCaptcha) {
        const directRes = await anonClient.auth.resetPasswordForEmail(studentAEmail, {
          redirectTo: `${workerEnv.APP_ORIGIN}/reset-password`,
          captchaToken: 'fake-captcha-token-must-fail',
        });
        expect(directRes.error).not.toBeNull();
      }
    });

    it('Step 2 SQL/RLS: isolates academic years, isolates guests from private exams & question_keys, locks answers first on instant check, and protects cross-student attempts', async () => {
      // Student A is currently Year 1 (from the previous year-change test); set Student B to Year 1 too
      await studentBClient.rpc('change_my_academic_year', { p_year: 1 });

      // 1. Cross-year refusal: Year 1 student CANNOT read Year 2 folder/exam or start Year 2 exam
      const y2FolderRead = await studentAClient
        .from('folders')
        .select('id')
        .eq('id', year2PrivateFolderId);
      expect(y2FolderRead.data ?? []).toHaveLength(0);

      const y2Start = await studentAClient.rpc('start_attempt', { p_exam_id: year2PrivateExamId });
      expect(y2Start.error).not.toBeNull();

      // 2. Guest isolation: anon sees allow_guest=true exam, gets 0 rows for private exam & 0 rows for question_keys
      const anonPub = await anonClient.from('exams').select('id').eq('id', year1GuestExamId);
      expect(anonPub.data ?? []).toHaveLength(1);

      const anonPriv = await anonClient.from('exams').select('id').eq('id', year2PrivateExamId);
      expect(anonPriv.data ?? []).toHaveLength(0);

      const anonKeys = await anonClient.from('question_keys').select('*').limit(5);
      expect(anonKeys.data ?? []).toHaveLength(0);

      // 3. Student A starts Year 1 exam -> review keys MUST be refused while in_progress
      const startA = await studentAClient.rpc('start_attempt', { p_exam_id: year1GuestExamId });
      expect(startA.error).toBeNull();
      const attemptAId = String((startA.data as { attempt_id?: string })?.attempt_id ?? '');
      expect(attemptAId).toBeTruthy();

      const earlyKeys = await studentAClient.rpc('get_attempt_review_keys', {
        p_attempt_id: attemptAId,
      });
      expect(earlyKeys.error).not.toBeNull();

      // 4. Instant correction LOCKS answer FIRST: Student A picks wrong answer 'a', then cannot overwrite with 'b'!
      const lock1 = await studentAClient.rpc('lock_and_check_answer', {
        p_attempt_id: attemptAId,
        p_question_id: year1McqQuestionId,
        p_payload: { type: 'single_choice', optionId: 'a' },
        p_client_seq: 1,
      });
      expect(lock1.error).toBeNull();
      const lock1Data = lock1.data as { locked?: boolean; feedback?: { isCorrect?: boolean } };
      expect(lock1Data.locked).toBe(true);
      expect(lock1Data.feedback?.isCorrect).toBe(false);

      // Attempt to overwrite locked answer via save_attempt_answers AND lock_and_check_answer -> stays locked as 'a'!
      await studentAClient.rpc('save_attempt_answers', {
        p_attempt_id: attemptAId,
        p_answers: { [year1McqQuestionId]: { type: 'single_choice', optionId: 'b' } },
        p_client_seq: 2,
      });
      const lock2 = await studentAClient.rpc('lock_and_check_answer', {
        p_attempt_id: attemptAId,
        p_question_id: year1McqQuestionId,
        p_payload: { type: 'single_choice', optionId: 'b' },
        p_client_seq: 3,
      });
      const lock2Data = lock2.data as { already_locked?: boolean; feedback?: { isCorrect?: boolean } };
      expect(lock2Data.already_locked).toBe(true);
      expect(lock2Data.feedback?.isCorrect).toBe(false);

      // 5. Cross-student refusal: Student B CANNOT save, lock, submit, or read Student A's attempt
      const bSaveA = await studentBClient.rpc('save_attempt_answers', {
        p_attempt_id: attemptAId,
        p_answers: { [year1McqQuestionId]: { type: 'single_choice', optionId: 'b' } },
        p_client_seq: 10,
      });
      expect(bSaveA.error).not.toBeNull();

      const bSubmitA = await studentBClient.rpc('submit_attempt', {
        p_attempt_id: attemptAId,
        p_final_answers: {},
        p_client_seq: 10,
      });
      expect(bSubmitA.error).not.toBeNull();

      // 6. Idempotent double-submit + equal weight (5/10 for MCQ + pending essay) + post-submit review keys
      const startB = await studentBClient.rpc('start_attempt', { p_exam_id: year1GuestExamId });
      const attemptBId = String((startB.data as { attempt_id?: string })?.attempt_id ?? '');

      const sub1 = await studentBClient.rpc('submit_attempt', {
        p_attempt_id: attemptBId,
        p_final_answers: {
          [year1McqQuestionId]: { type: 'single_choice', optionId: 'b' },
          [year1EssayQuestionId]: { type: 'essay', text: 'My essay answer' },
        },
        p_client_seq: 1,
      });
      expect(sub1.error).toBeNull();
      const sub1Data = sub1.data as { score?: number; needs_manual_grading?: boolean; status?: string };
      expect(sub1Data.score).toBe(5);
      expect(sub1Data.needs_manual_grading).toBe(true);
      expect(sub1Data.status).toBe('submitted');

      // Double submit with conflicting answers returns already_submitted=true & NEVER overwrites score or answers (L7)
      const sub2 = await studentBClient.rpc('submit_attempt', {
        p_attempt_id: attemptBId,
        p_final_answers: {
          [year1McqQuestionId]: { type: 'single_choice', optionId: 'a' },
          [year1EssayQuestionId]: { type: 'essay', text: 'TAMPERED' },
        },
        p_client_seq: 99,
      });
      expect(sub2.error).toBeNull();
      expect((sub2.data as { score?: number; already_submitted?: boolean })?.score).toBe(5);
      expect((sub2.data as { already_submitted?: boolean })?.already_submitted).toBe(true);

      // I4: Mismatched answer type & non-existent optionId rejected with SQLSTATE 22023 on real Staging Postgres
      const badTypeSave = await studentAClient.rpc('save_attempt_answers', {
        p_attempt_id: attemptAId,
        p_answers: { [year1McqQuestionId]: { type: 'essay', text: 'wrong type' } },
        p_client_seq: 5,
      });
      expect(badTypeSave.error).not.toBeNull();
      expect(badTypeSave.error?.code).toBe('22023');

      const badOptionSave = await studentAClient.rpc('save_attempt_answers', {
        p_attempt_id: attemptAId,
        p_answers: { [year1McqQuestionId]: { type: 'single_choice', optionId: 'nonexistent-opt' } },
        p_client_seq: 6,
      });
      expect(badOptionSave.error).not.toBeNull();
      expect(badOptionSave.error?.code).toBe('22023');

      // L7: Parallel concurrent submit_attempt calls serialize atomically via FOR UPDATE
      const [par1, par2] = await Promise.all([
        studentAClient.rpc('submit_attempt', {
          p_attempt_id: attemptAId,
          p_final_answers: { [year1EssayQuestionId]: { type: 'essay', text: 'PARALLEL A' } },
          p_client_seq: 10,
        }),
        studentAClient.rpc('submit_attempt', {
          p_attempt_id: attemptAId,
          p_final_answers: { [year1EssayQuestionId]: { type: 'essay', text: 'PARALLEL B' } },
          p_client_seq: 10,
        }),
      ]);
      expect(par1.error).toBeNull();
      expect(par2.error).toBeNull();
      const p1 = par1.data as { score?: number; submitted_at?: string; already_submitted?: boolean };
      const p2 = par2.data as { score?: number; submitted_at?: string; already_submitted?: boolean };
      expect(p1.score).toBe(p2.score);
      expect(p1.submitted_at).toBe(p2.submitted_at);
      expect([p1.already_submitted, p2.already_submitted].sort()).toEqual([false, true]);

      // Post-submit review keys work for own finished attempt (and never leak grading_instructions)
      const reviewKeys = await studentBClient.rpc('get_attempt_review_keys', {
        p_attempt_id: attemptBId,
      });
      expect(reviewKeys.error).toBeNull();
      expect(JSON.stringify(reviewKeys.data)).not.toContain('SECRET_RUBRIC_DO_NOT_LEAK');

      // 7. Admin without MFA (aal1) is refused from grade_essay_answer
      const aal1Grade = await adminAal1Client.rpc('grade_essay_answer', {
        p_attempt_id: attemptBId,
        p_question_id: year1EssayQuestionId,
        p_manual_score: 4,
        p_feedback: 'Half credit',
        p_reason: 'Test',
      });
      expect(aal1Grade.error).not.toBeNull();
    }, 20_000);

    it('Step 3 SQL/RLS: blocks direct file_assets writes, blocks SVG mime at DB level, and isolates private student files', async () => {
      // 1. Student CANNOT directly INSERT into public.file_assets (revoked at table level)
      const directInsert = await studentAClient.from('file_assets').insert({
        r2_key: `essay_attachment/${studentAId}/${crypto.randomUUID()}.png`,
        owner_id: studentAId,
        purpose: 'essay_attachment',
        mime_type: 'image/png',
        size_bytes: 512,
        original_filename: 'forged.png',
      });
      expect(directInsert.error).not.toBeNull();

      // 2. Database CHECK constraint rejects image/svg+xml even via service_role
      const svgRow = await serviceClient.from('file_assets').insert({
        r2_key: `essay_attachment/${studentAId}/${crypto.randomUUID()}.svg`,
        owner_id: studentAId,
        purpose: 'essay_attachment',
        mime_type: 'image/svg+xml',
        size_bytes: 256,
        original_filename: 'xss.svg',
      });
      expect(svgRow.error).not.toBeNull();

      // 3. Register a real private essay_attachment owned by Student A + a public guest folder_cover
      const privateAssetId = crypto.randomUUID();
      const guestCoverId = crypto.randomUUID();

      const insPriv = await serviceClient.from('file_assets').insert({
        id: privateAssetId,
        r2_key: `essay_attachment/${studentAId}/${privateAssetId}.png`,
        owner_id: studentAId,
        purpose: 'essay_attachment',
        mime_type: 'image/png',
        size_bytes: 1024,
        original_filename: 'student-a-solution.png',
        allow_guest: false,
      });
      expect(insPriv.error).toBeNull();

      const insGuest = await serviceClient.from('file_assets').insert({
        id: guestCoverId,
        r2_key: `folder_cover/${adminAal1Id}/${guestCoverId}.png`,
        owner_id: adminAal1Id,
        purpose: 'folder_cover',
        mime_type: 'image/png',
        size_bytes: 2048,
        original_filename: 'course-cover.png',
        allow_guest: true,
      });
      expect(insGuest.error).toBeNull();

      try {
        // Student A CAN read their own private file metadata
        const aOwn = await studentAClient
          .from('file_assets')
          .select('id')
          .eq('id', privateAssetId);
        expect(aOwn.error).toBeNull();
        expect(aOwn.data ?? []).toHaveLength(1);

        // Student B CANNOT read Student A's private file metadata (0 rows!)
        const bCross = await studentBClient
          .from('file_assets')
          .select('id')
          .eq('id', privateAssetId);
        expect(bCross.data ?? []).toHaveLength(0);

        // Unauthenticated Guest CANNOT read Student A's private file, but CAN read allow_guest=true cover
        const guestPriv = await anonClient
          .from('file_assets')
          .select('id')
          .eq('id', privateAssetId);
        expect(guestPriv.data ?? []).toHaveLength(0);

        const guestPub = await anonClient
          .from('file_assets')
          .select('id')
          .eq('id', guestCoverId);
        expect(guestPub.error).toBeNull();
        expect(guestPub.data ?? []).toHaveLength(1);
      } finally {
        await serviceClient
          .from('file_assets')
          .delete()
          .in('id', [privateAssetId, guestCoverId]);
      }
    }, 20_000);

    it('Step 4 SQL/RLS: isolates tickets, enforces closed-ticket lock, blocks direct writes & notification spoofing, and requires aal2 MFA for admin status changes', async () => {
      let createdTicketId: string | null = null;
      let createdNotifId: string | null = null;

      try {
        // 1. Anon is refused from ticket RPCs
        const anonCreate = await anonClient.rpc('create_ticket', {
          p_subject: 'Anon attempt',
          p_category: 'general',
          p_body: 'Should fail',
        });
        expect(anonCreate.error).not.toBeNull();

        // 2. Direct table INSERTs on tickets, ticket_messages, and notifications are REVOKED
        const directTicket = await studentAClient.from('tickets').insert({
          user_id: studentAId,
          subject: 'Bypassed RPC',
          category: 'general',
          status: 'open',
        });
        expect(directTicket.error).not.toBeNull();

        const directNotif = await studentAClient.from('notifications').insert({
          user_id: studentBId,
          title: 'Spoofed notification',
          body: 'Should be blocked',
        });
        expect(directNotif.error).not.toBeNull();

        // 3. Student A creates a ticket via hardened RPC
        const createRes = await studentAClient.rpc('create_ticket', {
          p_subject: 'مشكلة في سؤال الاختبار',
          p_category: 'exam_issue',
          p_body: 'السؤال رقم 1 يحتاج مراجعة',
          p_related_exam_id: year1GuestExamId,
        });
        expect(createRes.error).toBeNull();
        const createdPayload = createRes.data as {
          ok?: boolean;
          ticket?: { id?: string; ticket_number?: string; status?: string };
        };
        expect(createdPayload.ok).toBe(true);
        expect(createdPayload.ticket?.ticket_number).toMatch(/^TKT-\d+$/);
        expect(createdPayload.ticket?.status).toBe('open');
        createdTicketId = createdPayload.ticket?.id ?? null;
        expect(createdTicketId).toBeTruthy();

        // 4. Student B CANNOT read Student A's ticket or messages, and CANNOT reply to it
        const bReadTicket = await studentBClient
          .from('tickets')
          .select('id')
          .eq('id', createdTicketId!);
        expect(bReadTicket.data ?? []).toHaveLength(0);

        const bReadMsgs = await studentBClient
          .from('ticket_messages')
          .select('id')
          .eq('ticket_id', createdTicketId!);
        expect(bReadMsgs.data ?? []).toHaveLength(0);

        const bReplyA = await studentBClient.rpc('reply_to_ticket', {
          p_ticket_id: createdTicketId!,
          p_body: 'Cross-student reply attempt',
        });
        expect(bReplyA.error).not.toBeNull();

        // 5. Student A CANNOT close their own ticket (admin aal2 only)
        const stuClose = await studentAClient.rpc('set_ticket_status', {
          p_ticket_id: createdTicketId!,
          p_status: 'closed',
        });
        expect(stuClose.error).not.toBeNull();

        // 6. Admin WITHOUT verified MFA (aal1) CANNOT close or reply to Student A's ticket
        const aal1Close = await adminAal1Client.rpc('set_ticket_status', {
          p_ticket_id: createdTicketId!,
          p_status: 'closed',
        });
        expect(aal1Close.error).not.toBeNull();

        const aal1Reply = await adminAal1Client.rpc('reply_to_ticket', {
          p_ticket_id: createdTicketId!,
          p_body: 'Unverified aal1 admin reply',
        });
        expect(aal1Reply.error).not.toBeNull();

        // 7. Student A CAN reply to their own open ticket
        const stuReply = await studentAClient.rpc('reply_to_ticket', {
          p_ticket_id: createdTicketId!,
          p_body: 'توضيح إضافي من الطالب',
        });
        expect(stuReply.error).toBeNull();
        expect((stuReply.data as { status?: string; notify_student?: boolean })?.status).toBe('open');
        expect((stuReply.data as { notify_student?: boolean })?.notify_student).toBe(false);

        // 8. Close the ticket on the server -> Student A attempting to reply MUST be refused
        const closeSrv = await serviceClient
          .from('tickets')
          .update({ status: 'closed' })
          .eq('id', createdTicketId!);
        expect(closeSrv.error).toBeNull();

        const replyAfterClose = await studentAClient.rpc('reply_to_ticket', {
          p_ticket_id: createdTicketId!,
          p_body: 'Reply after closed',
        });
        expect(replyAfterClose.error).not.toBeNull();
        expect(replyAfterClose.error?.message.toLowerCase()).toContain('closed');

        // 9. Notifications: Student A can mark own notification is_read=true, but CANNOT edit title
        const insNotif = await serviceClient
          .from('notifications')
          .insert({
            user_id: studentAId,
            title: 'إشعار اختبار',
            body: 'تفاصيل',
            link: '/tickets',
            is_read: false,
          })
          .select('id')
          .single();
        expect(insNotif.error).toBeNull();
        createdNotifId = insNotif.data?.id ?? null;

        const markRead = await studentAClient
          .from('notifications')
          .update({ is_read: true })
          .eq('id', createdNotifId!)
          .select('is_read');
        expect(markRead.error).toBeNull();
        expect(markRead.data?.[0]?.is_read).toBe(true);

        const tamperTitle = await studentAClient
          .from('notifications')
          .update({ title: 'Tampered' })
          .eq('id', createdNotifId!);
        expect(tamperTitle.error).not.toBeNull();
      } finally {
        if (createdTicketId) {
          await serviceClient.from('tickets').delete().eq('id', createdTicketId);
        }
        if (createdNotifId) {
          await serviceClient.from('notifications').delete().eq('id', createdNotifId);
        }
      }
    }, 20_000);

    it('Step 5 SQL/RLS: protects platform_announcements, enforces append-only aal2-only audit_logs, and restricts terminate_attempt to aal2 admins', async () => {
      const activeAnnId = crypto.randomUUID();
      const inactiveAnnId = crypto.randomUUID();

      try {
        // 1. Anon, Student A, and aal1 Admin are ALL refused from set_platform_announcement
        const anonAnn = await anonClient.rpc('set_platform_announcement', {
          p_title: 'Anon spoof',
          p_message: '',
          p_type: 'critical',
          p_clear: false,
        });
        expect(anonAnn.error).not.toBeNull();

        const stuAnn = await studentAClient.rpc('set_platform_announcement', {
          p_title: 'Student spoof',
          p_message: '',
          p_type: 'critical',
          p_clear: false,
        });
        expect(stuAnn.error).not.toBeNull();

        const aal1Ann = await adminAal1Client.rpc('set_platform_announcement', {
          p_title: 'Unverified admin spoof',
          p_message: '',
          p_type: 'warning',
          p_clear: false,
        });
        expect(aal1Ann.error).not.toBeNull();

        // Direct INSERT into platform_announcements is REVOKED
        const directAnn = await studentAClient.from('platform_announcements').insert({
          title: 'Direct insert attempt',
          message: '',
          type: 'info',
          is_active: true,
        });
        expect(directAnn.error).not.toBeNull();

        // 2. Active announcement is readable by BOTH Guests (anon) and Students, while inactive is hidden
        const insAnns = await serviceClient.from('platform_announcements').insert([
          {
            id: activeAnnId,
            title: 'إعلان تجريبي نشط',
            message: 'تفاصيل الإعلان',
            type: 'info',
            is_active: true,
          },
          {
            id: inactiveAnnId,
            title: 'إعلان مخفي',
            message: '',
            type: 'warning',
            is_active: false,
          },
        ]);
        expect(insAnns.error).toBeNull();

        const anonActive = await anonClient
          .from('platform_announcements')
          .select('id, title')
          .eq('id', activeAnnId);
        expect(anonActive.error).toBeNull();
        expect(anonActive.data ?? []).toHaveLength(1);

        const anonHidden = await anonClient
          .from('platform_announcements')
          .select('id')
          .eq('id', inactiveAnnId);
        expect(anonHidden.data ?? []).toHaveLength(0);

        const stuActive = await studentAClient
          .from('platform_announcements')
          .select('id, title')
          .eq('id', activeAnnId);
        expect(stuActive.error).toBeNull();
        expect(stuActive.data ?? []).toHaveLength(1);

        const stuHidden = await studentAClient
          .from('platform_announcements')
          .select('id')
          .eq('id', inactiveAnnId);
        expect(stuHidden.data ?? []).toHaveLength(0);

        // 3. audit_logs: Student & aal1 Admin get 0 rows on SELECT, refused on RPC, refused on direct INSERT
        const stuAuditSelect = await studentAClient.from('audit_logs').select('id').limit(5);
        expect(stuAuditSelect.data ?? []).toHaveLength(0);

        const stuAuditRpc = await studentAClient.rpc('admin_list_audit_logs', { p_limit: 10 });
        expect(stuAuditRpc.error).not.toBeNull();

        const stuAuditInsert = await studentAClient.from('audit_logs').insert({
          actor_id: studentAId,
          action: 'SPOOFED_LOG',
          target_type: 'platform',
          target_id: 'fake',
        });
        expect(stuAuditInsert.error).not.toBeNull();

        const aal1AuditSelect = await adminAal1Client.from('audit_logs').select('id').limit(5);
        expect(aal1AuditSelect.data ?? []).toHaveLength(0);

        const aal1AuditRpc = await adminAal1Client.rpc('admin_list_audit_logs', { p_limit: 10 });
        expect(aal1AuditRpc.error).not.toBeNull();

        // 4. terminate_attempt: Student & aal1 Admin are strictly refused
        const fakeAttemptId = crypto.randomUUID();
        const stuTerm = await studentAClient.rpc('terminate_attempt', {
          p_attempt_id: fakeAttemptId,
        });
        expect(stuTerm.error).not.toBeNull();

        const aal1Term = await adminAal1Client.rpc('terminate_attempt', {
          p_attempt_id: fakeAttemptId,
        });
        expect(aal1Term.error).not.toBeNull();
      } finally {
        await serviceClient
          .from('platform_announcements')
          .delete()
          .in('id', [activeAnnId, inactiveAnnId]);
      }
    }, 20_000);

    it('Step 6 SQL/RLS: isolates SOC tables, simulates all 5 detection rules, enforces user/IP bans, and verifies 30d/180d retention cleanup', async () => {
      const testIpManyAccounts = `198.51.100.${(Math.floor(Math.random() * 50) + 120)}`;
      const testIpFlood = `198.51.100.${(Math.floor(Math.random() * 50) + 180)}`;
      const testIpBanned = `198.51.100.${(Math.floor(Math.random() * 20) + 230)}`;
      const createdEventIds: string[] = [];
      const createdBanIds: string[] = [];
      const createdAlertIds: string[] = [];
      let cleanupLogId: string | null = null;

      try {
        // 1. Students & aal1 admins CANNOT read ANY SOC table or invoke SOC RPCs
        for (const table of ['soc_events', 'soc_alerts', 'soc_bans', 'soc_rules', 'soc_cleanup_logs']) {
          const stuRead = await studentAClient.from(table).select('id').limit(5);
          expect(stuRead.data ?? []).toHaveLength(0);

          const aal1Read = await adminAal1Client.from(table).select('id').limit(5);
          expect(aal1Read.data ?? []).toHaveLength(0);
        }

        const stuIngest = await studentAClient.rpc('soc_ingest_event', {
          p_action: 'login_failure',
          p_result: 'failure',
          p_summary: 'Unauthorized direct ingest',
        });
        expect(stuIngest.error).not.toBeNull();

        const stuCleanup = await studentAClient.rpc('soc_cleanup_old_records');
        expect(stuCleanup.error).not.toBeNull();

        const stuBanRpc = await studentAClient.rpc('soc_create_ban', {
          p_target_type: 'user',
          p_target_user_id: studentBId,
          p_reason: 'Unauthorized',
          p_is_permanent: false,
          p_duration_hours: 1,
        });
        expect(stuBanRpc.error).not.toBeNull();

        const aal1BanRpc = await adminAal1Client.rpc('soc_create_ban', {
          p_target_type: 'user',
          p_target_user_id: studentBId,
          p_reason: 'Missing MFA',
          p_is_permanent: false,
          p_duration_hours: 1,
        });
        expect(aal1BanRpc.error).not.toBeNull();

        // 2. Metadata sanitizer strips passwords/tokens at Postgres level
        const metaEv = await serviceClient.rpc('soc_ingest_event', {
          p_action: 'login_success',
          p_result: 'success',
          p_summary: 'Sanitizer test',
          p_user_id: studentAId,
          p_ip_address: '198.51.100.11',
          p_metadata: { password: 'TOP_SECRET_PASSWORD', token: 'JWT_SECRET', safe: 'yes' },
        });
        expect(metaEv.error).toBeNull();
        const metaEvId = String((metaEv.data as { event_id?: string })?.event_id ?? '');
        createdEventIds.push(metaEvId);

        const storedMeta = await serviceClient
          .from('soc_events')
          .select('metadata')
          .eq('id', metaEvId)
          .single();
        expect(storedMeta.data?.metadata).toEqual({ safe: 'yes' });

        // 3. Simulate ALL 5 Detection Rules on real Staging Postgres
        // Rule 1: repeated_failed_logins (threshold = 5)
        let rule1Triggered = false;
        for (let i = 0; i < 5; i += 1) {
          const r = await serviceClient.rpc('soc_ingest_event', {
            p_action: 'login_failure',
            p_result: 'failure',
            p_summary: `Failed login #${i + 1}`,
            p_user_id: studentAId,
            p_ip_address: '198.51.100.21',
          });
          const d = r.data as { event_id?: string; triggered_rules?: string[] };
          if (d?.event_id) createdEventIds.push(d.event_id);
          if (d?.triggered_rules?.includes('repeated_failed_logins')) rule1Triggered = true;
        }
        expect(rule1Triggered).toBe(true);

        // Rule 2: many_accounts_one_ip (temporarily lower threshold 4 -> 2 for our 2 test students, restore in finally)
        await serviceClient
          .from('soc_rules')
          .update({ threshold: 2 })
          .eq('rule_key', 'many_accounts_one_ip');

        let rule2Triggered = false;
        for (const uid of [studentAId, studentBId]) {
          const r = await serviceClient.rpc('soc_ingest_event', {
            p_action: 'login_success',
            p_result: 'success',
            p_summary: 'Multi-account IP login',
            p_user_id: uid,
            p_ip_address: testIpManyAccounts,
          });
          const d = r.data as { event_id?: string; triggered_rules?: string[] };
          if (d?.event_id) createdEventIds.push(d.event_id);
          if (d?.triggered_rules?.includes('many_accounts_one_ip')) rule2Triggered = true;
        }
        expect(rule2Triggered).toBe(true);

        // Rule 3: dual_device_exam (threshold = 2 distinct devices on exam_start)
        let rule3Triggered = false;
        for (const dev of ['Chrome · Windows', 'Safari · iOS']) {
          const r = await serviceClient.rpc('soc_ingest_event', {
            p_action: 'exam_start',
            p_result: 'success',
            p_summary: 'Exam start from device',
            p_user_id: studentAId,
            p_ip_address: '198.51.100.31',
            p_device_info: dev,
          });
          const d = r.data as { event_id?: string; triggered_rules?: string[] };
          if (d?.event_id) createdEventIds.push(d.event_id);
          if (d?.triggered_rules?.includes('dual_device_exam')) rule3Triggered = true;
        }
        expect(rule3Triggered).toBe(true);

        // Rule 4: repeated_unauthorized (threshold = 3)
        let rule4Triggered = false;
        for (let i = 0; i < 3; i += 1) {
          const r = await serviceClient.rpc('soc_ingest_event', {
            p_action: 'permission_denied',
            p_result: 'blocked',
            p_summary: `Unauthorized access #${i + 1}`,
            p_user_id: studentBId,
            p_ip_address: '198.51.100.41',
          });
          const d = r.data as { event_id?: string; triggered_rules?: string[] };
          if (d?.event_id) createdEventIds.push(d.event_id);
          if (d?.triggered_rules?.includes('repeated_unauthorized')) rule4Triggered = true;
        }
        expect(rule4Triggered).toBe(true);

        // Rule 5: request_flooding (temporarily lower threshold 60 -> 3 for fast staging test, restore in finally)
        await serviceClient
          .from('soc_rules')
          .update({ threshold: 3 })
          .eq('rule_key', 'request_flooding');

        let rule5Triggered = false;
        for (let i = 0; i < 3; i += 1) {
          const r = await serviceClient.rpc('soc_ingest_event', {
            p_action: 'exam_submit',
            p_result: 'success',
            p_summary: `Rapid event #${i + 1}`,
            p_user_id: studentBId,
            p_ip_address: testIpFlood,
          });
          const d = r.data as { event_id?: string; triggered_rules?: string[] };
          if (d?.event_id) createdEventIds.push(d.event_id);
          if (d?.triggered_rules?.includes('request_flooding')) rule5Triggered = true;
        }
        expect(rule5Triggered).toBe(true);

        // 4. Verify Server-Side Ban Enforcement (User ban blocks DB writes via trigger + soc_check_ban matches User & IP)
        const activeUserBanId = crypto.randomUUID();
        const activeIpBanId = crypto.randomUUID();
        createdBanIds.push(activeUserBanId, activeIpBanId);

        const insBans = await serviceClient.from('soc_bans').insert([
          {
            id: activeUserBanId,
            target_type: 'user',
            target_user_id: studentAId,
            target_user_name: 'Student A',
            reason: 'Staging ban enforcement test',
            is_permanent: false,
            expires_at: new Date(Date.now() + 3600_000).toISOString(),
            status: 'active',
            created_by: adminAal1Id,
            created_by_name: 'Admin',
          },
          {
            id: activeIpBanId,
            target_type: 'ip',
            target_ip: testIpBanned,
            reason: 'Staging IP ban test',
            is_permanent: true,
            status: 'active',
            created_by: adminAal1Id,
            created_by_name: 'Admin',
          },
        ]);
        expect(insBans.error).toBeNull();

        const checkUserBan = await serviceClient.rpc('soc_check_ban', {
          p_user_id: studentAId,
          p_ip: null,
        });
        expect((checkUserBan.data as { banned?: boolean })?.banned).toBe(true);

        const checkIpBan = await serviceClient.rpc('soc_check_ban', {
          p_user_id: null,
          p_ip: testIpBanned,
        });
        expect((checkIpBan.data as { banned?: boolean })?.banned).toBe(true);

        // Banned Student A MUST be blocked from creating a ticket AND starting an attempt in Postgres!
        const bannedTicketAttempt = await studentAClient.rpc('create_ticket', {
          p_subject: 'Banned user ticket',
          p_category: 'general',
          p_body: 'Must be blocked by enforce_soc_user_ban trigger',
        });
        expect(bannedTicketAttempt.error).not.toBeNull();
        expect(bannedTicketAttempt.error?.message.toLowerCase()).toContain('banned');

        // 5. Verify Scheduled 3-Day Cleanup Deletes ONLY What It Should (30d normal, 180d critical/alerts/old bans)
        const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
        const evOldNormalId = crypto.randomUUID();
        const evFreshNormalId = crypto.randomUUID();
        const evMidCriticalId = crypto.randomUUID();
        const evOldCriticalId = crypto.randomUUID();
        createdEventIds.push(evOldNormalId, evFreshNormalId, evMidCriticalId, evOldCriticalId);

        const insCleanupEvs = await serviceClient.from('soc_events').insert([
          {
            id: evOldNormalId,
            created_at: daysAgo(35),
            action: 'login_success',
            result: 'success',
            severity: 'low',
            summary: 'Old normal log (>30d -> delete)',
          },
          {
            id: evFreshNormalId,
            created_at: daysAgo(5),
            action: 'login_success',
            result: 'success',
            severity: 'low',
            summary: 'Fresh normal log (<30d -> keep)',
          },
          {
            id: evMidCriticalId,
            created_at: daysAgo(45),
            action: 'permission_denied',
            result: 'blocked',
            severity: 'critical',
            summary: 'Mid critical log (45d < 180d -> keep)',
          },
          {
            id: evOldCriticalId,
            created_at: daysAgo(190),
            action: 'permission_denied',
            result: 'blocked',
            severity: 'critical',
            summary: 'Old critical log (>180d -> delete)',
          },
        ]);
        expect(insCleanupEvs.error).toBeNull();

        const alertMidId = crypto.randomUUID();
        const alertOldId = crypto.randomUUID();
        createdAlertIds.push(alertMidId, alertOldId);

        const insCleanupAlerts = await serviceClient.from('soc_alerts').insert([
          {
            id: alertMidId,
            rule_key: 'repeated_failed_logins',
            title_ar: 'Mid alert',
            summary_ar: 'Keep for 180d',
            severity: 'high',
            status: 'resolved',
            created_at: daysAgo(45),
            updated_at: daysAgo(45),
          },
          {
            id: alertOldId,
            rule_key: 'repeated_failed_logins',
            title_ar: 'Old alert',
            summary_ar: 'Delete after 180d',
            severity: 'high',
            status: 'resolved',
            created_at: daysAgo(190),
            updated_at: daysAgo(190),
          },
        ]);
        expect(insCleanupAlerts.error).toBeNull();

        const banMidRevokedId = crypto.randomUUID();
        const banOldRevokedId = crypto.randomUUID();
        const banExpiredTempId = crypto.randomUUID();
        createdBanIds.push(banMidRevokedId, banOldRevokedId, banExpiredTempId);

        const insCleanupBans = await serviceClient.from('soc_bans').insert([
          {
            id: banMidRevokedId,
            target_type: 'ip',
            target_ip: '198.51.100.201',
            reason: 'Mid revoked -> keep',
            is_permanent: false,
            status: 'revoked',
            created_at: daysAgo(45),
            revoked_at: daysAgo(45),
          },
          {
            id: banOldRevokedId,
            target_type: 'ip',
            target_ip: '198.51.100.202',
            reason: 'Old revoked >180d -> delete',
            is_permanent: false,
            status: 'revoked',
            created_at: daysAgo(190),
            revoked_at: daysAgo(190),
          },
          {
            id: banExpiredTempId,
            target_type: 'ip',
            target_ip: '198.51.100.203',
            reason: 'Expired temp ban -> mark expired',
            is_permanent: false,
            expires_at: new Date(Date.now() - 3600_000).toISOString(),
            status: 'active',
            created_at: new Date().toISOString(),
            revoked_at: null,
          },
        ]);
        expect(insCleanupBans.error).toBeNull();

        const cleanupRes = await serviceClient.rpc('soc_cleanup_old_records');
        expect(cleanupRes.error).toBeNull();
        const cleanupData = cleanupRes.data as {
          ok?: boolean;
          cleanup_log_id?: string;
          deleted_normal_events?: number;
          deleted_critical_events?: number;
          deleted_alerts?: number;
          expired_bans_marked?: number;
          deleted_old_bans?: number;
        };
        expect(cleanupData.ok).toBe(true);
        expect(cleanupData.cleanup_log_id).toBeTruthy();
        cleanupLogId = cleanupData.cleanup_log_id ?? null;
        expect(cleanupData.deleted_normal_events).toBeGreaterThanOrEqual(1);
        expect(cleanupData.deleted_critical_events).toBeGreaterThanOrEqual(1);
        expect(cleanupData.deleted_alerts).toBeGreaterThanOrEqual(1);
        expect(cleanupData.expired_bans_marked).toBeGreaterThanOrEqual(1);
        expect(cleanupData.deleted_old_bans).toBeGreaterThanOrEqual(1);

        // Verify exact surviving vs deleted records
        const survivingEvs = await serviceClient
          .from('soc_events')
          .select('id')
          .in('id', [evOldNormalId, evFreshNormalId, evMidCriticalId, evOldCriticalId]);
        const evIds = (survivingEvs.data ?? []).map((r: { id: string }) => r.id);
        expect(evIds).not.toContain(evOldNormalId);
        expect(evIds).not.toContain(evOldCriticalId);
        expect(evIds).toContain(evFreshNormalId);
        expect(evIds).toContain(evMidCriticalId);

        const survivingAlerts = await serviceClient
          .from('soc_alerts')
          .select('id')
          .in('id', [alertMidId, alertOldId]);
        const alertIds = (survivingAlerts.data ?? []).map((r: { id: string }) => r.id);
        expect(alertIds).toContain(alertMidId);
        expect(alertIds).not.toContain(alertOldId);

        const survivingBans = await serviceClient
          .from('soc_bans')
          .select('id, status')
          .in('id', [banMidRevokedId, banOldRevokedId, banExpiredTempId]);
        const banMap = new Map(
          (survivingBans.data ?? []).map((r: { id: string; status: string }) => [r.id, r.status])
        );
        expect(banMap.has(banOldRevokedId)).toBe(false);
        expect(banMap.get(banMidRevokedId)).toBe('revoked');
        expect(banMap.get(banExpiredTempId)).toBe('expired');
      } finally {
        // Restore default thresholds and clean up all test SOC records
        await serviceClient
          .from('soc_rules')
          .update({ threshold: 4 })
          .eq('rule_key', 'many_accounts_one_ip');
        await serviceClient
          .from('soc_rules')
          .update({ threshold: 60 })
          .eq('rule_key', 'request_flooding');

        if (createdBanIds.length > 0) {
          await serviceClient.from('soc_bans').delete().in('id', createdBanIds);
        }
        await serviceClient
          .from('soc_alerts')
          .delete()
          .or(
            `target_user_id.in.(${studentAId},${studentBId}),target_ip.in.(${testIpManyAccounts},${testIpFlood})`
          );
        if (createdAlertIds.length > 0) {
          await serviceClient.from('soc_alerts').delete().in('id', createdAlertIds);
        }
        if (createdEventIds.length > 0) {
          await serviceClient.from('soc_events').delete().in('id', createdEventIds);
        }
        if (cleanupLogId) {
          await serviceClient
            .from('soc_events')
            .delete()
            .contains('metadata', { cleanup_log_id: cleanupLogId });
          await serviceClient.from('soc_cleanup_logs').delete().eq('id', cleanupLogId);
        }
      }
    }, 30_000);

    it('Migration 0009 SQL/RLS: refuses anon, student, and aal1 admin from all 6 atomic exam/catalog RPCs', async () => {
      const dummyExamId = crypto.randomUUID();
      const dummyVerId = crypto.randomUUID();
      const dummyQId = crypto.randomUUID();
      const dummyFolderId = crypto.randomUUID();
      const examPayload = {
        folder_id: year2PrivateFolderId,
        title: 'Unauthorized Atomic Exam',
        total_points: 10,
        equal_weight: true,
        max_attempts: 0,
        review_policy: 'after_submit',
        is_published: false,
      };

      for (const [label, client, actorId] of [
        ['anon', anonClient, studentAId],
        ['student', studentAClient, studentAId],
        ['aal1 admin', adminAal1Client, adminAal1Id],
      ] as const) {
        const createRes = await client.rpc('admin_create_exam', {
          p_actor_id: actorId,
          p_exam_id: dummyExamId,
          p_version_id: dummyVerId,
          p_exam: examPayload,
        });
        expect(createRes.error, `${label} admin_create_exam`).not.toBeNull();

        const appendRes = await client.rpc('admin_append_exam_questions', {
          p_actor_id: actorId,
          p_exam_id: year1GuestExamId,
          p_base_version_id: dummyVerId,
          p_version_id: crypto.randomUUID(),
          p_items: [
            {
              id: dummyQId,
              question_type: 'true_false',
              prompt: 'Test?',
              raw_points: 1,
              key: { correct_answer: true },
            },
          ],
        });
        expect(appendRes.error, `${label} admin_append_exam_questions`).not.toBeNull();

        const archiveRes = await client.rpc('admin_archive_question', {
          p_actor_id: actorId,
          p_exam_id: year1GuestExamId,
          p_question_id: dummyQId,
          p_base_version_id: dummyVerId,
          p_version_id: crypto.randomUUID(),
        });
        expect(archiveRes.error, `${label} admin_archive_question`).not.toBeNull();

        const syncRes = await client.rpc('admin_sync_question_order_and_tags', {
          p_actor_id: actorId,
          p_exam_id: year1GuestExamId,
          p_base_version_id: dummyVerId,
          p_updates: [],
          p_ordered_ids: [],
        });
        expect(syncRes.error, `${label} admin_sync_question_order_and_tags`).not.toBeNull();

        const delExamRes = await client.rpc('admin_delete_exam', {
          p_actor_id: actorId,
          p_exam_id: dummyExamId,
        });
        expect(delExamRes.error, `${label} admin_delete_exam`).not.toBeNull();

        const delFolderRes = await client.rpc('admin_delete_folder', {
          p_actor_id: actorId,
          p_folder_id: dummyFolderId,
        });
        expect(delFolderRes.error, `${label} admin_delete_folder`).not.toBeNull();
      }

      // Confirm zero unauthorized exam rows were created
      const checkExam = await serviceClient.from('exams').select('id').eq('id', dummyExamId);
      expect(checkExam.data ?? []).toHaveLength(0);
    }, 20_000);
  }
);
