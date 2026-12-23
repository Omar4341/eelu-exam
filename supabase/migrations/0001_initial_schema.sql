-- EELU Exams — Initial Postgres Schema & RLS Policies (Supabase)
-- Non-negotiable rules enforced at DB level:
-- 1. question_keys is never readable by students directly.
-- 2. user_roles is the single source of truth for permissions; students cannot modify it.
-- 3. RLS enabled on EVERY table.
-- 4. Server-side grading, timing, idempotent submission, and grade revision audit trail.

create extension if not exists "pgcrypto";

-- ============================================================================
-- 1. Core Identity & Roles
-- ============================================================================

create table if not exists public.academic_years (
  id smallint primary key,
  name_ar text not null,
  sort_order smallint not null default 0
);

insert into public.academic_years (id, name_ar, sort_order) values
  (1, 'الفرقة الأولى', 1),
  (2, 'الفرقة الثانية', 2),
  (3, 'الفرقة الثالثة', 3),
  (4, 'الفرقة الرابعة', 4)
on conflict (id) do nothing;

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  academic_year_id smallint references public.academic_years(id),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('student', 'admin')) default 'student',
  assigned_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

create or replace function public.is_admin(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = uid and role = 'admin'
  );
$$;

-- ============================================================================
-- 2. Folders & Study Resources
-- ============================================================================

