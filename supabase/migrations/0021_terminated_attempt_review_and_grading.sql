-- ============================================================================
-- Migration 0021: Terminated Attempt Grading, Student Review & Preserved Status
-- ============================================================================
-- Fixes:
--   1. `public.terminate_attempt(p_attempt_id)`:
--      - Safely skips ungraded 'coding' questions (raw_points = 0, no div-by-zero).
--      - Uses `public._grade_objective_answer(...)` (supports accepted_answers).
--      - Preserves any essay already graded via instant AI grading during the exam.
--      - Locks all attempt_answers rows so post-close state is authoritative.
--      - Notifies the student with a direct link to `/results/<attempt_id>`.
--      - Preserves exact SOC event (`admin_action`) & audit log (`ATTEMPT_TERMINATED`).
--   2. `public.get_attempt_review_keys(p_attempt_id)`:
--      - Allows the owning student to inspect review keys on `terminated` attempts
--        under the exam's configured `review_policy` (same as submitted/graded).
--   3. `public.grade_essay_answer(...)`:
--      - Preserves `status = 'terminated'` when an admin grades essays on an
--        administratively terminated attempt so the terminated badge stays visible
--        while `score` and `needs_manual_grading` update cleanly.
-- ============================================================================

-- 1. Upgrade terminate_attempt
create or replace function public.terminate_attempt(p_attempt_id uuid)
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
  if not public.is_verified_admin() then
    raise exception 'Forbidden: verified admin with MFA (aal2) required';
  end if;

  select * into v_attempt
  from public.attempts
  where id = p_attempt_id
  for update;

  if not found then
    raise exception 'Attempt not found';
  end if;

  if v_attempt.status <> 'in_progress' then
    return jsonb_build_object(
      'ok', true,
      'attempt_id', v_attempt.id,
      'status', v_attempt.status,
      'score', v_attempt.score,
      'max_score', v_attempt.max_score,
      'needs_manual_grading', v_attempt.needs_manual_grading,
      'submitted_at', v_attempt.submitted_at
    );
  end if;

  select * into v_exam from public.exams where id = v_attempt.exam_id;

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
      -- Ungraded practice coding question: preserve saved code and lock, 0 points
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
        -- Already graded live during the attempt via instant AI grading: preserve score & feedback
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
        if found and (
          coalesce(trim(v_ans.answer_payload->>'text'), '') <> ''
          or coalesce(trim(v_ans.answer_payload->>'attachmentDataUrl'), '') <> ''
        ) then
          v_needs_manual := true;
        end if;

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

      if v_ans.attempt_id is not null then
        update public.attempt_answers
        set locked = true,
            auto_raw_score = v_raw_earned,
            weighted_score = v_weighted,
            updated_at = now()
        where attempt_id = p_attempt_id and question_id = v_q.id;
      end if;
    end if;
  end loop;

  update public.attempts
  set status = 'terminated',
      submitted_at = now(),
      last_synced_at = now(),
      score = round(v_total_score, 2),
      max_score = v_effective_max,
      needs_manual_grading = v_needs_manual
  where id = p_attempt_id
  returning * into v_attempt;

  -- Notify the student so they can immediately view their graded terminated attempt
  insert into public.notifications (user_id, title, body, link)
  values (
    v_attempt.user_id,
    'تم إنهاء محاولتك إدارياً',
    'تم إغلاق محاولتك في ' || v_exam.title || ' وتصحيح الإجابات المحفوظة (' || v_attempt.score || ' / ' || v_attempt.max_score || ')',
    '/results/' || p_attempt_id::text
  );

  -- The student owns the attempt. The verified administrator performed the action.
  perform public.soc_ingest_event(
    p_action   => 'admin_action',
    p_result   => 'success',
    p_summary  => 'إنهاء محاولة جارية إداريًا',
    p_severity => 'high',
    p_user_id  => v_attempt.user_id,
    p_metadata => jsonb_build_object(
      'attempt_id', p_attempt_id,
      'exam_id', v_attempt.exam_id,
      'final_score', v_attempt.score,
      'terminated_by', v_uid
    )
  );

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (
    v_uid,
    'ATTEMPT_TERMINATED',
    'attempt',
    p_attempt_id::text,
    jsonb_build_object(
      'student_id', v_attempt.user_id,
      'score', v_attempt.score,
      'summary', 'إنهاء محاولة جارية إدارياً'
    )
  );

  return jsonb_build_object(
    'ok', true,
    'attempt_id', v_attempt.id,
    'status', v_attempt.status,
    'score', v_attempt.score,
    'max_score', v_attempt.max_score,
    'needs_manual_grading', v_attempt.needs_manual_grading,
    'submitted_at', v_attempt.submitted_at
  );
end;
$$;

revoke all on function public.terminate_attempt(uuid) from public, anon;
grant execute on function public.terminate_attempt(uuid) to authenticated;

-- 2. Allow review keys on terminated attempts under the exam's review_policy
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
    if v_attempt.status not in ('submitted', 'graded', 'terminated') then
      raise exception 'Forbidden: attempt not yet submitted';
    end if;

    select * into v_exam from public.exams where id = v_attempt.exam_id;
    if v_exam.review_policy = 'never' then
      return;
    end if;
    if v_exam.review_policy = 'after_grading'
       and v_attempt.status <> 'graded'
       and not (v_attempt.status = 'terminated' and not v_attempt.needs_manual_grading) then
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

revoke all on function public.get_attempt_review_keys(uuid) from public, anon;
grant execute on function public.get_attempt_review_keys(uuid) to authenticated;

-- 3. Preserve `terminated` status when grading essay answers on a terminated attempt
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
  v_next_status text;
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
  v_weighted := case
    when v_q.raw_points > 0 then round((v_clamped / v_q.raw_points) * v_weight, 2)
    else 0
  end;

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

  v_next_status := case
    when v_attempt.status = 'terminated' then 'terminated'
    when v_still_pending then 'submitted'
    else 'graded'
  end;

  update public.attempts
  set score = round(v_new_total, 2),
      needs_manual_grading = v_still_pending,
      status = v_next_status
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

  return jsonb_build_object(
    'ok', true,
    'score', round(v_new_total, 2),
    'status', v_next_status,
    'needs_manual_grading', v_still_pending
  );
end;
$$;

revoke all on function public.grade_essay_answer(uuid, uuid, numeric, text, text) from public, anon;
grant execute on function public.grade_essay_answer(uuid, uuid, numeric, text, text) to authenticated;
