import { readdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';

// In-memory PostgreSQL only. Supply the small Auth interface used by the migrations.
// All application tables, triggers, permissions and RPCs are loaded from the project.
const db = new PGlite({ extensions: { pgcrypto } });
const admin = crypto.randomUUID();
const student = crypto.randomUUID();
const folder = crypto.randomUUID();
const exam = crypto.randomUUID();
const v1 = crypto.randomUUID();
const v2 = crypto.randomUUID();
const choice = { id: crypto.randomUUID(), question_type: 'single_choice', prompt: 'Option', raw_points: 2,
  key: { correct_answer: 'a' } };
const essay = { id: crypto.randomUUID(), question_type: 'essay', prompt: 'Explain', raw_points: 8,
  key: { correct_answer: null } };
const answer = { type: 'single_choice', optionId: 'a' };

beforeAll(async () => {
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
    create table auth.sessions (user_id uuid);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('fixture.user_id', true), '')::uuid
    $$;
    create function auth.jwt() returns jsonb language sql stable as $$
      select jsonb_build_object('aal', current_setting('fixture.aal', true))
    $$;
    grant usage on schema auth, public to authenticated, anon, service_role;
    alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
  `);
  const files = readdirSync('supabase/migrations').filter(f => f.endsWith('.sql')).sort();
  const versions = files.map(file => file.split('_')[0]);
  expect(new Set(versions).size).toBe(versions.length);
  for (const file of files) await db.exec(readFileSync('supabase/migrations/' + file, 'utf8'));
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values
    ($1, 'admin@example.test', '{}'), ($2, 'student@example.test', '{"academic_year_id":1}')`, [admin, student]);
  await db.query("update public.user_roles set role = 'admin' where user_id = $1", [admin]);
  await db.query("insert into public.folders (id, academic_year_id, title) values ($1, 1, 'Test')", [folder]);
  await db.exec('set role authenticated');
}, 45_000);

afterAll(async () => { await db.close(); });

async function asUser(id: string) {
  await db.query("select set_config('fixture.user_id', $1, true), set_config('fixture.aal', $2, true)",
    [id, id === admin ? 'aal2' : 'aal1']);
}

async function rpc(sql: string, params: unknown[]) {
  const result = await db.query<{ receipt: Record<string, unknown> }>('select public.' + sql + ' as receipt', params);
  return result.rows[0].receipt;
}

function createExam(id: string, versionId: string) {
  return rpc('admin_create_exam($1, $2, $3, $4)', [admin, id, versionId, JSON.stringify({ folder_id: folder,
    title: 'Exam', is_published: true, max_attempts: 0, equal_weight: true, total_points: 10 })]);
}

function append(base: string, next: string, items: unknown[]) {
  return rpc('admin_append_exam_questions($1, $2, $3, $4, $5)', [admin, exam, base, next, JSON.stringify(items)]);
}

async function assignedIds() {
  const res = await db.query<{ id: string }>('select id from public.questions where exam_id = $1 order by sort_order', [exam]);
  return res.rows.map(row => row.id);
}

async function start() {
  await asUser(student);
  const receipt = await rpc('start_attempt($1)', [exam]);
  expect(receipt.status).toBe('in_progress');
  return receipt.attempt_id as string;
}

beforeEach(async () => {
  await db.exec('begin');
  await asUser(admin);
  await createExam(exam, v1);
});
afterEach(async () => { await db.exec('rollback'); });

it('keeps question visibility aligned with the student’s assigned versions across attempts', async () => {
  await append(v1, v2, [choice]);
  await asUser(student);
  expect(await assignedIds()).toEqual([]);
  const id = await start();
  expect(await assignedIds()).toEqual([choice.id]);
  await asUser(admin);
  await append(v2, crypto.randomUUID(), [essay]);
  expect(await assignedIds()).toEqual([choice.id, essay.id]);
  expect(await start()).toBe(id);
  expect(await assignedIds()).toEqual([choice.id]);
  await rpc('submit_attempt($1, $2, $3)', [id, JSON.stringify({ [choice.id]: answer }), 1]);
  expect(await assignedIds()).toEqual([choice.id]);
  expect(await start()).not.toBe(id);
  expect(await assignedIds()).toEqual([choice.id, essay.id]);
});

