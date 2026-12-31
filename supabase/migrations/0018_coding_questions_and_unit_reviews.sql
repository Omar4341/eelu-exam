-- ============================================================================
-- Migration 0018: Ungraded Coding Questions ('coding') + Per-Chapter Quick Reviews
-- Scope:
--   1. Allow question_type = 'coding' (raw_points = 0) and exams.total_points >= 0
--   2. Add unit_reviews jsonb column to public.exam_study_guides for in-exam
--      per-chapter quick reviews before entering each unitTag section
--   3. Extend validate_answer_payload to validate { "type": "coding", "code": "..." }
--   4. Update lock_and_check_answer: for 'coding', return model solution + explanation
--      immediately (even on empty code) WITHOUT locking the answer so students can
--      freely continue editing their code
--   5. Update submit_attempt, grade_essay_answer, apply_ai_essay_grades to exclude
--      'coding' questions from graded points & manual grading (supports 100% coding
--      practice exams with max_score = 0 as well as mixed exams)
--   6. Update admin_append_exam_questions, admin_archive_question, admin_update_question
--      to support 'coding' questions cleanly
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Relax CHECK constraints on public.questions and public.exams
-- ----------------------------------------------------------------------------
do $$
declare
  v_con record;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.questions'::regclass
      and contype = 'c'
      and (
        pg_get_constraintdef(oid) ilike '%question_type%'
        or pg_get_constraintdef(oid) ilike '%raw_points%'
      )
  loop
    execute format('alter table public.questions drop constraint if exists %I', v_con.conname);
  end loop;

  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.exams'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%total_points%'
  loop
    execute format('alter table public.exams drop constraint if exists %I', v_con.conname);
  end loop;
end
$$;

alter table public.questions
  add constraint questions_question_type_check
  check (question_type in (
    'single_choice', 'multiple_choice', 'true_false', 'fill_blank', 'matching', 'essay', 'coding'
  ));

alter table public.questions
  add constraint questions_raw_points_check
  check (
    (question_type = 'coding' and raw_points >= 0)
    or (question_type <> 'coding' and raw_points > 0)
  );

alter table public.exams
  add constraint exams_total_points_check
  check (total_points >= 0);

-- ----------------------------------------------------------------------------
-- 2. Add per-chapter quick reviews (unit_reviews) on public.exam_study_guides
-- ----------------------------------------------------------------------------
alter table public.exam_study_guides
  add column if not exists unit_reviews jsonb not null default '[]'::jsonb;

alter table public.exam_study_guides
  drop constraint if exists exam_study_guides_unit_reviews_array;

alter table public.exam_study_guides
  add constraint exam_study_guides_unit_reviews_array
  check (jsonb_typeof(unit_reviews) = 'array');

-- ----------------------------------------------------------------------------
-- 3. Extend validate_answer_payload with 'coding' support
-- ----------------------------------------------------------------------------
create or replace function public.validate_answer_payload(
  p_qtype text,
  p_options jsonb,
  p_matching_left jsonb,
  p_matching_right jsonb,
  p_payload jsonb,
  p_require_answered boolean default false
)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_type text;
  v_opt text;
  v_elem jsonb;
  v_pair_key text;
  v_pair_val jsonb;
  v_pair_count integer := 0;
  v_answered_pairs integer := 0;
  v_att_url text;
