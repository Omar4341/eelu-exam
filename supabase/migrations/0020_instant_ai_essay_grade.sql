-- ============================================================================
-- Migration 0020: Instant In-Exam AI Essay Grading
-- Scope:
--   1. Add `service_role`-only RPC `public.apply_instant_ai_essay_grade(...)`
--      so the Cloudflare Worker can grade a single AI-enabled essay question
--      LIVE during an `in_progress` attempt when `exams.allow_instant_check = true`,
--      lock the answer idempotently, store `manual_raw_score`, `weighted_score`,
--      `grader_feedback`, and `instant_feedback` (score, maxPoints, aiFeedback,
--      model answer, lecture explanation).
--   2. Update `public.submit_attempt(...)` so essays ALREADY graded during the
--      attempt (`manual_raw_score IS NOT NULL`) contribute their `weighted_score`
--      immediately and do NOT falsely set `needs_manual_grading = true`.
-- ============================================================================

create or replace function public.apply_instant_ai_essay_grade(
  p_attempt_id uuid,
  p_question_id uuid,
  p_payload jsonb,
  p_client_seq integer,
  p_raw_score numeric,
  p_feedback text,
  p_model_answer text default null,
  p_explanation text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attempt public.attempts%rowtype;
  v_exam public.exams%rowtype;
  v_q public.questions%rowtype;
  v_existing public.attempt_answers%rowtype;
  v_graded_count integer;
  v_total_raw numeric(8,4);
  v_weight numeric(8,4);
  v_clamped numeric(6,2);
  v_weighted numeric(6,2);
  v_clean_feedback text;
  v_feedback jsonb;
begin
  if p_attempt_id is null or p_question_id is null then
    raise exception 'Invalid instant AI essay grading arguments' using errcode = '22023';
  end if;

  select * into v_attempt
  from public.attempts
  where id = p_attempt_id
  for update;

  if not found then
    raise exception 'Attempt not found' using errcode = '22023';
  end if;

  if v_attempt.status <> 'in_progress' then
    raise exception 'Attempt is already closed' using errcode = '22023';
  end if;

  if v_attempt.ends_at is not null and now() > v_attempt.ends_at + interval '45 seconds' then
    raise exception 'Attempt time expired' using errcode = '22023';
  end if;

  if not (p_question_id = any(v_attempt.question_order)) then
    raise exception 'Question does not belong to this attempt' using errcode = '22023';
  end if;

  select * into v_exam from public.exams where id = v_attempt.exam_id;
  if not found or not v_exam.allow_instant_check then
    raise exception 'Instant check is disabled for this exam' using errcode = '42501';
  end if;

  select * into v_q
  from public.questions
  where id = p_question_id
    and question_type = 'essay'
    and ai_grading_enabled = true;

  if not found then
    raise exception 'Instant AI grading is not enabled for this question' using errcode = '22023';
  end if;

  perform public.validate_answer_payload(
    v_q.question_type,
    v_q.options,
    v_q.matching_left,
    v_q.matching_right,
    p_payload,
    false
  );

  select * into v_existing
  from public.attempt_answers
  where attempt_id = p_attempt_id and question_id = p_question_id
  for update;

  -- Idempotency: if already locked & graded, return existing result without overwriting
  if found and v_existing.locked = true and v_existing.manual_raw_score is not null then
    return jsonb_build_object(
      'ok', true,
      'locked', true,
      'already_locked', true,
      'raw_score', v_existing.manual_raw_score,
      'max_points', v_q.raw_points,
      'weighted_score', coalesce(v_existing.weighted_score, 0),
      'grader_feedback', coalesce(v_existing.grader_feedback, ''),
      'feedback', coalesce(
        v_existing.instant_feedback,
        jsonb_build_object(
          'isCorrect', v_existing.manual_raw_score >= v_q.raw_points,
          'score', v_existing.manual_raw_score,
          'maxPoints', v_q.raw_points,
          'aiFeedback', coalesce(v_existing.grader_feedback, ''),
          'correctAnswer', nullif(btrim(coalesce(p_model_answer, '')), ''),
          'explanation', nullif(btrim(coalesce(p_explanation, '')), '')
        )
      )
    );
  end if;

  select
    greatest(1, count(*) filter (where question_type <> 'coding')),
    greatest(1, coalesce(sum(raw_points) filter (where question_type <> 'coding'), 1))
    into v_graded_count, v_total_raw
  from public.questions
  where id = any(v_attempt.question_order);

  v_clamped := round(greatest(0, least(v_q.raw_points, coalesce(p_raw_score, 0))), 2);
  v_weight := case
    when v_exam.equal_weight then (v_attempt.max_score / v_graded_count)
    else (v_q.raw_points / v_total_raw) * v_attempt.max_score
  end;
  v_weighted := case
    when v_q.raw_points > 0 then round((v_clamped / v_q.raw_points) * v_weight, 2)
    else 0
  end;

  v_clean_feedback := left(
    coalesce(nullif(btrim(p_feedback), ''), 'تم التصحيح تلقائياً بالذكاء الاصطناعي.'),
    1500
  );

  v_feedback := jsonb_build_object(
    'isCorrect', v_clamped >= v_q.raw_points,
    'score', v_clamped,
    'maxPoints', v_q.raw_points,
    'aiFeedback', v_clean_feedback,
    'correctAnswer', nullif(btrim(coalesce(p_model_answer, '')), ''),
    'explanation', nullif(btrim(coalesce(p_explanation, '')), '')
  );

  insert into public.attempt_answers (
    attempt_id, question_id, answer_payload, client_seq, locked,
    manual_raw_score, weighted_score, grader_feedback, graded_by, graded_at,
    instant_feedback, updated_at
  ) values (
    p_attempt_id,
    p_question_id,
    p_payload,
    greatest(coalesce(p_client_seq, 1), 1),
    true,
    v_clamped,
    v_weighted,
    v_clean_feedback,
    null,
    now(),
    v_feedback,
    now()
  )
  on conflict (attempt_id, question_id) do update
    set answer_payload = excluded.answer_payload,
        client_seq = greatest(public.attempt_answers.client_seq + 1, excluded.client_seq),
        locked = true,
        manual_raw_score = excluded.manual_raw_score,
        weighted_score = excluded.weighted_score,
        grader_feedback = excluded.grader_feedback,
        graded_by = null,
        graded_at = excluded.graded_at,
        instant_feedback = excluded.instant_feedback,
        updated_at = now()
    where public.attempt_answers.manual_raw_score is null;

  update public.attempts
  set last_synced_at = now()
  where id = p_attempt_id;

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (
    v_attempt.user_id,
    'AI_ESSAY_INSTANT_GRADED',
    'attempt',
    p_attempt_id::text,
    jsonb_build_object(
      'question_id', p_question_id,
      'raw_score', v_clamped,
      'max_points', v_q.raw_points
    )
  );

  return jsonb_build_object(
    'ok', true,
    'locked', true,
    'already_locked', false,
    'raw_score', v_clamped,
    'max_points', v_q.raw_points,
    'weighted_score', v_weighted,
    'grader_feedback', v_clean_feedback,
    'feedback', v_feedback
  );
end;
$$;

revoke all on function public.apply_instant_ai_essay_grade(
  uuid, uuid, jsonb, integer, numeric, text, text, text
) from public, anon, authenticated;

grant execute on function public.apply_instant_ai_essay_grade(
  uuid, uuid, jsonb, integer, numeric, text, text, text
) to service_role;

-- ============================================================================
-- 2. Update submit_attempt to preserve pre-graded instant AI essay scores
-- ============================================================================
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
      if found and v_ans.manual_raw_score is not null then
        -- Already graded live during the attempt via instant AI grading: keep score & feedback!
        v_weight := case
          when v_exam.equal_weight then v_equal_share
          when v_total_raw > 0 then (v_q.raw_points / v_total_raw) * v_effective_max
          else 0
        end;
        v_raw_earned := greatest(0, least(v_q.raw_points, v_ans.manual_raw_score));
        v_weighted := case
          when v_q.raw_points > 0 then round((v_raw_earned / v_q.raw_points) * v_weight, 2)
          else 0
        end;
        v_total_score := v_total_score + v_weighted;

        update public.attempt_answers
        set locked = true,
            weighted_score = v_weighted,
            updated_at = now()
        where attempt_id = p_attempt_id and question_id = v_q.id;
      else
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
      end if;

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
