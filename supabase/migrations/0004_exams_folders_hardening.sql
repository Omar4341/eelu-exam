-- EELU EXAMS — Step 2 Production Hardening Migration (Staging First)
-- Scope:
-- 1. Align folders, folder_resources, exams, questions, and attempt_answers columns with app schema.
-- 2. Enforce academic-year isolation inside start_attempt() and exam_versions_select RLS.
-- 3. Add server-side lock_and_check_answer() RPC that LOCKS the answer FIRST before returning feedback.
-- 4. Prevent save_attempt_answers() from ever overwriting a locked answer.
-- 5. Add get_attempt_review_keys() RPC so students read post-submit review keys safely without ever accessing question_keys directly.
-- 6. Add narrow anon read-only policies for allow_guest=true folders/resources/exams/questions (ZERO anon access to question_keys).
-- 7. Require is_verified_admin() (role='admin' + MFA aal2) on all exam/folder/grade admin policies & RPCs.

-- ============================================================================
-- 1. Schema Extensions
-- ============================================================================

alter table public.folders
  add column if not exists parent_id uuid references public.folders(id) on delete cascade,
  add column if not exists cover_image_url text,
  add column if not exists cover_fit text default 'auto' check (cover_fit in ('auto', 'contain', 'cover')),
  add column if not exists allow_guest boolean not null default false;

alter table public.folder_resources
  add column if not exists duration_or_size text,
  add column if not exists allow_guest boolean not null default false;

alter table public.exams
  drop constraint if exists exams_max_attempts_check;
alter table public.exams
  add constraint exams_max_attempts_check check (max_attempts >= 0);

alter table public.exams
  add column if not exists cover_image_url text,
  add column if not exists allow_guest boolean not null default false,
  add column if not exists shuffle_questions boolean not null default false,
  add column if not exists allow_instant_check boolean not null default true,
  add column if not exists external_url text,
  add column if not exists external_button_text text;

alter table public.questions
  add column if not exists unit_tag text,
  add column if not exists matching_left jsonb,
  add column if not exists matching_right jsonb;

alter table public.attempt_answers
  add column if not exists locked boolean not null default false,
  add column if not exists instant_feedback jsonb;

-- Allow null correct_answer in question_keys for essay questions
alter table public.question_keys
  alter column correct_answer drop not null;

-- ============================================================================
-- 2. Harden RLS Policies (Admin requires MFA aal2 + Year Isolation + Safe Guest)
-- ============================================================================

-- FOLDERS
drop policy if exists "folders_select" on public.folders;
drop policy if exists "folders_admin_write" on public.folders;
drop policy if exists "folders_guest_select" on public.folders;

create policy "folders_select" on public.folders
  for select to authenticated using (
    public.is_verified_admin()
    or (
      not is_archived
      and academic_year_id = (select academic_year_id from public.profiles where user_id = auth.uid())
    )
  );

create policy "folders_guest_select" on public.folders
  for select to anon using (
    not is_archived and allow_guest = true
  );

create policy "folders_admin_write" on public.folders
  for all to authenticated
  using (public.is_verified_admin())
  with check (public.is_verified_admin());

-- ACADEMIC YEARS (needed by guest year-folder picker)
drop policy if exists "academic_years_guest_select" on public.academic_years;
create policy "academic_years_guest_select" on public.academic_years
  for select to anon using (true);

-- FOLDER RESOURCES
drop policy if exists "folder_resources_select" on public.folder_resources;
drop policy if exists "folder_resources_admin_write" on public.folder_resources;
drop policy if exists "folder_resources_guest_select" on public.folder_resources;

create policy "folder_resources_select" on public.folder_resources
  for select to authenticated using (
    public.is_verified_admin()
    or (
      not is_archived
      and exists (
        select 1 from public.folders f
        join public.profiles p on p.academic_year_id = f.academic_year_id
        where f.id = folder_id and p.user_id = auth.uid() and not f.is_archived
      )
    )
  );

create policy "folder_resources_guest_select" on public.folder_resources
  for select to anon using (
    not is_archived
    and allow_guest = true
    and exists (
      select 1 from public.folders f
      where f.id = folder_id and not f.is_archived and f.allow_guest = true
    )
  );

create policy "folder_resources_admin_write" on public.folder_resources
  for all to authenticated
  using (public.is_verified_admin())
  with check (public.is_verified_admin());