begin
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Invalid answer payload: JSON object required'
      using errcode = '22023';
  end if;

  v_type := p_payload->>'type';
  if v_type is distinct from p_qtype then
    raise exception 'Answer payload type mismatch: expected %, got %', p_qtype, coalesce(v_type, 'null')
      using errcode = '22023';
  end if;

  if p_qtype = 'single_choice' then
    if not (p_payload ? 'optionId') then
      raise exception 'Missing optionId for single_choice answer'
        using errcode = '22023';
    end if;

    if jsonb_typeof(p_payload->'optionId') = 'null' then
      if p_require_answered then
        raise exception 'An optionId is required for single_choice answer'
          using errcode = '22023';
      end if;
      return;
    end if;

    if jsonb_typeof(p_payload->'optionId') <> 'string' then
      raise exception 'optionId must be a string or null'
        using errcode = '22023';
    end if;

    v_opt := p_payload->>'optionId';
    if length(v_opt) < 1 or length(v_opt) > 256 then
      raise exception 'Invalid optionId length'
        using errcode = '22023';
    end if;

    if p_options is not null
       and jsonb_typeof(p_options) = 'array'
       and jsonb_array_length(p_options) > 0 then
      if not exists (
        select 1
        from jsonb_array_elements(p_options) as opt
        where opt->>'id' = v_opt
      ) then
        raise exception 'Invalid optionId: not in question options'
          using errcode = '22023';
      end if;
    end if;

  elsif p_qtype = 'multiple_choice' then
    if jsonb_typeof(p_payload->'optionIds') <> 'array' then
      raise exception 'optionIds must be a JSON array for multiple_choice'
        using errcode = '22023';
    end if;

    if jsonb_array_length(p_payload->'optionIds') > 256 then
      raise exception 'Too many optionIds in multiple_choice answer'
        using errcode = '22023';
    end if;

    if p_require_answered and jsonb_array_length(p_payload->'optionIds') = 0 then
      raise exception 'At least one optionId is required for multiple_choice'
        using errcode = '22023';
    end if;

    for v_elem in select * from jsonb_array_elements(p_payload->'optionIds')
    loop
      if jsonb_typeof(v_elem) <> 'string' then
        raise exception 'Each multiple_choice optionId must be a string'
          using errcode = '22023';
      end if;
      v_opt := v_elem #>> '{}';
      if length(v_opt) < 1 or length(v_opt) > 256 then
        raise exception 'Invalid optionId length in multiple_choice'
          using errcode = '22023';
      end if;
      if p_options is not null
         and jsonb_typeof(p_options) = 'array'
         and jsonb_array_length(p_options) > 0 then
        if not exists (
          select 1
          from jsonb_array_elements(p_options) as opt
          where opt->>'id' = v_opt
        ) then
          raise exception 'Invalid optionId in multiple_choice: not in question options'
            using errcode = '22023';
        end if;
      end if;
    end loop;

  elsif p_qtype = 'true_false' then
    if not (p_payload ? 'value') then
      raise exception 'Missing value for true_false answer'
        using errcode = '22023';
    end if;

    if jsonb_typeof(p_payload->'value') = 'null' then
      if p_require_answered then
        raise exception 'Boolean value is required for true_false answer'
          using errcode = '22023';
      end if;
      return;
    end if;

    if jsonb_typeof(p_payload->'value') <> 'boolean' then
      raise exception 'true_false value must be a boolean or null'
        using errcode = '22023';
    end if;

  elsif p_qtype = 'fill_blank' then
    if jsonb_typeof(p_payload->'text') <> 'string' then
      raise exception 'fill_blank text must be a string'
        using errcode = '22023';
    end if;

    if length(p_payload->>'text') > 8192 then
      raise exception 'fill_blank text exceeds maximum length'
        using errcode = '22023';
    end if;

    if p_require_answered and length(trim(p_payload->>'text')) = 0 then
      raise exception 'Non-empty text is required for fill_blank answer'
        using errcode = '22023';
    end if;

  elsif p_qtype = 'matching' then
    if jsonb_typeof(p_payload->'pairs') <> 'object' then
      raise exception 'matching pairs must be a JSON object'
        using errcode = '22023';
    end if;

    for v_pair_key, v_pair_val in select * from jsonb_each(p_payload->'pairs')
    loop
      v_pair_count := v_pair_count + 1;
      if v_pair_count > 256 then
        raise exception 'Too many matching pairs'
          using errcode = '22023';
      end if;
      if length(v_pair_key) < 1 or length(v_pair_key) > 256 then
        raise exception 'Invalid matching left key'
          using errcode = '22023';
      end if;
      if jsonb_typeof(v_pair_val) <> 'string' then
        raise exception 'Matching pair value must be a string'
          using errcode = '22023';
      end if;
      v_opt := v_pair_val #>> '{}';
      if length(v_opt) > 256 then
        raise exception 'Invalid matching right value length'
          using errcode = '22023';
      end if;

      if p_matching_left is not null
         and jsonb_typeof(p_matching_left) = 'array'
         and jsonb_array_length(p_matching_left) > 0 then
        if not exists (
          select 1
          from jsonb_array_elements(p_matching_left) as item
          where item->>'id' = v_pair_key
        ) then
          raise exception 'Invalid matching left key: not in question items'
            using errcode = '22023';
        end if;
      end if;

      if length(v_opt) > 0 then
        v_answered_pairs := v_answered_pairs + 1;
        if p_matching_right is not null
           and jsonb_typeof(p_matching_right) = 'array'
           and jsonb_array_length(p_matching_right) > 0 then
          if not exists (
            select 1
            from jsonb_array_elements(p_matching_right) as item
            where item->>'id' = v_opt
          ) then
            raise exception 'Invalid matching right value: not in question items'
              using errcode = '22023';
          end if;
        end if;
      end if;
    end loop;

    if p_require_answered and v_answered_pairs = 0 then
      raise exception 'At least one matching pair is required'
        using errcode = '22023';
    end if;

  elsif p_qtype = 'essay' then
    if jsonb_typeof(p_payload->'text') <> 'string' then
      raise exception 'essay text must be a string'
        using errcode = '22023';
    end if;
    if length(p_payload->>'text') > 50000 then
      raise exception 'essay text exceeds maximum length'
        using errcode = '22023';
    end if;
    if (p_payload ? 'attachmentDataUrl') and jsonb_typeof(p_payload->'attachmentDataUrl') <> 'null' then
      if jsonb_typeof(p_payload->'attachmentDataUrl') <> 'string' then
        raise exception 'essay attachmentDataUrl must be a string'
          using errcode = '22023';
      end if;
      v_att_url := p_payload->>'attachmentDataUrl';
      if length(v_att_url) > 2048 or lower(v_att_url) ~ '^\s*(javascript:|data:text/html|data:image/svg)' then
        raise exception 'Invalid essay attachment reference'
          using errcode = '22023';
      end if;
    end if;
    if (p_payload ? 'attachmentName') and jsonb_typeof(p_payload->'attachmentName') <> 'null' then
      if jsonb_typeof(p_payload->'attachmentName') <> 'string'
         or length(p_payload->>'attachmentName') > 256 then
        raise exception 'Invalid essay attachmentName'
          using errcode = '22023';
      end if;
    end if;

  elsif p_qtype = 'coding' then
    if jsonb_typeof(p_payload->'code') <> 'string' then
      raise exception 'coding code must be a string'
        using errcode = '22023';
    end if;
    if length(p_payload->>'code') > 30000 then
      raise exception 'coding code exceeds maximum length'
        using errcode = '22023';
    end if;

  else
    raise exception 'Unsupported question type: %', coalesce(p_qtype, 'null')
      using errcode = '22023';
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. Update lock_and_check_answer: unlocked instant model-solution reveal for 'coding'
-- ----------------------------------------------------------------------------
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

  select * into v_existing
  from public.attempt_answers
  where attempt_id = p_attempt_id and question_id = p_question_id
  for update;

  -- Ungraded coding practice: reveal model answer & explanation immediately WITHOUT locking
  if v_q.question_type = 'coding' then
    perform public.validate_answer_payload(
      v_q.question_type,
      v_q.options,
      v_q.matching_left,
      v_q.matching_right,
      p_payload,
      false
    );

    select * into v_key from public.question_keys where question_id = p_question_id;
    v_feedback := jsonb_build_object(
      'isCorrect', true,
      'correctAnswer', v_key.correct_answer,
      'explanation', v_key.explanation
    );

    insert into public.attempt_answers (
      attempt_id, question_id, answer_payload, client_seq, locked,
      auto_raw_score, weighted_score, instant_feedback, updated_at
    ) values (
      p_attempt_id, p_question_id, p_payload, greatest(p_client_seq, 1), false,
      0, 0, v_feedback, now()
    )
    on conflict (attempt_id, question_id) do update
      set answer_payload = excluded.answer_payload,
          client_seq = greatest(public.attempt_answers.client_seq, excluded.client_seq),
          locked = false,
          auto_raw_score = 0,
          weighted_score = 0,
          instant_feedback = excluded.instant_feedback,
          updated_at = now();

    update public.attempts set last_synced_at = now() where id = p_attempt_id;

    return jsonb_build_object(
      'ok', true,
      'locked', false,
      'already_locked', false,
      'feedback', v_feedback
    );
  end if;

  if found and v_existing.locked = true then
    return jsonb_build_object(
      'ok', true,
      'locked', true,
      'already_locked', true,
      'feedback', v_existing.instant_feedback
    );
  end if;

  -- Strictly validate payload shape & option allowlist BEFORE locking (I4)
  perform public.validate_answer_payload(
    v_q.question_type,
    v_q.options,
    v_q.matching_left,
    v_q.matching_right,
    p_payload,
    true
  );

  insert into public.attempt_answers (
    attempt_id, question_id, answer_payload, client_seq, locked, updated_at
  ) values (
    p_attempt_id, p_question_id, p_payload, greatest(p_client_seq, 1), true, now()
  )
  on conflict (attempt_id, question_id) do update
    set answer_payload = excluded.answer_payload,
        client_seq = greatest(public.attempt_answers.client_seq + 1, excluded.client_seq),
        locked = true,
        updated_at = now()
    where public.attempt_answers.locked = false;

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

