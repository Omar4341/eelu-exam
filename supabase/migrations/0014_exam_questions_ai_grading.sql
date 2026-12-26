-- Etqan — Migration 0014: Question Editing, Auto Sum Total Points, & AI Essay Grading
-- Scope:
--   1. public.questions.ai_grading_enabled boolean not null default false
--   2. Update public.admin_append_exam_questions & public.admin_archive_question:
--      - Persist ai_grading_enabled (essay only)
--      - Auto-recompute exams.total_points = sum(active questions.raw_points) when exams.equal_weight = false
--   3. NEW public.admin_update_question (SECURITY INVOKER, verified aal2 admin only):
--      - Atomically updates public.questions + upserts public.question_keys
--      - Auto-recomputes exams.total_points when exams.equal_weight = false
--   4. NEW public.apply_ai_essay_grades (SECURITY DEFINER, service_role ONLY):
--      - Grades pending AI-enabled essays on submitted attempts without ever overwriting manual grades
--      - Recalculates attempts.score, needs_manual_grading, and status ('graded' when all essays done)

-- ============================================================================
-- 1. Schema Column: AI Essay Grading Flag on Questions
-- ============================================================================

alter table public.questions
  add column if not exists ai_grading_enabled boolean not null default false;

-- ============================================================================
-- 2. Update admin_append_exam_questions (ai_grading_enabled + auto total_points)
-- ============================================================================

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

  -- Idempotent retry if this exact version was already committed by this admin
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
       or coalesce((item->>'raw_points')::numeric, 0) <= 0
       or jsonb_typeof(item->'key') is distinct from 'object'
       or not ((item->'key') ? 'correct_answer')
       or (item->>'question_type' <> 'essay' and item->'key'->'correct_answer' = 'null'::jsonb)
  ) then
    raise exception 'Invalid question or answer key' using errcode = '22023';
  end if;

  -- Serialize editors of this exam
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
         nullif(item->'matching_right', 'null'::jsonb), (item->>'raw_points')::numeric,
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
    select greatest(1, coalesce(sum(raw_points), 1)) into v_total_points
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

-- ============================================================================
-- 3. Update admin_archive_question (recompute total_points when equal_weight = false)
-- ============================================================================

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
    select greatest(1, coalesce(sum(raw_points), 1)) into v_total_points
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

-- ============================================================================
-- 4. NEW Atomic Question + Answer Key Update (Verified aal2 Admin Only)
-- ============================================================================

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
  if v_qtype not in ('single_choice', 'multiple_choice', 'true_false', 'fill_blank', 'matching', 'essay') then
    raise exception 'Invalid question type' using errcode = '22023';
  end if;

  if jsonb_typeof(p_question->'prompt') is distinct from 'string'
     or btrim(p_question->>'prompt') = '' then
    raise exception 'Question prompt is required' using errcode = '22023';
  end if;

  v_raw_points := coalesce((p_question->>'raw_points')::numeric, 0);
  if v_raw_points <= 0 then
    raise exception 'Question raw_points must be positive' using errcode = '22023';
  end if;

  if not (p_key ? 'correct_answer')
     or (v_qtype <> 'essay' and p_key->'correct_answer' = 'null'::jsonb) then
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
    select greatest(1, coalesce(sum(raw_points), 1)) into v_total_points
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

-- ============================================================================
-- 5. NEW Service-Role-Only RPC: Apply Server-Side AI Essay Grades
-- ============================================================================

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
  v_q_count integer;
  v_total_raw numeric(8,4);
  v_weight numeric(8,4);
  v_weighted numeric(6,2);
  v_new_total numeric(6,2);
  v_still_pending boolean;
  v_graded_count integer := 0;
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
  v_q_count := greatest(1, coalesce(array_length(v_attempt.question_order, 1), 1));
  select coalesce(sum(raw_points), 1) into v_total_raw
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

    -- Never overwrite an existing manual or prior AI grade
    if found and v_ans.manual_raw_score is not null then
      continue;
    end if;

    v_raw_score := coalesce((v_item->>'raw_score')::numeric, 0);
    v_clamped := round(greatest(0, least(v_q.raw_points, v_raw_score)), 2);
    v_feedback := left(coalesce(nullif(btrim(v_item->>'feedback'), ''), 'تم التصحيح تلقائياً بالذكاء الاصطناعي.'), 1500);

    v_weight := case
      when v_exam.equal_weight then (v_exam.total_points / v_q_count)
      else (v_q.raw_points / v_total_raw) * v_exam.total_points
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

    v_graded_count := v_graded_count + 1;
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

  if v_graded_count > 0 then
    insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
    values (
      v_attempt.user_id,
      'AI_ESSAY_GRADED',
      'attempt',
      p_attempt_id::text,
      jsonb_build_object('graded_count', v_graded_count, 'score', round(v_new_total, 2))
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'graded_count', v_graded_count,
    'score', round(v_new_total, 2),
    'max_score', v_attempt.max_score,
    'status', case when v_still_pending then 'submitted' else 'graded' end,
    'needs_manual_grading', v_still_pending
  );
end;
$$;

-- ============================================================================
-- 6. Strict Function Execute Grants
-- ============================================================================

revoke all on function public.admin_append_exam_questions(uuid, uuid, uuid, uuid, jsonb) from public, anon;
grant execute on function public.admin_append_exam_questions(uuid, uuid, uuid, uuid, jsonb) to authenticated;

revoke all on function public.admin_archive_question(uuid, uuid, uuid, uuid, uuid, timestamptz) from public, anon;
grant execute on function public.admin_archive_question(uuid, uuid, uuid, uuid, uuid, timestamptz) to authenticated;

revoke all on function public.admin_update_question(uuid, uuid, uuid, jsonb, jsonb) from public, anon;
grant execute on function public.admin_update_question(uuid, uuid, uuid, jsonb, jsonb) to authenticated;

-- Service role ONLY for server-side Worker AI essay grading!
revoke all on function public.apply_ai_essay_grades(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.apply_ai_essay_grades(uuid, jsonb) to service_role;
