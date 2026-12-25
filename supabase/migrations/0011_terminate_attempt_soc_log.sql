-- Preserve the grading and retry behavior from 0007. Persist the SOC event and
-- audit record in the same transaction as the first successful termination.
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
  v_q_count integer;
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
  v_q_count := greatest(1, coalesce(array_length(v_attempt.question_order, 1), 1));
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
      if found and coalesce(trim(v_ans.answer_payload->>'text'), '') <> '' then
        v_needs_manual := true;
      end if;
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

      if v_ans.attempt_id is not null then
        update public.attempt_answers
        set auto_raw_score = v_raw_earned,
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
      needs_manual_grading = v_needs_manual
  where id = p_attempt_id
  returning * into v_attempt;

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