create table if not exists public.folders (
  id uuid primary key default gen_random_uuid(),
  academic_year_id smallint not null references public.academic_years(id),
  title text not null,
  code text,
  description text,
  icon text default 'book',
  sort_order integer not null default 0,
  is_archived boolean not null default false,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.folder_resources (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid not null references public.folders(id) on delete cascade,
  resource_type text not null check (resource_type in ('pdf', 'video', 'image', 'link')),
  title text not null,
  url text not null,
  storage_path text,
  description text,
  sort_order integer not null default 0,
  is_archived boolean not null default false,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 3. Exams, Versioning, Questions & Locked Question Keys
-- ============================================================================

create table if not exists public.exams (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid not null references public.folders(id) on delete cascade,
  title text not null,
  description text,
  duration_minutes integer check (duration_minutes is null or duration_minutes > 0),
  total_points numeric(6,2) not null default 10.00 check (total_points > 0),
  equal_weight boolean not null default true,
  max_attempts integer not null default 1 check (max_attempts >= 1),
  review_policy text not null default 'after_submit' check (review_policy in ('after_submit', 'after_grading', 'never')),
  is_published boolean not null default false,
  current_version_id uuid,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.exam_versions (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  version_number integer not null,
  question_ids uuid[] not null default '{}',
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (exam_id, version_number)
);

alter table public.exams
  drop constraint if exists exams_current_version_fk;
alter table public.exams
  add constraint exams_current_version_fk
  foreign key (current_version_id) references public.exam_versions(id);

create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  question_type text not null check (
    question_type in ('single_choice', 'multiple_choice', 'true_false', 'fill_blank', 'matching', 'essay')
  ),
  prompt text not null,
  code_snippet text,
  code_language text,
  math_latex text,
  image_url text,
  options jsonb, -- For single/multiple choice or matching left/right items (NO correct answers here!)
  raw_points numeric(6,2) not null default 1.00 check (raw_points > 0),
  sort_order integer not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now()
);

-- STRICTLY LOCKED TABLE: Never readable by students directly.
create table if not exists public.question_keys (
  question_id uuid primary key references public.questions(id) on delete cascade,
  correct_answer jsonb not null,
  accepted_answers jsonb,
  answer_image text,
  explanation text,
  grading_instructions text,
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- 4. Attempts, Answers & Grade Revisions
-- ============================================================================

create table if not exists public.attempts (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  exam_version_id uuid not null references public.exam_versions(id),
  user_id uuid not null references auth.users(id) on delete cascade,
  attempt_number integer not null default 1,
  question_order uuid[] not null,
  status text not null check (status in ('in_progress', 'submitted', 'graded', 'terminated')) default 'in_progress',
  started_at timestamptz not null default now(),
  ends_at timestamptz,
  submitted_at timestamptz,
  score numeric(6,2),
  max_score numeric(6,2) not null default 10.00,
  needs_manual_grading boolean not null default false,
  last_synced_at timestamptz not null default now(),
  unique (exam_id, user_id, attempt_number)
);

create table if not exists public.attempt_answers (
  attempt_id uuid not null references public.attempts(id) on delete cascade,
  question_id uuid not null references public.questions(id),
  answer_payload jsonb not null default '{}'::jsonb,
  attachment_path text, -- Private storage path for essay image (no SVG)
  client_seq integer not null default 0,
  auto_raw_score numeric(6,2),
  manual_raw_score numeric(6,2),
  weighted_score numeric(6,2),
  grader_feedback text,
  graded_by uuid references auth.users(id),
  graded_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (attempt_id, question_id)
);

create table if not exists public.grade_revisions (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.attempts(id) on delete cascade,
  question_id uuid not null references public.questions(id),
  old_score numeric(6,2),
  new_score numeric(6,2) not null,
  changed_by uuid not null references auth.users(id),
  reason text,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 5. Tickets, Notifications & SOC Audit Log
-- ============================================================================

create table if not exists public.tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject text not null,
  category text not null default 'general',
  status text not null check (status in ('open', 'replied', 'closed')) default 'open',
  related_exam_id uuid references public.exams(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  sender_id uuid not null references auth.users(id),
  body text not null,
  attachment_path text,
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  body text not null,
  link text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id),
  action text not null,
  target_type text,
  target_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 6. Enable RLS on EVERY Table
-- ============================================================================

alter table public.academic_years enable row level security;
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.folders enable row level security;
alter table public.folder_resources enable row level security;
alter table public.exams enable row level security;
alter table public.exam_versions enable row level security;
alter table public.questions enable row level security;
alter table public.question_keys enable row level security;
alter table public.attempts enable row level security;
alter table public.attempt_answers enable row level security;
alter table public.grade_revisions enable row level security;
alter table public.tickets enable row level security;
alter table public.ticket_messages enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;

-- Academic years: readable by authenticated users
create policy "academic_years_select" on public.academic_years
  for select to authenticated using (true);
create policy "academic_years_admin_all" on public.academic_years
  for all to authenticated using (public.is_admin(auth.uid()));

-- Profiles: own read/update, admin full access
create policy "profiles_select_own_or_admin" on public.profiles
  for select to authenticated using (user_id = auth.uid() or public.is_admin(auth.uid()));
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check (user_id = auth.uid());
create policy "profiles_update_own_or_admin" on public.profiles
  for update to authenticated using (user_id = auth.uid() or public.is_admin(auth.uid()));

-- User roles: student can read own role ONLY; never insert/update/delete
create policy "user_roles_select_own_or_admin" on public.user_roles
  for select to authenticated using (user_id = auth.uid() or public.is_admin(auth.uid()));
create policy "user_roles_admin_write" on public.user_roles
  for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

-- Folders & Resources: students see their academic year; admins see all
create policy "folders_select" on public.folders
  for select to authenticated using (
    public.is_admin(auth.uid())
    or (not is_archived and academic_year_id = (select academic_year_id from public.profiles where user_id = auth.uid()))
  );
create policy "folders_admin_write" on public.folders
  for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

create policy "folder_resources_select" on public.folder_resources
  for select to authenticated using (
    public.is_admin(auth.uid())
    or (not is_archived and exists (
      select 1 from public.folders f
      join public.profiles p on p.academic_year_id = f.academic_year_id
      where f.id = folder_id and p.user_id = auth.uid() and not f.is_archived
    ))
  );
create policy "folder_resources_admin_write" on public.folder_resources
  for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

-- Exams & Versions & Questions
create policy "exams_select" on public.exams
  for select to authenticated using (
    public.is_admin(auth.uid())
    or (is_published and exists (
      select 1 from public.folders f
      join public.profiles p on p.academic_year_id = f.academic_year_id
      where f.id = folder_id and p.user_id = auth.uid()
    ))
  );
create policy "exams_admin_write" on public.exams
  for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

create policy "exam_versions_select" on public.exam_versions
  for select to authenticated using (
    public.is_admin(auth.uid())
    or exists (select 1 from public.exams e where e.id = exam_id and e.is_published)
  );
create policy "exam_versions_admin_write" on public.exam_versions
  for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

create policy "questions_select" on public.questions
  for select to authenticated using (
    public.is_admin(auth.uid())
    or (archived_at is null and exists (
      select 1 from public.attempts a
      where a.exam_id = questions.exam_id and a.user_id = auth.uid()
    ))
  );
create policy "questions_admin_write" on public.questions
  for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

-- QUESTION KEYS: ADMIN ONLY! Students NEVER query this table directly.
create policy "question_keys_admin_only" on public.question_keys
  for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

-- Attempts & Answers: own read, admin full access
create policy "attempts_select_own_or_admin" on public.attempts
  for select to authenticated using (user_id = auth.uid() or public.is_admin(auth.uid()));
create policy "attempts_admin_write" on public.attempts
  for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

create policy "attempt_answers_select_own_or_admin" on public.attempt_answers
  for select to authenticated using (
    public.is_admin(auth.uid())
    or exists (select 1 from public.attempts a where a.id = attempt_id and a.user_id = auth.uid())
  );
create policy "attempt_answers_admin_write" on public.attempt_answers
  for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

-- Grade Revisions & Audit Logs: Admin only
create policy "grade_revisions_admin_only" on public.grade_revisions
  for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

create policy "audit_logs_admin_only" on public.audit_logs
  for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

-- Tickets & Messages
create policy "tickets_select_own_or_admin" on public.tickets
  for select to authenticated using (user_id = auth.uid() or public.is_admin(auth.uid()));
create policy "tickets_insert_own" on public.tickets
  for insert to authenticated with check (user_id = auth.uid());
create policy "tickets_update_admin" on public.tickets
  for update to authenticated using (public.is_admin(auth.uid()));

create policy "ticket_messages_select" on public.ticket_messages
  for select to authenticated using (
    public.is_admin(auth.uid())
    or exists (select 1 from public.tickets t where t.id = ticket_id and t.user_id = auth.uid())
  );
create policy "ticket_messages_insert" on public.ticket_messages
  for insert to authenticated with check (
    sender_id = auth.uid()
    and (public.is_admin(auth.uid()) or exists (select 1 from public.tickets t where t.id = ticket_id and t.user_id = auth.uid()))
  );

-- Notifications
create policy "notifications_own" on public.notifications
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ============================================================================
-- 7. Server-Side RPCs (Start, Save, Submit with Grace & Idempotency)
-- ============================================================================

create or replace function public.start_attempt(p_exam_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_exam public.exams%rowtype;
  v_existing public.attempts%rowtype;
  v_version public.exam_versions%rowtype;
  v_count integer;
  v_new_attempt public.attempts%rowtype;
  v_ends_at timestamptz;
begin
  if v_uid is null then
    raise exception 'Unauthorized';
  end if;

  select * into v_exam from public.exams where id = p_exam_id and is_published = true;
  if not found then
    raise exception 'Exam not found or not published';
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
  if v_count >= v_exam.max_attempts then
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

create or replace function public.save_attempt_answers(
  p_attempt_id uuid,
  p_answers jsonb,
  p_client_seq integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_attempt public.attempts%rowtype;
  v_key text;
  v_val jsonb;
begin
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

  for v_key, v_val in select * from jsonb_each(p_answers)
  loop
    insert into public.attempt_answers (attempt_id, question_id, answer_payload, client_seq, updated_at)
    values (p_attempt_id, v_key::uuid, v_val, p_client_seq, now())
    on conflict (attempt_id, question_id) do update
      set answer_payload = excluded.answer_payload,
          client_seq = excluded.client_seq,
          updated_at = now()
      where public.attempt_answers.client_seq <= excluded.client_seq;
  end loop;

  update public.attempts set last_synced_at = now() where id = p_attempt_id;

  return jsonb_build_object('ok', true, 'server_now', now(), 'accepted_seq', p_client_seq);
end;
$$;

create or replace function public.submit_attempt(
  p_attempt_id uuid,
  p_final_answers jsonb default '{}'::jsonb,
  p_client_seq integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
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
      v_raw_earned := 0;

      if found and v_ans.answer_payload is not null then
        if v_q.question_type = 'single_choice' then
          if (v_ans.answer_payload->>'optionId') = (v_key.correct_answer#>>'{}') then
            v_raw_earned := v_q.raw_points;
          end if;
        elsif v_q.question_type = 'true_false' then
          if (v_ans.answer_payload->'value') = v_key.correct_answer then
            v_raw_earned := v_q.raw_points;
          end if;
        elsif v_q.question_type = 'fill_blank' then
          if lower(trim(coalesce(v_ans.answer_payload->>'text', ''))) = lower(trim(coalesce(v_key.correct_answer#>>'{}', ''))) then
            v_raw_earned := v_q.raw_points;
          end if;
        elsif v_q.question_type = 'multiple_choice' then
          if (v_ans.answer_payload->'optionIds') @> v_key.correct_answer
             and v_key.correct_answer @> (v_ans.answer_payload->'optionIds') then
            v_raw_earned := v_q.raw_points;
          end if;
        elsif v_q.question_type = 'matching' then
          if (v_ans.answer_payload->'pairs') = v_key.correct_answer then
            v_raw_earned := v_q.raw_points;
          end if;
        end if;
      end if;

      v_weighted := round((v_raw_earned / v_q.raw_points) * v_weight, 2);
      v_total_score := v_total_score + v_weighted;

      insert into public.attempt_answers (attempt_id, question_id, answer_payload, auto_raw_score, weighted_score)
      values (p_attempt_id, v_q.id, coalesce(v_ans.answer_payload, '{}'::jsonb), v_raw_earned, v_weighted)
      on conflict (attempt_id, question_id) do update
        set auto_raw_score = excluded.auto_raw_score,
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
set search_path = public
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
  if not public.is_admin(v_uid) then
    raise exception 'Forbidden: admin role required';
  end if;

  select * into v_attempt from public.attempts where id = p_attempt_id for update;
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

create or replace function public.reply_to_ticket(
  p_ticket_id uuid,
  p_body text,
  p_new_status text default 'replied'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_ticket public.tickets%rowtype;
  v_is_adm boolean := public.is_admin(v_uid);
begin
  select * into v_ticket from public.tickets where id = p_ticket_id;
  if not found then
    raise exception 'Ticket not found';
  end if;
  if not v_is_adm and v_ticket.user_id <> v_uid then
    raise exception 'Forbidden';
  end if;

  insert into public.ticket_messages (ticket_id, sender_id, body)
  values (p_ticket_id, v_uid, p_body);

  if v_is_adm then
    update public.tickets
    set status = coalesce(p_new_status, 'replied'), updated_at = now()
    where id = p_ticket_id;

    insert into public.notifications (user_id, title, body, link)
    values (v_ticket.user_id, 'تم الرد على شكواك', 'تم إضافة رد جديد على تذكرتك: ' || v_ticket.subject, '/tickets');
  else
    update public.tickets set updated_at = now() where id = p_ticket_id;
  end if;

  return jsonb_build_object('ok', true);
end;
$$;