-- ----------------------------------------------------------------------------
-- 5. Update submit_attempt: exclude 'coding' from graded points & handle 0-point exams
-- ----------------------------------------------------------------------------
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
  v_graded_count integer;
  v_effective_max numeric(6,2);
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

  select * into v_attempt
  from public.attempts
  where id = p_attempt_id and user_id = v_uid
  for update;

  if not found then
    raise exception 'Attempt not found';
  end if;

  if v_attempt.status in ('submitted', 'graded') then
    return jsonb_build_object(
      'attempt_id', v_attempt.id,
      'status', v_attempt.status,
      'score', v_attempt.score,
      'max_score', v_attempt.max_score,
      'needs_manual_grading', v_attempt.needs_manual_grading,
      'submitted_at', v_attempt.submitted_at,
      'already_submitted', true
    );
  end if;

  if v_attempt.status = 'terminated' then
    raise exception 'Attempt was terminated by admin';
  end if;

  if v_attempt.status <> 'in_progress' then
    raise exception 'Attempt is already closed';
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

  select
    count(*) filter (where question_type <> 'coding'),
    coalesce(sum(raw_points) filter (where question_type <> 'coding'), 0)
    into v_graded_count, v_total_raw
  from public.questions
  where id = any(v_attempt.question_order);

  v_effective_max := case when v_graded_count = 0 then 0 else v_exam.total_points end;
  v_equal_share := case when v_graded_count > 0 then v_effective_max / v_graded_count else 0 end;

  for v_q in
    select * from public.questions where id = any(v_attempt.question_order)
  loop
    select * into v_ans
    from public.attempt_answers
    where attempt_id = p_attempt_id and question_id = v_q.id
    for update;

    if v_q.question_type = 'coding' then
      -- Ungraded practice coding question: save final code and lock on submit, 0 points
      insert into public.attempt_answers (
        attempt_id, question_id, answer_payload, locked, auto_raw_score, weighted_score, updated_at
      ) values (
        p_attempt_id,
        v_q.id,
        coalesce(v_ans.answer_payload, jsonb_build_object('type', 'coding', 'code', '')),
        true,
        0,
        0,
        now()
      )
      on conflict (attempt_id, question_id) do update
        set locked = true,
            auto_raw_score = 0,
            weighted_score = 0,
            updated_at = now();

    elsif v_q.question_type = 'essay' then
      v_needs_manual := true;
      insert into public.attempt_answers (attempt_id, question_id, answer_payload, locked, updated_at)
      values (
        p_attempt_id,
        v_q.id,
        coalesce(v_ans.answer_payload, jsonb_build_object('type', 'essay', 'text', '')),
        true,
        now()
      )
      on conflict (attempt_id, question_id) do update
        set locked = true,
            updated_at = now();

    else
      v_weight := case
        when v_exam.equal_weight then v_equal_share
        when v_total_raw > 0 then (v_q.raw_points / v_total_raw) * v_effective_max
        else 0
      end;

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

      v_weighted := case
        when v_q.raw_points > 0 then round((v_raw_earned / v_q.raw_points) * v_weight, 2)
        else 0
      end;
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
      max_score = v_effective_max,
      needs_manual_grading = v_needs_manual
  where id = p_attempt_id
    and status = 'in_progress'
  returning * into v_attempt;

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (v_uid, 'ATTEMPT_SUBMITTED', 'attempt', p_attempt_id::text, jsonb_build_object('score', v_attempt.score));

  return jsonb_build_object(
    'attempt_id', v_attempt.id,
    'status', v_attempt.status,
    'score', v_attempt.score,
    'max_score', v_attempt.max_score,
    'needs_manual_grading', v_attempt.needs_manual_grading,
    'submitted_at', v_attempt.submitted_at,
    'already_submitted', false
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 6. Update essay grading RPCs to exclude 'coding' questions from denominators
-- ----------------------------------------------------------------------------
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
  v_graded_count integer;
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
  select
    greatest(1, count(*) filter (where question_type <> 'coding')),
    greatest(1, coalesce(sum(raw_points) filter (where question_type <> 'coding'), 1))
    into v_graded_count, v_total_raw
  from public.questions where id = any(v_attempt.question_order);

  v_weight := case
    when v_exam.equal_weight then (v_attempt.max_score / v_graded_count)
    else (v_q.raw_points / v_total_raw) * v_attempt.max_score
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

create or replace function public.apply_ai_essay_grades(
  p_attempt_id uuid,
  p_grades jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attempt public.attempts%rowtype;
  v_exam public.exams%rowtype;
  v_q public.questions%rowtype;
  v_ans public.attempt_answers%rowtype;
  v_item jsonb;
  v_qid uuid;
  v_raw_score numeric(6,2);
  v_clamped numeric(6,2);
  v_feedback text;
  v_graded_count integer;
  v_total_raw numeric(8,4);
  v_weight numeric(8,4);
  v_weighted numeric(6,2);
  v_new_total numeric(6,2);
  v_still_pending boolean;
  v_graded_essays integer := 0;
begin
  if p_attempt_id is null or jsonb_typeof(p_grades) is distinct from 'array' then
    raise exception 'Invalid AI grading payload' using errcode = '22023';
  end if;

  select * into v_attempt from public.attempts where id = p_attempt_id for update;
  if not found then
    raise exception 'Attempt not found' using errcode = '22023';
  end if;

  if v_attempt.status <> 'submitted' then
    return jsonb_build_object(
      'ok', true,
      'graded_count', 0,
      'score', v_attempt.score,
      'max_score', v_attempt.max_score,
      'status', v_attempt.status,
      'needs_manual_grading', v_attempt.needs_manual_grading
    );
  end if;

  select * into v_exam from public.exams where id = v_attempt.exam_id;
  select
    greatest(1, count(*) filter (where question_type <> 'coding')),
    greatest(1, coalesce(sum(raw_points) filter (where question_type <> 'coding'), 1))
    into v_graded_count, v_total_raw
  from public.questions
  where id = any(v_attempt.question_order);

  for v_item in select * from jsonb_array_elements(p_grades)
  loop
    if jsonb_typeof(v_item) <> 'object' then
      continue;
    end if;

    begin
      v_qid := (v_item->>'question_id')::uuid;
    exception when others then
      continue;
    end;

    if not (v_qid = any(v_attempt.question_order)) then
      continue;
    end if;

    select * into v_q
    from public.questions
    where id = v_qid
      and question_type = 'essay'
      and ai_grading_enabled = true;
    if not found then
      continue;
    end if;

    select * into v_ans
    from public.attempt_answers
    where attempt_id = p_attempt_id and question_id = v_qid
    for update;

    if found and v_ans.manual_raw_score is not null then
      continue;
    end if;

    v_raw_score := coalesce((v_item->>'raw_score')::numeric, 0);
    v_clamped := round(greatest(0, least(v_q.raw_points, v_raw_score)), 2);
    v_feedback := left(coalesce(nullif(btrim(v_item->>'feedback'), ''), 'تم التصحيح تلقائياً بالذكاء الاصطناعي.'), 1500);

    v_weight := case
      when v_exam.equal_weight then (v_attempt.max_score / v_graded_count)
      else (v_q.raw_points / v_total_raw) * v_attempt.max_score
    end;
    v_weighted := round((v_clamped / v_q.raw_points) * v_weight, 2);

    insert into public.attempt_answers (
      attempt_id, question_id, answer_payload, locked,
      manual_raw_score, weighted_score, grader_feedback, graded_by, graded_at, updated_at
    ) values (
      p_attempt_id,
      v_qid,
      coalesce(v_ans.answer_payload, jsonb_build_object('type', 'essay', 'text', '')),
      true,
      v_clamped,
      v_weighted,
      v_feedback,
      null,
      now(),
      now()
    )
    on conflict (attempt_id, question_id) do update
      set manual_raw_score = excluded.manual_raw_score,
          weighted_score = excluded.weighted_score,
          grader_feedback = excluded.grader_feedback,
          graded_by = null,
          graded_at = excluded.graded_at,
          updated_at = now()
      where public.attempt_answers.manual_raw_score is null;

    v_graded_essays := v_graded_essays + 1;
  end loop;

  select coalesce(sum(weighted_score), 0) into v_new_total
  from public.attempt_answers
  where attempt_id = p_attempt_id;

  select exists (
    select 1
    from public.questions q
    left join public.attempt_answers aa
      on aa.attempt_id = p_attempt_id and aa.question_id = q.id
    where q.id = any(v_attempt.question_order)
      and q.question_type = 'essay'
      and aa.manual_raw_score is null
  ) into v_still_pending;

  update public.attempts
  set score = round(v_new_total, 2),
      needs_manual_grading = v_still_pending,
      status = case when v_still_pending then 'submitted' else 'graded' end
  where id = p_attempt_id;

  if v_graded_essays > 0 then
    insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
    values (
      v_attempt.user_id,
      'AI_ESSAY_GRADED',
      'attempt',
      p_attempt_id::text,
      jsonb_build_object('graded_count', v_graded_essays, 'score', round(v_new_total, 2))
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'graded_count', v_graded_essays,
    'score', round(v_new_total, 2),
    'max_score', v_attempt.max_score,
    'status', case when v_still_pending then 'submitted' else 'graded' end,
    'needs_manual_grading', v_still_pending
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 7. Update Admin Question Write RPCs to allow 'coding' (raw_points = 0)
-- ----------------------------------------------------------------------------
create or replace function public.admin_append_exam_questions(
  p_actor_id uuid,
  p_exam_id uuid,
  p_base_version_id uuid,
  p_version_id uuid,
  p_items jsonb
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_current_id uuid;
  v_equal_weight boolean;
  v_total_points numeric(6,2);
  v_base public.exam_versions%rowtype;
  v_version public.exam_versions%rowtype;
  v_new_ids uuid[];
  v_last_sort integer;
  v_batch_size integer;
  v_written integer;
begin
  if public.is_verified_admin() is not true or auth.uid() is distinct from p_actor_id then
    raise exception 'Verified administrator required' using errcode = '42501';
  end if;
  if p_version_id is null or jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'Invalid question batch' using errcode = '22023';
  end if;

  select * into v_version from public.exam_versions
  where id = p_version_id and exam_id = p_exam_id and created_by = auth.uid();
  if found then
    select total_points into v_total_points from public.exams where id = p_exam_id;
    return (to_jsonb(v_version) - 'created_by')
      || jsonb_build_object('idempotent', true, 'total_points', v_total_points);
  end if;

  v_batch_size := jsonb_array_length(p_items);
  if v_batch_size not between 1 and 1500 or exists (
    select 1 from jsonb_array_elements(p_items) as x(item)
    where jsonb_typeof(item->'id') is distinct from 'string'
       or jsonb_typeof(item->'prompt') is distinct from 'string' or btrim(item->>'prompt') = ''
       or (
         (item->>'question_type' = 'coding' and coalesce((item->>'raw_points')::numeric, 0) < 0)
         or (item->>'question_type' <> 'coding' and coalesce((item->>'raw_points')::numeric, 0) <= 0)
       )
       or jsonb_typeof(item->'key') is distinct from 'object'
       or not ((item->'key') ? 'correct_answer')
       or (item->>'question_type' not in ('essay', 'coding') and item->'key'->'correct_answer' = 'null'::jsonb)
  ) then
    raise exception 'Invalid question or answer key' using errcode = '22023';
  end if;

  select current_version_id, equal_weight, total_points
    into v_current_id, v_equal_weight, v_total_points
  from public.exams where id = p_exam_id for update;
  if not found or v_current_id is null or v_current_id is distinct from p_base_version_id then
    raise exception 'Exam version changed' using errcode = 'PT409';
  end if;
  select * into v_base from public.exam_versions
  where id = v_current_id and exam_id = p_exam_id for update;
  if not found then
    raise exception 'Exam version unavailable' using errcode = 'PT409';
  end if;

  select coalesce(max(sort_order), 0) into v_last_sort from public.questions
  where exam_id = p_exam_id and archived_at is null;
  select array_agg((item->>'id')::uuid order by ord) into v_new_ids
  from jsonb_array_elements(p_items) with ordinality as x(item, ord);

  insert into public.questions (
    id, exam_id, question_type, prompt, code_snippet, code_language, math_latex, image_url,
    options, matching_left, matching_right, raw_points, unit_tag, sort_order, ai_grading_enabled
  )
  select (item->>'id')::uuid, p_exam_id, item->>'question_type', btrim(item->>'prompt'),
         item->>'code_snippet', item->>'code_language', item->>'math_latex', item->>'image_url',
         nullif(item->'options', 'null'::jsonb), nullif(item->'matching_left', 'null'::jsonb),
         nullif(item->'matching_right', 'null'::jsonb),
         case when item->>'question_type' = 'coding' then 0 else (item->>'raw_points')::numeric end,
         item->>'unit_tag', v_last_sort + ord::integer,
         (item->>'question_type' = 'essay' and coalesce((item->>'ai_grading_enabled')::boolean, false))
  from jsonb_array_elements(p_items) with ordinality as x(item, ord);
  get diagnostics v_written = row_count;
  if v_written <> v_batch_size then raise exception 'Incomplete question batch'; end if;

  insert into public.question_keys (
    question_id, correct_answer, accepted_answers, answer_image, explanation, grading_instructions
  )
  select (item->>'id')::uuid, nullif(item->'key'->'correct_answer', 'null'::jsonb),
         nullif(item->'key'->'accepted_answers', 'null'::jsonb), item->'key'->>'answer_image',
         item->'key'->>'explanation', item->'key'->>'grading_instructions'
  from jsonb_array_elements(p_items) as x(item);
  get diagnostics v_written = row_count;
  if v_written <> v_batch_size then raise exception 'Incomplete answer key batch'; end if;

  insert into public.exam_versions (id, exam_id, version_number, question_ids, created_by)
  values (p_version_id, p_exam_id, v_base.version_number + 1, v_base.question_ids || v_new_ids, auth.uid())
  returning * into v_version;

  if not v_equal_weight then
    select coalesce(sum(raw_points) filter (where question_type <> 'coding'), 0) into v_total_points
    from public.questions
    where exam_id = p_exam_id and archived_at is null;
  end if;

  update public.exams
  set current_version_id = p_version_id,
      total_points = v_total_points,
      updated_at = now()
  where id = p_exam_id and current_version_id = p_base_version_id;
  if not found then
    raise exception 'Exam version changed' using errcode = 'PT409';
  end if;

  return (to_jsonb(v_version) - 'created_by')
    || jsonb_build_object('first_sort_order', v_last_sort + 1, 'total_points', v_total_points);
end;
$$;

create or replace function public.admin_archive_question(
  p_actor_id uuid,
  p_exam_id uuid,
  p_question_id uuid,
  p_base_version_id uuid,
  p_version_id uuid,
  p_archived_at timestamptz default now()
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_current_id uuid;
  v_equal_weight boolean;
  v_total_points numeric(6,2);
  v_base public.exam_versions%rowtype;
  v_version public.exam_versions%rowtype;
  v_next_ids uuid[];
begin
  if public.is_verified_admin() is not true or auth.uid() is distinct from p_actor_id then
    raise exception 'Verified administrator required' using errcode = '42501';
  end if;
  if p_exam_id is null or p_question_id is null or p_version_id is null then
    raise exception 'Invalid archive request' using errcode = '22023';
  end if;

  select current_version_id, equal_weight, total_points
    into v_current_id, v_equal_weight, v_total_points
  from public.exams where id = p_exam_id for update;
  if not found or v_current_id is null or v_current_id is distinct from p_base_version_id then
    raise exception 'Exam version changed' using errcode = 'PT409';
  end if;
  select * into v_base from public.exam_versions
  where id = v_current_id and exam_id = p_exam_id for update;
  if not found then
    raise exception 'Exam version unavailable' using errcode = 'PT409';
  end if;

  update public.questions
  set archived_at = coalesce(p_archived_at, now())
  where id = p_question_id and exam_id = p_exam_id and archived_at is null;
  if not found then
    raise exception 'Question not found or already archived' using errcode = '22023';
  end if;

  v_next_ids := array_remove(v_base.question_ids, p_question_id);

  insert into public.exam_versions (id, exam_id, version_number, question_ids, created_by)
  values (p_version_id, p_exam_id, v_base.version_number + 1, v_next_ids, auth.uid())
  returning * into v_version;

  if not v_equal_weight then
    select coalesce(sum(raw_points) filter (where question_type <> 'coding'), 0) into v_total_points
    from public.questions
    where exam_id = p_exam_id and archived_at is null;
  end if;

  update public.exams
  set current_version_id = p_version_id,
      total_points = v_total_points,
      updated_at = now()
  where id = p_exam_id and current_version_id = p_base_version_id;
  if not found then
    raise exception 'Exam version changed' using errcode = 'PT409';
  end if;

  return (to_jsonb(v_version) - 'created_by')
    || jsonb_build_object('total_points', v_total_points);
end;
$$;

create or replace function public.admin_update_question(
  p_actor_id uuid,
  p_exam_id uuid,
  p_question_id uuid,
  p_question jsonb,
  p_key jsonb
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_equal_weight boolean;
  v_total_points numeric(6,2);
  v_qtype text;
  v_raw_points numeric(6,2);
begin
  if public.is_verified_admin() is not true or auth.uid() is distinct from p_actor_id then
    raise exception 'Verified administrator required' using errcode = '42501';
  end if;

  if p_exam_id is null or p_question_id is null
     or jsonb_typeof(p_question) is distinct from 'object'
     or jsonb_typeof(p_key) is distinct from 'object' then
    raise exception 'Invalid question update payload' using errcode = '22023';
  end if;

  v_qtype := p_question->>'question_type';
  if v_qtype not in ('single_choice', 'multiple_choice', 'true_false', 'fill_blank', 'matching', 'essay', 'coding') then
    raise exception 'Invalid question type' using errcode = '22023';
  end if;

  if jsonb_typeof(p_question->'prompt') is distinct from 'string'
     or btrim(p_question->>'prompt') = '' then
    raise exception 'Question prompt is required' using errcode = '22023';
  end if;

  if v_qtype = 'coding' then
    v_raw_points := 0;
  else
    v_raw_points := coalesce((p_question->>'raw_points')::numeric, 0);
    if v_raw_points <= 0 then
      raise exception 'Question raw_points must be positive' using errcode = '22023';
    end if;
  end if;

  if not (p_key ? 'correct_answer')
     or (v_qtype not in ('essay', 'coding') and p_key->'correct_answer' = 'null'::jsonb) then
    raise exception 'Answer key correct_answer is required for objective questions' using errcode = '22023';
  end if;

  select equal_weight, total_points
    into v_equal_weight, v_total_points
  from public.exams where id = p_exam_id for update;
  if not found then
    raise exception 'Exam not found' using errcode = '22023';
  end if;

  update public.questions
  set question_type = v_qtype,
      prompt = btrim(p_question->>'prompt'),
      code_snippet = p_question->>'code_snippet',
      code_language = p_question->>'code_language',
      math_latex = p_question->>'math_latex',
      image_url = p_question->>'image_url',
      options = nullif(p_question->'options', 'null'::jsonb),
      matching_left = nullif(p_question->'matching_left', 'null'::jsonb),
      matching_right = nullif(p_question->'matching_right', 'null'::jsonb),
      raw_points = v_raw_points,
      unit_tag = p_question->>'unit_tag',
      ai_grading_enabled = (v_qtype = 'essay' and coalesce((p_question->>'ai_grading_enabled')::boolean, false))
  where id = p_question_id
    and exam_id = p_exam_id
    and archived_at is null;

  if not found then
    raise exception 'Question not found or already archived' using errcode = '22023';
  end if;

  insert into public.question_keys (
    question_id, correct_answer, accepted_answers, answer_image, explanation, grading_instructions
  ) values (
    p_question_id,
    nullif(p_key->'correct_answer', 'null'::jsonb),
    nullif(p_key->'accepted_answers', 'null'::jsonb),
    p_key->>'answer_image',
    p_key->>'explanation',
    p_key->>'grading_instructions'
  )
  on conflict (question_id) do update
    set correct_answer = excluded.correct_answer,
        accepted_answers = excluded.accepted_answers,
        answer_image = excluded.answer_image,
        explanation = excluded.explanation,
        grading_instructions = excluded.grading_instructions;

  if not v_equal_weight then
    select coalesce(sum(raw_points) filter (where question_type <> 'coding'), 0) into v_total_points
    from public.questions
    where exam_id = p_exam_id and archived_at is null;
  end if;

  update public.exams
  set total_points = v_total_points,
      updated_at = now()
  where id = p_exam_id;

  return jsonb_build_object(
    'ok', true,
    'question_id', p_question_id,
    'total_points', v_total_points
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 8. Explicit Function Execute Grants
-- ----------------------------------------------------------------------------
revoke all on function public.validate_answer_payload(text, jsonb, jsonb, jsonb, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.validate_answer_payload(text, jsonb, jsonb, jsonb, jsonb, boolean) to authenticated, service_role;

revoke all on function public.lock_and_check_answer(uuid, uuid, jsonb, integer) from public, anon;
grant execute on function public.lock_and_check_answer(uuid, uuid, jsonb, integer) to authenticated;

revoke all on function public.submit_attempt(uuid, jsonb, integer) from public, anon;
grant execute on function public.submit_attempt(uuid, jsonb, integer) to authenticated;

revoke all on function public.grade_essay_answer(uuid, uuid, numeric, text, text) from public, anon;
grant execute on function public.grade_essay_answer(uuid, uuid, numeric, text, text) to authenticated;

revoke all on function public.apply_ai_essay_grades(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.apply_ai_essay_grades(uuid, jsonb) to service_role;

revoke all on function public.admin_append_exam_questions(uuid, uuid, uuid, uuid, jsonb) from public, anon;
grant execute on function public.admin_append_exam_questions(uuid, uuid, uuid, uuid, jsonb) to authenticated;

revoke all on function public.admin_archive_question(uuid, uuid, uuid, uuid, uuid, timestamptz) from public, anon;
grant execute on function public.admin_archive_question(uuid, uuid, uuid, uuid, uuid, timestamptz) to authenticated;

revoke all on function public.admin_update_question(uuid, uuid, uuid, jsonb, jsonb) from public, anon;
grant execute on function public.admin_update_question(uuid, uuid, uuid, jsonb, jsonb) to authenticated;