it('stores one SOC entry and one audit record for an administrative termination, including a retry', async () => {
  await append(v1, v2, [choice]);
  const id = await start();
  await rpc('save_attempt_answers($1, $2, $3)', [id, JSON.stringify({ [choice.id]: answer }), 1]);
  await asUser(admin);
  const receipt = await rpc('terminate_attempt($1)', [id]);
  expect(receipt).toMatchObject({ status: 'terminated', score: 10, attempt_id: id });
  expect(await rpc('terminate_attempt($1)', [id])).toEqual(receipt);
  const events = await db.query(`select user_id, result, severity, metadata from public.soc_events
    where action = 'admin_action' and metadata->>'attempt_id' = $1`, [id]);
  expect(events.rows).toEqual([{ user_id: student, result: 'success', severity: 'high',
    metadata: { exam_id: exam, attempt_id: id, terminated_by: admin, final_score: 10 } }]);
  const logs = await db.query("select actor_id from public.audit_logs where action = 'ATTEMPT_TERMINATED' and target_id = $1", [id]);
  expect(logs.rows).toEqual([{ actor_id: admin }]);
});

it('supports save, instant lock, submission, review and equal-weight essay grading to 7.5/10', async () => {
  await append(v1, v2, [choice, essay]);
  const id = await start();
  const answers = JSON.stringify({ [choice.id]: answer, [essay.id]: { type: 'essay', text: 'Explanation' } });
  await rpc('save_attempt_answers($1, $2, $3)', [id, answers, 1]);
  expect(await rpc('lock_and_check_answer($1, $2, $3, $4)', [id, choice.id, JSON.stringify(answer), 2]))
    .toMatchObject({ locked: true, feedback: { isCorrect: true } });
  const submitted = await rpc('submit_attempt($1, $2, $3)', [id, answers, 3]);
  expect(submitted).toMatchObject({ score: 5, max_score: 10, needs_manual_grading: true });
  const keys = await db.query('select question_id from public.get_attempt_review_keys($1)', [id]);
  expect(keys.rows).toHaveLength(2);
  await asUser(admin);
  expect(await rpc('terminate_attempt($1)', [id])).toMatchObject({ status: 'submitted' });
  expect((await db.query("select id from public.soc_events where metadata->>'attempt_id' = $1", [id])).rows).toEqual([]);
  expect(await rpc('grade_essay_answer($1, $2, $3)', [id, essay.id, 4]))
    .toMatchObject({ score: 7.5, needs_manual_grading: false });
});

it('keeps admin retries idempotent and rejects a stale second editor without adding rows', async () => {
  expect(await createExam(exam, v1)).toMatchObject({ id: v1, idempotent: true });
  expect(await append(v1, v2, [choice])).toMatchObject({ id: v2, question_ids: [choice.id] });
  expect(await append(v1, v2, [choice])).toMatchObject({ id: v2, idempotent: true });
  await db.exec('savepoint stale_editor');
  await expect(append(v1, crypto.randomUUID(), [essay])).rejects.toMatchObject({ code: 'PT409' });
  await db.exec('rollback to savepoint stale_editor');
  expect(await assignedIds()).toEqual([choice.id]);
});

it('rolls back questions and keys if the new version cannot be linked', async () => {
  const otherExam = crypto.randomUUID();
  const occupiedVersion = crypto.randomUUID();
  await createExam(otherExam, occupiedVersion);
  await db.exec('savepoint before_append');
  await expect(append(v1, occupiedVersion, [choice, essay])).rejects.toMatchObject({ code: '23505' });
  await db.exec('rollback to savepoint before_append');
  expect(await assignedIds()).toEqual([]);
  expect((await db.query('select question_id from public.question_keys')).rows).toEqual([]);
  expect((await db.query('select current_version_id from public.exams where id = $1', [exam])).rows)
    .toEqual([{ current_version_id: v1 }]);
});

