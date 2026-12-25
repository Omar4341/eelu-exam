-- Etqan — Migration 0009: Atomic Multi-Table Exam & Catalog Writes + Optimistic Concurrency
-- Scope:
--   1. admin_create_exam               — Atomic (exams + exam_versions v1 + current_version_id) + idempotent retry
--   2. admin_append_exam_questions     — Atomic (questions + question_keys + exam_versions v+1 + current_version_id)
--                                        with SELECT ... FOR UPDATE optimistic concurrency (PT409 on stale version)
--   3. admin_archive_question          — Atomic (archive question + exam_versions v+1 + current_version_id) + FOR UPDATE
--   4. admin_sync_question_order_and_tags — Atomic (sort_order/unit_tag updates + exam_versions.question_ids) + FOR UPDATE
--   5. admin_delete_exam               — Atomic (clear circular FK current_version_id + delete exam)
--   6. admin_delete_folder             — Atomic (clear circular FK on all descendant folder exams + delete folder)
--
-- All functions use SECURITY INVOKER so existing RLS policies and column grants apply,
-- verify `public.is_verified_admin()` (role='admin' + MFA aal2), and bind `created_by` strictly to `auth.uid()`.

-- ============================================================================
-- 1. Atomic + Idempotent Exam Creation
-- ============================================================================

