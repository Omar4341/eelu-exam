-- Etqan — Migration 0019: Exam PDF Export (Admin Toggle + Secure RPC Bundle)
-- Scope:
--   1. Add `allow_pdf_download boolean not null default false` to `public.exams`.
--   2. Update `public.admin_create_exam` to persist `allow_pdf_download`.
--   3. Create `SECURITY DEFINER` RPC `public.get_exam_pdf_bundle(p_exam_id uuid, p_include_answers boolean)`
--      so students/guests can export printable A4 PDF booklets ONLY when the admin enables
--      `allow_pdf_download = true` on that exam, without weakening RLS on `questions` or `question_keys`.
--      - When `p_include_answers = false`, answer keys & explanations are never selected or returned.
--      - Verified admins (`public.is_verified_admin()`) can always preview/export any exam.
--      - Banned authenticated users are blocked.

alter table public.exams
  add column if not exists allow_pdf_download boolean not null default false;

-- ============================================================================
-- 1. Update admin_create_exam to persist allow_pdf_download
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
    shuffle_questions, allow_instant_check, allow_pdf_download,
    external_url, external_button_text, created_by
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
    coalesce((p_exam->>'allow_pdf_download')::boolean, false),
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
-- 2. Secure Exam PDF Bundle RPC (Questions + Optional Keys + Unit Reviews)
-- ============================================================================

