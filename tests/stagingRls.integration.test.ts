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
    let adminAal1Client: SupabaseClient;

    const createdUserIds: string[] = [];
    const createdRateLimitHashes: string[] = [];
    const runTag = `stgtest_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    let studentAId = '';
    let studentAEmail = '';
    let studentBId = '';
    let adminAal1Id = '';
    let normalizedStagingUrl = '';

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

      // Sign in as studentA and admin (aal1)
      studentAClient = createClient(safe.normalizedUrl, stagingAnonKey, noPersist);
      const loginA = await studentAClient.auth.signInWithPassword({ email: emailA, password });
      if (loginA.error) throw loginA.error;

      adminAal1Client = createClient(safe.normalizedUrl, stagingAnonKey, noPersist);
      const loginAdmin = await adminAal1Client.auth.signInWithPassword({
        email: emailAdmin,
        password,
      });
      if (loginAdmin.error) throw loginAdmin.error;
    }, 30000);

    afterAll(async () => {
      if (!serviceClient) return;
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
      // Cannot self-promote in user_roles
      const promo = await studentAClient
        .from('user_roles')
        .update({ role: 'admin' })
        .eq('user_id', studentAId);
      expect(promo.error !== null || (promo.data as unknown[] | null)?.length === 0).toBe(true);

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
        expect(deployedRes.status).toBe(400);
        const deployedBody = (await deployedRes.json()) as { code?: string };
        expect(deployedBody.code).toBe('CAPTCHA_FAILED');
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
  }
);