-- EXAMS
drop policy if exists "exams_select" on public.exams;
drop policy if exists "exams_admin_write" on public.exams;
drop policy if exists "exams_guest_select" on public.exams;

create policy "exams_select" on public.exams
  for select to authenticated using (
    public.is_verified_admin()
    or (
      is_published
      and exists (
        select 1 from public.folders f
        join public.profiles p on p.academic_year_id = f.academic_year_id
        where f.id = folder_id and p.user_id = auth.uid() and not f.is_archived
      )
    )
  );

create policy "exams_guest_select" on public.exams
  for select to anon using (
    is_published = true
    and allow_guest = true
    and exists (
      select 1 from public.folders f
      where f.id = folder_id and not f.is_archived and f.allow_guest = true
    )
  );

create policy "exams_admin_write" on public.exams
  for all to authenticated
  using (public.is_verified_admin())
  with check (public.is_verified_admin());

-- EXAM VERSIONS (Audit M3 fix: enforce same academic year scoping!)
drop policy if exists "exam_versions_select" on public.exam_versions;
drop policy if exists "exam_versions_admin_write" on public.exam_versions;
drop policy if exists "exam_versions_guest_select" on public.exam_versions;

create policy "exam_versions_select" on public.exam_versions
  for select to authenticated using (
    public.is_verified_admin()
    or exists (
      select 1 from public.exams e
      join public.folders f on f.id = e.folder_id
      join public.profiles p on p.academic_year_id = f.academic_year_id
      where e.id = exam_id
        and e.is_published = true
        and not f.is_archived
        and p.user_id = auth.uid()
    )
  );

create policy "exam_versions_guest_select" on public.exam_versions
  for select to anon using (
    exists (
      select 1 from public.exams e
      join public.folders f on f.id = e.folder_id
      where e.id = exam_id
        and e.is_published = true
        and e.allow_guest = true
        and not f.is_archived
        and f.allow_guest = true
    )
  );

create policy "exam_versions_admin_write" on public.exam_versions
  for all to authenticated
  using (public.is_verified_admin())
  with check (public.is_verified_admin());

-- QUESTIONS (NEVER contains correct answers; guest can read only allow_guest published exams)
drop policy if exists "questions_select" on public.questions;
drop policy if exists "questions_admin_write" on public.questions;
drop policy if exists "questions_guest_select" on public.questions;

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

create policy "questions_guest_select" on public.questions
  for select to anon using (
    archived_at is null
    and exists (
      select 1 from public.exams e
      join public.folders f on f.id = e.folder_id
      where e.id = questions.exam_id
        and e.is_published = true
        and e.allow_guest = true
        and not f.is_archived
        and f.allow_guest = true
    )
  );

create policy "questions_admin_write" on public.questions
  for all to authenticated
  using (public.is_verified_admin())
  with check (public.is_verified_admin());

-- QUESTION KEYS: STRICTLY VERIFIED ADMIN (aal2) ONLY!
drop policy if exists "question_keys_admin_only" on public.question_keys;
create policy "question_keys_admin_only" on public.question_keys
  for all to authenticated
  using (public.is_verified_admin())
  with check (public.is_verified_admin());

-- ATTEMPTS, ATTEMPT ANSWERS & GRADE REVISIONS
drop policy if exists "attempts_select_own_or_admin" on public.attempts;
drop policy if exists "attempts_admin_write" on public.attempts;
create policy "attempts_select_own_or_admin" on public.attempts
  for select to authenticated using (user_id = auth.uid() or public.is_verified_admin());
create policy "attempts_admin_write" on public.attempts
  for all to authenticated
  using (public.is_verified_admin())
  with check (public.is_verified_admin());

drop policy if exists "attempt_answers_select_own_or_admin" on public.attempt_answers;
drop policy if exists "attempt_answers_admin_write" on public.attempt_answers;
create policy "attempt_answers_select_own_or_admin" on public.attempt_answers
  for select to authenticated using (
    public.is_verified_admin()
    or exists (select 1 from public.attempts a where a.id = attempt_id and a.user_id = auth.uid())
  );
create policy "attempt_answers_admin_write" on public.attempt_answers
  for all to authenticated
  using (public.is_verified_admin())
  with check (public.is_verified_admin());