create or replace function public.admin_create_exam(
  p_actor_id uuid,
  p_exam_id uuid,
  p_version_id uuid,
  p_exam jsonb
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_existing_exam public.exams%rowtype;
  v_version public.exam_versions%rowtype;
begin
  if public.is_verified_admin() is not true or auth.uid() is distinct from p_actor_id then
    raise exception 'Verified administrator required' using errcode = '42501';
  end if;
  if p_exam_id is null or p_version_id is null or jsonb_typeof(p_exam) is distinct from 'object'
     or jsonb_typeof(p_exam->'title') is distinct from 'string' or btrim(p_exam->>'title') = '' then
    raise exception 'Invalid exam' using errcode = '22023';
  end if;

  -- Idempotent retry: if this exact admin already created this exam + v1 and the HTTP reply dropped, return it cleanly
  select * into v_existing_exam from public.exams where id = p_exam_id;
  if found then
    if v_existing_exam.created_by = auth.uid() and v_existing_exam.current_version_id = p_version_id then
      select * into v_version from public.exam_versions where id = p_version_id and exam_id = p_exam_id;
      if found then
        return (to_jsonb(v_version) - 'created_by') || jsonb_build_object('idempotent', true);
      end if;
    end if;
    raise exception 'Exam ID already exists' using errcode = '23505';
  end if;

  insert into public.exams (
    id, folder_id, title, description, cover_image_url, duration_minutes, total_points,
    equal_weight, max_attempts, review_policy, is_published, allow_guest,
    shuffle_questions, allow_instant_check, external_url, external_button_text, created_by
  ) values (
    p_exam_id, (p_exam->>'folder_id')::uuid, btrim(p_exam->>'title'), p_exam->>'description',
    p_exam->>'cover_image_url', (p_exam->>'duration_minutes')::integer,
    coalesce((p_exam->>'total_points')::numeric, 10),
    coalesce((p_exam->>'equal_weight')::boolean, true),
    coalesce((p_exam->>'max_attempts')::integer, 0),
    coalesce(p_exam->>'review_policy', 'after_submit'),
    coalesce((p_exam->>'is_published')::boolean, false),
    coalesce((p_exam->>'allow_guest')::boolean, false),
    coalesce((p_exam->>'shuffle_questions')::boolean, false),
    coalesce((p_exam->>'allow_instant_check')::boolean, true),
    p_exam->>'external_url',
    p_exam->>'external_button_text', auth.uid()
  );

  insert into public.exam_versions (id, exam_id, version_number, question_ids, created_by)
  values (p_version_id, p_exam_id, 1, '{}'::uuid[], auth.uid())
  returning * into v_version;

  update public.exams set current_version_id = p_version_id where id = p_exam_id;
  if not found then
    raise exception 'Exam version could not be linked' using errcode = 'PT409';
  end if;

  return to_jsonb(v_version) - 'created_by';
end;
$$;

-- ============================================================================
-- 2. Atomic Question + Answer Key Append/Import with Optimistic Concurrency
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
    return (to_jsonb(v_version) - 'created_by') || jsonb_build_object('idempotent', true);
  end if;

  v_batch_size := jsonb_array_length(p_items);
  -- Keep the maximum batch aligned with the question importer.
  if v_batch_size not between 1 and 1500 or exists (
    select 1 from jsonb_array_elements(p_items) as x(item)
    where jsonb_typeof(item->'id') is distinct from 'string'
       or jsonb_typeof(item->'prompt') is distinct from 'string' or btrim(item->>'prompt') = ''
       or jsonb_typeof(item->'key') is distinct from 'object'
       or not ((item->'key') ? 'correct_answer')
       or (item->>'question_type' <> 'essay' and item->'key'->'correct_answer' = 'null'::jsonb)
  ) then
    raise exception 'Invalid question or answer key' using errcode = '22023';
  end if;

  -- Serialize editors of this exam. A delayed writer must never replace a later version.
  select current_version_id into v_current_id from public.exams where id = p_exam_id for update;
  if not found or v_current_id is null or v_current_id is distinct from p_base_version_id then
    raise exception 'Exam version changed' using errcode = 'PT409';
  end if;
  select * into v_base from public.exam_versions
  where id = v_current_id and exam_id = p_exam_id for update;
  if not found then
    raise exception 'Exam version unavailable' using errcode = 'PT409';
  end if;

  -- Keep the stored order even if the client loaded only a page of the catalog.
  select coalesce(max(sort_order), 0) into v_last_sort from public.questions
  where exam_id = p_exam_id and archived_at is null;
  select array_agg((item->>'id')::uuid order by ord) into v_new_ids
  from jsonb_array_elements(p_items) with ordinality as x(item, ord);

  insert into public.questions (
    id, exam_id, question_type, prompt, code_snippet, code_language, math_latex, image_url,
    options, matching_left, matching_right, raw_points, unit_tag, sort_order
  )
  select (item->>'id')::uuid, p_exam_id, item->>'question_type', item->>'prompt',
         item->>'code_snippet', item->>'code_language', item->>'math_latex', item->>'image_url',
         nullif(item->'options', 'null'::jsonb), nullif(item->'matching_left', 'null'::jsonb),
         nullif(item->'matching_right', 'null'::jsonb), (item->>'raw_points')::numeric,
         item->>'unit_tag', v_last_sort + ord::integer
  from jsonb_array_elements(p_items) with ordinality as x(item, ord);
  get diagnostics v_written = row_count;
  if v_written <> v_batch_size then raise exception 'Incomplete question batch'; end if;

  -- The same item ID links each private key to its public question. No key is copied to questions.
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

  update public.exams set current_version_id = p_version_id, updated_at = now()
  where id = p_exam_id and current_version_id = p_base_version_id;
  if not found then
    raise exception 'Exam version changed' using errcode = 'PT409';
  end if;

  return (to_jsonb(v_version) - 'created_by') || jsonb_build_object('first_sort_order', v_last_sort + 1);
end;
$$;

-- ============================================================================
-- 3. Atomic Question Archive + Version Bump with Optimistic Concurrency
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

  select current_version_id into v_current_id from public.exams where id = p_exam_id for update;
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

  update public.exams set current_version_id = p_version_id, updated_at = now()
  where id = p_exam_id and current_version_id = p_base_version_id;
  if not found then
    raise exception 'Exam version changed' using errcode = 'PT409';
  end if;

  return to_jsonb(v_version) - 'created_by';
end;
$$;

-- ============================================================================
-- 4. Atomic Question Reorder & Unit Tag Sync with Optimistic Concurrency
-- ============================================================================

create or replace function public.admin_sync_question_order_and_tags(
  p_actor_id uuid,
  p_exam_id uuid,
  p_base_version_id uuid,
  p_updates jsonb,
  p_ordered_ids uuid[]
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_current_id uuid;
begin
  if public.is_verified_admin() is not true or auth.uid() is distinct from p_actor_id then
    raise exception 'Verified administrator required' using errcode = '42501';
  end if;
  if p_exam_id is null or jsonb_typeof(p_updates) is distinct from 'array' then
    raise exception 'Invalid reorder payload' using errcode = '22023';
  end if;

  select current_version_id into v_current_id from public.exams where id = p_exam_id for update;
  if not found or v_current_id is null or v_current_id is distinct from p_base_version_id then
    raise exception 'Exam version changed' using errcode = 'PT409';
  end if;

  update public.questions q
  set sort_order = (u.item->>'sort_order')::integer,
      unit_tag = nullif(u.item->>'unit_tag', '')
  from jsonb_array_elements(p_updates) as u(item)
  where q.id = (u.item->>'id')::uuid
    and q.exam_id = p_exam_id
    and q.archived_at is null;

  if p_ordered_ids is not null then
    update public.exam_versions
    set question_ids = p_ordered_ids
    where id = v_current_id and exam_id = p_exam_id;
  end if;

  update public.exams set updated_at = now() where id = p_exam_id;

  return jsonb_build_object('ok', true, 'version_id', v_current_id);
end;
$$;

-- ============================================================================
-- 5. Atomic Exam Delete (Clears circular current_version_id FK safely)
-- ============================================================================

create or replace function public.admin_delete_exam(
  p_actor_id uuid,
  p_exam_id uuid
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if public.is_verified_admin() is not true or auth.uid() is distinct from p_actor_id then
    raise exception 'Verified administrator required' using errcode = '42501';
  end if;
  if p_exam_id is null then
    raise exception 'Invalid exam id' using errcode = '22023';
  end if;

  update public.exams set current_version_id = null where id = p_exam_id;
  delete from public.exams where id = p_exam_id;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

-- ============================================================================
-- 6. Atomic Folder Delete (Clears descendant exam circular FKs + cascade delete)
-- ============================================================================

create or replace function public.admin_delete_folder(
  p_actor_id uuid,
  p_folder_id uuid
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if public.is_verified_admin() is not true or auth.uid() is distinct from p_actor_id then
    raise exception 'Verified administrator required' using errcode = '42501';
  end if;
  if p_folder_id is null then
    raise exception 'Invalid folder id' using errcode = '22023';
  end if;

  with recursive tree as (
    select id from public.folders where id = p_folder_id
    union all
    select f.id from public.folders f join tree t on f.parent_id = t.id
  )
  update public.exams
  set current_version_id = null
  where folder_id in (select id from tree);

  delete from public.folders where id = p_folder_id;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

-- ============================================================================
-- 7. Strict Function Execute Grants (authenticated only; body enforces aal2 admin)
-- ============================================================================

revoke all on function public.admin_create_exam(uuid, uuid, uuid, jsonb) from public, anon;
revoke all on function public.admin_append_exam_questions(uuid, uuid, uuid, uuid, jsonb) from public, anon;
revoke all on function public.admin_archive_question(uuid, uuid, uuid, uuid, uuid, timestamptz) from public, anon;
revoke all on function public.admin_sync_question_order_and_tags(uuid, uuid, uuid, jsonb, uuid[]) from public, anon;
revoke all on function public.admin_delete_exam(uuid, uuid) from public, anon;
revoke all on function public.admin_delete_folder(uuid, uuid) from public, anon;

grant execute on function public.admin_create_exam(uuid, uuid, uuid, jsonb) to authenticated;
grant execute on function public.admin_append_exam_questions(uuid, uuid, uuid, uuid, jsonb) to authenticated;
grant execute on function public.admin_archive_question(uuid, uuid, uuid, uuid, uuid, timestamptz) to authenticated;
grant execute on function public.admin_sync_question_order_and_tags(uuid, uuid, uuid, jsonb, uuid[]) to authenticated;
grant execute on function public.admin_delete_exam(uuid, uuid) to authenticated;
grant execute on function public.admin_delete_folder(uuid, uuid) to authenticated;