it('validates answer payload shapes/options (I4) and prevents post-submit overwrite including essays (L7)', async () => {
  const mcqWithOptions = {
    id: crypto.randomUUID(),
    question_type: 'single_choice',
    prompt: 'Pick one',
    options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }],
    raw_points: 2,
    key: { correct_answer: 'b' },
  };
  await append(v1, v2, [mcqWithOptions, essay]);
  const id = await start();

  // I4: Mismatched question type -> SQLSTATE 22023
  await db.exec('savepoint bad_type');
  await expect(
    rpc('save_attempt_answers($1, $2, $3)', [
      id,
      JSON.stringify({ [mcqWithOptions.id]: { type: 'essay', text: 'wrong type' } }),
      1,
    ])
  ).rejects.toMatchObject({ code: '22023' });
  await db.exec('rollback to savepoint bad_type');

  // I4: Unknown optionId not in questions.options -> SQLSTATE 22023
  await db.exec('savepoint bad_opt');
  await expect(
    rpc('save_attempt_answers($1, $2, $3)', [
      id,
      JSON.stringify({ [mcqWithOptions.id]: { type: 'single_choice', optionId: 'z' } }),
      1,
    ])
  ).rejects.toMatchObject({ code: '22023' });
  await db.exec('rollback to savepoint bad_opt');

  // I4: lock_and_check_answer rejects null optionId with 22023
  await db.exec('savepoint bad_lock');
  await expect(
    rpc('lock_and_check_answer($1, $2, $3, $4)', [
      id,
      mcqWithOptions.id,
      JSON.stringify({ type: 'single_choice', optionId: null }),
      1,
    ])
  ).rejects.toMatchObject({ code: '22023' });
  await db.exec('rollback to savepoint bad_lock');

  // L7: First submit succeeds with already_submitted=false and locks BOTH MCQ and essay answers
  const first = await rpc('submit_attempt($1, $2, $3)', [
    id,
    JSON.stringify({
      [mcqWithOptions.id]: { type: 'single_choice', optionId: 'b' },
      [essay.id]: { type: 'essay', text: 'Original essay' },
    }),
    2,
  ]);
  expect(first).toMatchObject({ score: 5, status: 'submitted', already_submitted: false });

  // Second submit with conflicting answers returns already_submitted=true and NEVER overwrites score or essay
  const second = await rpc('submit_attempt($1, $2, $3)', [
    id,
    JSON.stringify({
      [mcqWithOptions.id]: { type: 'single_choice', optionId: 'a' },
      [essay.id]: { type: 'essay', text: 'Tampered essay' },
    }),
    99,
  ]);
  expect(second).toMatchObject({ score: 5, status: 'submitted', already_submitted: true });

  const stored = await db.query<{ question_id: string; answer_payload: Record<string, unknown>; locked: boolean }>(
    'select question_id, answer_payload, locked from public.attempt_answers where attempt_id = $1',
    [id]
  );
  const byQ = new Map(stored.rows.map((r) => [r.question_id, r]));
  expect(byQ.get(mcqWithOptions.id)).toMatchObject({
    answer_payload: { type: 'single_choice', optionId: 'b' },
    locked: true,
  });
  expect(byQ.get(essay.id)).toMatchObject({
    answer_payload: { type: 'essay', text: 'Original essay' },
    locked: true,
  });
});

it('restricts soc_clear_records to verified aal2 admins, preserves rules, and logs SOC_CLEARED in audit_logs', async () => {
  // Seed a SOC event via terminate_attempt
  await append(v1, v2, [choice]);
  const id = await start();
  await asUser(admin);
  await rpc('terminate_attempt($1)', [id]);
  expect((await db.query('select id from public.soc_events')).rows.length).toBeGreaterThan(0);

  // Student MUST be refused
  await asUser(student);
  await db.exec('savepoint stu_clear');
  await expect(rpc('soc_clear_records($1)', ['events_and_alerts'])).rejects.toThrow(/MFA \(aal2\) required/);
  await db.exec('rollback to savepoint stu_clear');

  // Admin WITHOUT MFA (aal1) MUST be refused
  await db.query("select set_config('fixture.user_id', $1, true), set_config('fixture.aal', 'aal1', true)", [admin]);
  await db.exec('savepoint aal1_clear');
  await expect(rpc('soc_clear_records($1)', ['events_and_alerts'])).rejects.toThrow(/MFA \(aal2\) required/);
  await db.exec('rollback to savepoint aal1_clear');

  // Verified admin (aal2) succeeds, clears soc_events/soc_alerts, keeps soc_rules, and records SOC_CLEARED audit log
  await asUser(admin);
  const cleared = await rpc('soc_clear_records($1)', ['events_and_alerts']);
  expect(cleared).toMatchObject({ ok: true, scope: 'events_and_alerts' });
  expect(Number(cleared.deleted_events)).toBeGreaterThan(0);
  expect((await db.query('select id from public.soc_events')).rows).toHaveLength(0);
  expect((await db.query('select rule_key from public.soc_rules')).rows).toHaveLength(5);
  expect((await db.query("select action from public.audit_logs where action = 'SOC_CLEARED'")).rows).toHaveLength(1);
});