drop policy if exists "grade_revisions_admin_only" on public.grade_revisions;
create policy "grade_revisions_admin_only" on public.grade_revisions
  for all to authenticated
  using (public.is_verified_admin())
  with check (public.is_verified_admin());

-- ============================================================================
-- 3. Internal Pure Grading Helper (Single Source of Truth for Instant Check & Submit)
-- ============================================================================

create or replace function public._grade_objective_answer(
  p_qtype text,
  p_raw_points numeric,
  p_payload jsonb,
  p_correct jsonb,
  p_accepted jsonb
)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_norm_text text;
  v_accepted_item text;
begin
  if p_payload is null or p_correct is null then
    return 0;
  end if;

  if p_qtype = 'single_choice' then
    if coalesce(p_payload->>'optionId', '') = coalesce(p_correct#>>'{}', '')
       and coalesce(p_payload->>'optionId', '') <> '' then
      return p_raw_points;
    end if;
    return 0;
  elsif p_qtype = 'true_false' then
    if (p_payload->'value') = p_correct then
      return p_raw_points;
    end if;
    return 0;
  elsif p_qtype = 'fill_blank' then
    v_norm_text := lower(trim(coalesce(p_payload->>'text', '')));
    if v_norm_text = '' then
      return 0;
    end if;
    if v_norm_text = lower(trim(coalesce(p_correct#>>'{}', ''))) then
      return p_raw_points;
    end if;
    if p_accepted is not null and jsonb_typeof(p_accepted) = 'array' then
      for v_accepted_item in select jsonb_array_elements_text(p_accepted)
      loop
        if v_norm_text = lower(trim(v_accepted_item)) then
          return p_raw_points;
        end if;
      end loop;
    end if;
    return 0;
  elsif p_qtype = 'multiple_choice' then
    if jsonb_typeof(p_payload->'optionIds') = 'array'
       and jsonb_typeof(p_correct) = 'array'
       and (p_payload->'optionIds') @> p_correct
       and p_correct @> (p_payload->'optionIds') then
      return p_raw_points;
    end if;
    return 0;
  elsif p_qtype = 'matching' then
    if jsonb_typeof(p_payload->'pairs') = 'object'
       and (p_payload->'pairs') = p_correct then
      return p_raw_points;
    end if;
    return 0;
  end if;

  return 0;
end;
$$;

-- ============================================================================
-- 4. Hardened Exam RPCs (Year-Isolated Start, Lock-Safe Save, Instant Lock & Check, Submit, Review Keys)
-- ============================================================================

create or replace function public.start_attempt(p_exam_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_is_adm boolean := public.is_verified_admin();
  v_exam public.exams%rowtype;
  v_folder public.folders%rowtype;
  v_student_year smallint;
  v_existing public.attempts%rowtype;
  v_version public.exam_versions%rowtype;
  v_count integer;
  v_new_attempt public.attempts%rowtype;
  v_ends_at timestamptz;
begin
  if v_uid is null then
    raise exception 'Unauthorized';
  end if;

  select * into v_exam from public.exams where id = p_exam_id;
  if not found or (not v_exam.is_published and not v_is_adm) then
    raise exception 'Exam not found or not published';
  end if;

  select * into v_folder from public.folders where id = v_exam.folder_id;
  if not found or (v_folder.is_archived and not v_is_adm) then
    raise exception 'Exam folder is not available';
  end if;

  -- Enforce strict academic year isolation for students
  if not v_is_adm then
    select academic_year_id into v_student_year from public.profiles where user_id = v_uid;
    if v_student_year is null or v_student_year <> v_folder.academic_year_id then
      raise exception 'Forbidden: exam belongs to a different academic year';
    end if;
  end if;

  -- Resume existing in-progress attempt if present
  select * into v_existing
  from public.attempts
  where exam_id = p_exam_id and user_id = v_uid and status = 'in_progress'
  limit 1;

  if found then
    return jsonb_build_object(
      'attempt_id', v_existing.id,
      'exam_version_id', v_existing.exam_version_id,
      'status', v_existing.status,
      'server_now', now(),
      'started_at', v_existing.started_at,
      'ends_at', v_existing.ends_at,
      'question_order', v_existing.question_order
    );
  end if;

  select count(*) into v_count from public.attempts where exam_id = p_exam_id and user_id = v_uid;
  -- max_attempts = 0 means unlimited attempts
  if v_exam.max_attempts > 0 and v_count >= v_exam.max_attempts then
    raise exception 'Maximum attempts reached';
  end if;

  select * into v_version from public.exam_versions where id = v_exam.current_version_id;
  if not found then
    raise exception 'Exam has no active version';
  end if;

  if v_exam.duration_minutes is not null then
    v_ends_at := now() + make_interval(mins => v_exam.duration_minutes);
  else
    v_ends_at := null;
  end if;

  insert into public.attempts (
    exam_id, exam_version_id, user_id, attempt_number,
    question_order, status, started_at, ends_at, max_score
  ) values (
    p_exam_id, v_version.id, v_uid, v_count + 1,
    v_version.question_ids, 'in_progress', now(), v_ends_at, v_exam.total_points
  ) returning * into v_new_attempt;

  return jsonb_build_object(
    'attempt_id', v_new_attempt.id,
    'exam_version_id', v_new_attempt.exam_version_id,
    'status', v_new_attempt.status,
    'server_now', now(),
    'started_at', v_new_attempt.started_at,
    'ends_at', v_new_attempt.ends_at,
    'question_order', v_new_attempt.question_order
  );
end;
$$;

-- Never overwrites locked answers AND validates each question belongs to the attempt!
create or replace function public.save_attempt_answers(
  p_attempt_id uuid,
  p_answers jsonb,
  p_client_seq integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_attempt public.attempts%rowtype;
  v_key text;
  v_val jsonb;
  v_qid uuid;
begin
  if v_uid is null then
    raise exception 'Unauthorized';
  end if;

  select * into v_attempt from public.attempts where id = p_attempt_id and user_id = v_uid;
  if not found then
    raise exception 'Attempt not found';
  end if;
  if v_attempt.status <> 'in_progress' then
    raise exception 'Attempt is already closed';
  end if;
  if v_attempt.ends_at is not null and now() > v_attempt.ends_at + interval '45 seconds' then
    raise exception 'Attempt time expired';
  end if;

  for v_key, v_val in select * from jsonb_each(coalesce(p_answers, '{}'::jsonb))
  loop
    v_qid := v_key::uuid;
    if not (v_qid = any(v_attempt.question_order)) then
      continue;
    end if;

    insert into public.attempt_answers (attempt_id, question_id, answer_payload, client_seq, locked, updated_at)
    values (p_attempt_id, v_qid, v_val, p_client_seq, false, now())
    on conflict (attempt_id, question_id) do update
      set answer_payload = excluded.answer_payload,
          client_seq = excluded.client_seq,
          updated_at = now()
      where public.attempt_answers.locked = false
        and public.attempt_answers.client_seq <= excluded.client_seq;
  end loop;

  update public.attempts set last_synced_at = now() where id = p_attempt_id;

  return jsonb_build_object('ok', true, 'server_now', now(), 'accepted_seq', p_client_seq);
end;
$$;

-- Instant correction RPC: LOCKS the answer FIRST in Postgres before reading question_keys and returning feedback!
create or replace function public.lock_and_check_answer(
  p_attempt_id uuid,
  p_question_id uuid,
  p_payload jsonb,
  p_client_seq integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_attempt public.attempts%rowtype;
  v_exam public.exams%rowtype;
  v_q public.questions%rowtype;
  v_key public.question_keys%rowtype;
  v_existing public.attempt_answers%rowtype;
  v_earned numeric(8,4);
  v_is_correct boolean;
  v_feedback jsonb;
begin
  if v_uid is null then
    raise exception 'Unauthorized';
  end if;

  select * into v_attempt from public.attempts where id = p_attempt_id and user_id = v_uid for update;
  if not found then
    raise exception 'Attempt not found';
  end if;
  if v_attempt.status <> 'in_progress' then
    raise exception 'Attempt is already closed';
  end if;
  if v_attempt.ends_at is not null and now() > v_attempt.ends_at + interval '45 seconds' then
    raise exception 'Attempt time expired';
  end if;
  if not (p_question_id = any(v_attempt.question_order)) then
    raise exception 'Question does not belong to this attempt';
  end if;

  select * into v_exam from public.exams where id = v_attempt.exam_id;
  if not v_exam.allow_instant_check then
    raise exception 'Instant check is disabled for this exam';
  end if;

  select * into v_q from public.questions where id = p_question_id;
  if not found or v_q.question_type = 'essay' then
    raise exception 'Instant check is not available for essay questions';
  end if;

  -- Check if already locked: refuse to change answer and return stored feedback
  select * into v_existing
  from public.attempt_answers
  where attempt_id = p_attempt_id and question_id = p_question_id
  for update;

  if found and v_existing.locked = true then
    return jsonb_build_object(
      'ok', true,
      'locked', true,
      'already_locked', true,
      'feedback', v_existing.instant_feedback
    );
  end if;

  -- STEP 1: Persist & LOCK the student's submitted answer FIRST before revealing any key
  insert into public.attempt_answers (
    attempt_id, question_id, answer_payload, client_seq, locked, updated_at
  ) values (
    p_attempt_id, p_question_id, coalesce(p_payload, '{}'::jsonb), greatest(p_client_seq, 1), true, now()
  )
  on conflict (attempt_id, question_id) do update
    set answer_payload = excluded.answer_payload,
        client_seq = greatest(public.attempt_answers.client_seq + 1, excluded.client_seq),
        locked = true,
        updated_at = now()
    where public.attempt_answers.locked = false;

  -- STEP 2: Now that answer is permanently locked, grade against question_keys and return feedback for THIS question only
  select * into v_key from public.question_keys where question_id = p_question_id;
  v_earned := public._grade_objective_answer(
    v_q.question_type,
    v_q.raw_points,
    p_payload,
    v_key.correct_answer,
    v_key.accepted_answers
  );
  v_is_correct := v_earned >= v_q.raw_points;

  v_feedback := jsonb_build_object(
    'isCorrect', v_is_correct,
    'correctAnswer', v_key.correct_answer,
    'explanation', v_key.explanation
  );

  update public.attempt_answers
  set auto_raw_score = v_earned,
      instant_feedback = v_feedback,
      updated_at = now()
  where attempt_id = p_attempt_id and question_id = p_question_id;

  update public.attempts set last_synced_at = now() where id = p_attempt_id;

  return jsonb_build_object(
    'ok', true,
    'locked', true,
    'already_locked', false,
    'feedback', v_feedback
  );
end;
$$;

-- Hardened submit_attempt using _grade_objective_answer (supports accepted_answers + equal weight 7.5/10 + idempotency)
create or replace function public.submit_attempt(
  p_attempt_id uuid,
  p_final_answers jsonb default '{}'::jsonb,
  p_client_seq integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_attempt public.attempts%rowtype;
  v_exam public.exams%rowtype;
  v_q public.questions%rowtype;
  v_key public.question_keys%rowtype;
  v_ans public.attempt_answers%rowtype;
  v_q_count integer;
  v_equal_share numeric(8,4);
  v_total_raw numeric(8,4);
  v_weight numeric(8,4);
  v_raw_earned numeric(8,4);
  v_weighted numeric(6,2);
  v_total_score numeric(6,2) := 0;
  v_needs_manual boolean := false;
begin
  if v_uid is null then
    raise exception 'Unauthorized';
  end if;

  select * into v_attempt from public.attempts where id = p_attempt_id and user_id = v_uid for update;
  if not found then
    raise exception 'Attempt not found';
  end if;

  -- Idempotent guard: return existing result if already submitted/graded
  if v_attempt.status in ('submitted', 'graded') then
    return jsonb_build_object(
      'attempt_id', v_attempt.id,
      'status', v_attempt.status,
      'score', v_attempt.score,
      'max_score', v_attempt.max_score,
      'needs_manual_grading', v_attempt.needs_manual_grading,
      'submitted_at', v_attempt.submitted_at
    );
  end if;

  if v_attempt.status = 'terminated' then
    raise exception 'Attempt was terminated by admin';
  end if;

  if v_attempt.ends_at is not null and now() > v_attempt.ends_at + interval '45 seconds' then
    raise exception 'Submission grace period expired';
  end if;

  if p_final_answers is not null and p_final_answers <> '{}'::jsonb then
    perform public.save_attempt_answers(p_attempt_id, p_final_answers, p_client_seq);
  end if;

  select * into v_exam from public.exams where id = v_attempt.exam_id;
  v_q_count := coalesce(array_length(v_attempt.question_order, 1), 0);
  if v_q_count = 0 then
    raise exception 'Attempt has no questions';
  end if;

  v_equal_share := v_exam.total_points / v_q_count;
  select coalesce(sum(raw_points), 1) into v_total_raw
  from public.questions
  where id = any(v_attempt.question_order);

  for v_q in
    select * from public.questions where id = any(v_attempt.question_order)
  loop
    v_weight := case
      when v_exam.equal_weight then v_equal_share
      else (v_q.raw_points / v_total_raw) * v_exam.total_points
    end;

    select * into v_ans
    from public.attempt_answers
    where attempt_id = p_attempt_id and question_id = v_q.id;

    if v_q.question_type = 'essay' then
      v_needs_manual := true;
    else
      select * into v_key from public.question_keys where question_id = v_q.id;
      v_raw_earned := case
        when found and v_ans.answer_payload is not null then
          public._grade_objective_answer(
            v_q.question_type,
            v_q.raw_points,
            v_ans.answer_payload,
            v_key.correct_answer,
            v_key.accepted_answers
          )
        else 0
      end;

      v_weighted := round((v_raw_earned / v_q.raw_points) * v_weight, 2);
      v_total_score := v_total_score + v_weighted;

      insert into public.attempt_answers (attempt_id, question_id, answer_payload, locked, auto_raw_score, weighted_score)
      values (p_attempt_id, v_q.id, coalesce(v_ans.answer_payload, '{}'::jsonb), true, v_raw_earned, v_weighted)
      on conflict (attempt_id, question_id) do update
        set locked = true,
            auto_raw_score = excluded.auto_raw_score,
            weighted_score = excluded.weighted_score,
            updated_at = now();
    end if;
  end loop;

  update public.attempts
  set status = case when v_needs_manual then 'submitted' else 'graded' end,
      submitted_at = now(),
      last_synced_at = now(),
      score = round(v_total_score, 2),
      needs_manual_grading = v_needs_manual
  where id = p_attempt_id
  returning * into v_attempt;

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (v_uid, 'ATTEMPT_SUBMITTED', 'attempt', p_attempt_id::text, jsonb_build_object('score', v_attempt.score));

  return jsonb_build_object(
    'attempt_id', v_attempt.id,
    'status', v_attempt.status,
    'score', v_attempt.score,
    'max_score', v_attempt.max_score,
    'needs_manual_grading', v_attempt.needs_manual_grading,
    'submitted_at', v_attempt.submitted_at
  );
end;
$$;

-- Safe post-submit review keys RPC (never returns keys for in_progress attempts or other students!)
create or replace function public.get_attempt_review_keys(p_attempt_id uuid)
returns table (
  question_id uuid,
  correct_answer jsonb,
  accepted_answers jsonb,
  answer_image text,
  explanation text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_is_adm boolean := public.is_verified_admin();
  v_attempt public.attempts%rowtype;
  v_exam public.exams%rowtype;
begin
  if v_uid is null then
    raise exception 'Unauthorized';
  end if;

  select * into v_attempt from public.attempts where id = p_attempt_id;
  if not found then
    raise exception 'Attempt not found';
  end if;

  if not v_is_adm and v_attempt.user_id <> v_uid then
    raise exception 'Forbidden';
  end if;

  if not v_is_adm then
    if v_attempt.status not in ('submitted', 'graded') then
      raise exception 'Forbidden: attempt not yet submitted';
    end if;

    select * into v_exam from public.exams where id = v_attempt.exam_id;
    if v_exam.review_policy = 'never' then
      return;
    end if;
    if v_exam.review_policy = 'after_grading' and v_attempt.status <> 'graded' then
      return;
    end if;
  end if;

  return query
  select
    k.question_id,
    k.correct_answer,
    k.accepted_answers,
    k.answer_image,
    k.explanation
  from public.question_keys k
  where k.question_id = any(v_attempt.question_order);
end;
$$;

-- Update grade_essay_answer to require verified admin (MFA aal2) explicitly
create or replace function public.grade_essay_answer(
  p_attempt_id uuid,
  p_question_id uuid,
  p_manual_score numeric,
  p_feedback text default '',
  p_reason text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_attempt public.attempts%rowtype;
  v_exam public.exams%rowtype;
  v_q public.questions%rowtype;
  v_old_score numeric(6,2);
  v_clamped numeric(6,2);
  v_q_count integer;
  v_total_raw numeric(8,4);
  v_weight numeric(8,4);
  v_weighted numeric(6,2);
  v_new_total numeric(6,2);
  v_still_pending boolean;
begin
  if not public.is_verified_admin() then
    raise exception 'Forbidden: verified admin with MFA (aal2) required';
  end if;

  select * into v_attempt from public.attempts where id = p_attempt_id for update;
  if not found then
    raise exception 'Attempt not found';
  end if;
  select * into v_exam from public.exams where id = v_attempt.exam_id;
  select * into v_q from public.questions where id = p_question_id;

  v_clamped := greatest(0, least(v_q.raw_points, p_manual_score));
  v_q_count := greatest(1, coalesce(array_length(v_attempt.question_order, 1), 1));
  select coalesce(sum(raw_points), 1) into v_total_raw
  from public.questions where id = any(v_attempt.question_order);

  v_weight := case
    when v_exam.equal_weight then (v_exam.total_points / v_q_count)
    else (v_q.raw_points / v_total_raw) * v_exam.total_points
  end;
  v_weighted := round((v_clamped / v_q.raw_points) * v_weight, 2);

  select manual_raw_score into v_old_score
  from public.attempt_answers
  where attempt_id = p_attempt_id and question_id = p_question_id;

  insert into public.attempt_answers (
    attempt_id, question_id, manual_raw_score, weighted_score, grader_feedback, graded_by, graded_at
  ) values (
    p_attempt_id, p_question_id, v_clamped, v_weighted, p_feedback, v_uid, now()
  )
  on conflict (attempt_id, question_id) do update
    set manual_raw_score = excluded.manual_raw_score,
        weighted_score = excluded.weighted_score,
        grader_feedback = excluded.grader_feedback,
        graded_by = excluded.graded_by,
        graded_at = excluded.graded_at,
        updated_at = now();

  insert into public.grade_revisions (attempt_id, question_id, old_score, new_score, changed_by, reason)
  values (p_attempt_id, p_question_id, v_old_score, v_clamped, v_uid, coalesce(nullif(p_reason, ''), 'تصحيح مقالي'));

  select coalesce(sum(weighted_score), 0) into v_new_total
  from public.attempt_answers where attempt_id = p_attempt_id;

  select exists (
    select 1 from public.questions q
    left join public.attempt_answers aa on aa.attempt_id = p_attempt_id and aa.question_id = q.id
    where q.id = any(v_attempt.question_order)
      and q.question_type = 'essay'
      and aa.manual_raw_score is null
  ) into v_still_pending;

  update public.attempts
  set score = round(v_new_total, 2),
      needs_manual_grading = v_still_pending,
      status = case when v_still_pending then 'submitted' else 'graded' end
  where id = p_attempt_id;

  insert into public.notifications (user_id, title, body, link)
  values (
    v_attempt.user_id,
    'تم تصحيح سؤالك المقالي',
    'تم تحديث درجتك في ' || v_exam.title,
    '/results/' || p_attempt_id::text
  );

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (v_uid, 'ESSAY_GRADED', 'attempt', p_attempt_id::text, jsonb_build_object('old', v_old_score, 'new', v_clamped));

  return jsonb_build_object('ok', true, 'score', round(v_new_total, 2), 'needs_manual_grading', v_still_pending);
end;
$$;

-- ============================================================================
-- 5. Strict Function Execute Grants (ZERO public/anon access to exam RPCs!)
-- ============================================================================

revoke all on function public._grade_objective_answer(text, numeric, jsonb, jsonb, jsonb) from public, anon, authenticated;

revoke all on function public.start_attempt(uuid) from public, anon;
grant execute on function public.start_attempt(uuid) to authenticated;

revoke all on function public.save_attempt_answers(uuid, jsonb, integer) from public, anon;
grant execute on function public.save_attempt_answers(uuid, jsonb, integer) to authenticated;

revoke all on function public.lock_and_check_answer(uuid, uuid, jsonb, integer) from public, anon;
grant execute on function public.lock_and_check_answer(uuid, uuid, jsonb, integer) to authenticated;

revoke all on function public.submit_attempt(uuid, jsonb, integer) from public, anon;
grant execute on function public.submit_attempt(uuid, jsonb, integer) to authenticated;

revoke all on function public.get_attempt_review_keys(uuid) from public, anon;
grant execute on function public.get_attempt_review_keys(uuid) to authenticated;

revoke all on function public.grade_essay_answer(uuid, uuid, numeric, text, text) from public, anon;
grant execute on function public.grade_essay_answer(uuid, uuid, numeric, text, text) to authenticated;