create or replace function public.get_exam_pdf_bundle(
  p_exam_id uuid,
  p_include_answers boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_is_adm boolean := public.is_verified_admin();
  v_exam public.exams%rowtype;
  v_folder public.folders%rowtype;
  v_version_qids uuid[];
  v_include_answers boolean := coalesce(p_include_answers, false);
  v_questions jsonb := '[]'::jsonb;
  v_unit_reviews jsonb := '[]'::jsonb;
begin
  if p_exam_id is null then
    raise exception 'Invalid exam id' using errcode = '22023';
  end if;

  -- Block actively banned authenticated users (non-admins)
  if v_uid is not null and not v_is_adm then
    if exists (
      select 1
      from public.soc_bans b
      where b.target_type = 'user'
        and b.target_user_id = v_uid
        and b.status = 'active'
        and (b.is_permanent = true or b.expires_at > now())
    ) then
      raise exception 'Forbidden: account restricted' using errcode = '42501';
    end if;
  end if;

  select * into v_exam from public.exams where id = p_exam_id;
  if not found then
    raise exception 'Exam not found' using errcode = 'P0002';
  end if;

  select * into v_folder from public.folders where id = v_exam.folder_id;
  if not found then
    raise exception 'Folder not found' using errcode = 'P0002';
  end if;

  -- Strict authorization gate:
  --   * Verified admin: always allowed
  --   * Authenticated student: published exam + non-archived folder + allow_pdf_download = true
  --   * Guest (anon): published exam + non-archived folder + allow_guest on BOTH folder & exam + allow_pdf_download = true
  if not v_is_adm then
    if not v_exam.is_published or v_folder.is_archived or not v_exam.allow_pdf_download then
      raise exception 'Forbidden: PDF download is not enabled for this exam' using errcode = '42501';
    end if;
    if v_uid is null and (not v_exam.allow_guest or not v_folder.allow_guest) then
      raise exception 'Forbidden: sign in required to download this exam PDF' using errcode = '42501';
    end if;
  end if;

  -- Resolve canonical question order from current_version_id when present
  if v_exam.current_version_id is not null then
    select ev.question_ids
      into v_version_qids
      from public.exam_versions ev
     where ev.id = v_exam.current_version_id
       and ev.exam_id = v_exam.id;
  end if;

  if v_include_answers then
    select coalesce(jsonb_agg(item order by ord_rank, sort_ord, created_ts), '[]'::jsonb)
      into v_questions
      from (
        select
          coalesce(array_position(v_version_qids, q.id), 2147483647) as ord_rank,
          q.sort_order as sort_ord,
          q.created_at as created_ts,
          jsonb_build_object(
            'id', q.id,
            'exam_id', q.exam_id,
            'question_type', q.question_type,
            'prompt', q.prompt,
            'code_snippet', q.code_snippet,
            'code_language', q.code_language,
            'math_latex', q.math_latex,
            'image_url', q.image_url,
            'options', q.options,
            'matching_left', q.matching_left,
            'matching_right', q.matching_right,
            'raw_points', q.raw_points,
            'unit_tag', q.unit_tag,
            'sort_order', q.sort_order,
            'ai_grading_enabled', q.ai_grading_enabled,
            'correct_answer', k.correct_answer,
            'accepted_answers', k.accepted_answers,
            'answer_image', k.answer_image,
            'explanation', k.explanation,
            'grading_instructions', k.grading_instructions
          ) as item
        from public.questions q
        left join public.question_keys k on k.question_id = q.id
        where q.exam_id = v_exam.id
          and q.archived_at is null
          and (
            v_version_qids is null
            or coalesce(array_length(v_version_qids, 1), 0) = 0
            or q.id = any(v_version_qids)
          )
      ) sub;
  else
    select coalesce(jsonb_agg(item order by ord_rank, sort_ord, created_ts), '[]'::jsonb)
      into v_questions
      from (
        select
          coalesce(array_position(v_version_qids, q.id), 2147483647) as ord_rank,
          q.sort_order as sort_ord,
          q.created_at as created_ts,
          jsonb_build_object(
            'id', q.id,
            'exam_id', q.exam_id,
            'question_type', q.question_type,
            'prompt', q.prompt,
            'code_snippet', q.code_snippet,
            'code_language', q.code_language,
            'math_latex', q.math_latex,
            'image_url', q.image_url,
            'options', q.options,
            'matching_left', q.matching_left,
            'matching_right', q.matching_right,
            'raw_points', q.raw_points,
            'unit_tag', q.unit_tag,
            'sort_order', q.sort_order,
            'ai_grading_enabled', q.ai_grading_enabled
          ) as item
        from public.questions q
        where q.exam_id = v_exam.id
          and q.archived_at is null
          and (
            v_version_qids is null
            or coalesce(array_length(v_version_qids, 1), 0) = 0
            or q.id = any(v_version_qids)
          )
      ) sub;
  end if;

  -- Optional in-exam chapter quick reviews (if a matching published study guide exists)
  select coalesce(g.unit_reviews, '[]'::jsonb)
    into v_unit_reviews
    from public.exam_study_guides g
   where g.exam_id = v_exam.id
     and (v_is_adm or (g.is_published = true and (v_uid is not null or g.allow_guest = true)))
   limit 1;

  return jsonb_build_object(
    'exam', jsonb_build_object(
      'id', v_exam.id,
      'folder_id', v_exam.folder_id,
      'title', v_exam.title,
      'description', coalesce(v_exam.description, ''),
      'duration_minutes', v_exam.duration_minutes,
      'total_points', v_exam.total_points,
      'equal_weight', v_exam.equal_weight,
      'max_attempts', v_exam.max_attempts,
      'review_policy', v_exam.review_policy,
      'is_published', v_exam.is_published,
      'allow_guest', v_exam.allow_guest,
      'shuffle_questions', v_exam.shuffle_questions,
      'allow_instant_check', v_exam.allow_instant_check,
      'allow_pdf_download', v_exam.allow_pdf_download,
      'current_version_id', coalesce(v_exam.current_version_id::text, ''),
      'created_at', v_exam.created_at
    ),
    'folder', jsonb_build_object(
      'id', v_folder.id,
      'parent_id', v_folder.parent_id,
      'academic_year_id', v_folder.academic_year_id,
      'title', v_folder.title,
      'code', coalesce(v_folder.code, ''),
      'description', coalesce(v_folder.description, ''),
      'icon', v_folder.icon,
      'allow_guest', v_folder.allow_guest,
      'is_archived', v_folder.is_archived
    ),
    'include_answers', v_include_answers,
    'questions', v_questions,
    'unit_reviews', coalesce(v_unit_reviews, '[]'::jsonb)
  );
end;
$$;

revoke all on function public.get_exam_pdf_bundle(uuid, boolean) from public;
grant execute on function public.get_exam_pdf_bundle(uuid, boolean) to authenticated, anon;
