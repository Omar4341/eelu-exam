-- Etqan — Step 5 Production Hardening Migration: Platform Announcements, Audit Logs & Admin Attempt Termination
-- Security guarantees:
-- 1. `platform_announcements`: public/authenticated SELECT active announcements ONLY;
--    direct INSERT/UPDATE/DELETE REVOKED; only verified admins (`is_verified_admin()`, MFA `aal2`) can publish/clear via RPC.
-- 2. `audit_logs`: append-only from server RPCs / `service_role`; direct client INSERT/UPDATE/DELETE REVOKED;
--    only verified admins (`aal2`) can read via RLS or `admin_list_audit_logs()`.
-- 3. `terminate_attempt`: verified admin (`aal2`) ONLY, server-side grades saved objective answers and logs to `audit_logs`.

-- ============================================================================
-- 1. Platform Announcements Table, Indexes & Strict RLS
-- ============================================================================

create table if not exists public.platform_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 200),
  message text not null default '' check (length(message) <= 1000),
  type text not null default 'info' check (type in ('event', 'info', 'warning', 'critical')),
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_platform_announcements_active
  on public.platform_announcements (updated_at desc)
  where is_active = true;

alter table public.platform_announcements enable row level security;

revoke insert, update, delete on table public.platform_announcements from public, anon, authenticated;
grant select on table public.platform_announcements to anon, authenticated;
grant all on table public.platform_announcements to service_role;

drop policy if exists "platform_announcements_select_active" on public.platform_announcements;
create policy "platform_announcements_select_active" on public.platform_announcements
  for select to anon, authenticated
  using (is_active = true);

drop policy if exists "platform_announcements_select_admin" on public.platform_announcements;
create policy "platform_announcements_select_admin" on public.platform_announcements
  for select to authenticated
  using (public.is_verified_admin());

-- ============================================================================
-- 2. Harden `audit_logs` (Strict Append-Only from Server, Admin aal2 Read Only)
-- ============================================================================

create index if not exists idx_audit_logs_created_at
  on public.audit_logs (created_at desc);

create index if not exists idx_audit_logs_actor_id
  on public.audit_logs (actor_id)
  where actor_id is not null;

revoke insert, update, delete on table public.audit_logs from public, anon, authenticated;
grant select on table public.audit_logs to authenticated;
grant all on table public.audit_logs to service_role;

drop policy if exists "audit_logs_admin_only" on public.audit_logs;
create policy "audit_logs_admin_only" on public.audit_logs
  for select to authenticated
  using (public.is_verified_admin());

-- ============================================================================
-- 3. Verified Admin RPCs: Announcements, Audit Log Listing & Terminate Attempt
-- ============================================================================

create or replace function public.set_platform_announcement(
  p_title text default null,
  p_message text default '',
  p_type text default 'info',
  p_clear boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_title text := trim(coalesce(p_title, ''));
  v_message text := trim(coalesce(p_message, ''));
  v_type text := lower(trim(coalesce(p_type, 'info')));
  v_row public.platform_announcements%rowtype;
begin
  if not public.is_verified_admin() then
    raise exception 'Forbidden: verified admin with MFA (aal2) required';
  end if;

  if coalesce(p_clear, false) then
    update public.platform_announcements
    set is_active = false,
        updated_by = v_uid,
        updated_at = now()
    where is_active = true;

    insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
    values (
      v_uid,
      'ANNOUNCEMENT_CLEARED',
      'platform',
      'announcement',
      jsonb_build_object('summary', 'إخفاء إعلان المنصة العلوي')
    );

    return jsonb_build_object('ok', true, 'announcement', null);
  end if;

  if length(v_title) < 1 or length(v_title) > 200 then
    raise exception 'Announcement title must be between 1 and 200 characters';
  end if;

  if length(v_message) > 1000 then
    raise exception 'Announcement message exceeds maximum length (1000)';
  end if;

  if v_type not in ('event', 'info', 'warning', 'critical') then
    raise exception 'Invalid announcement type';
  end if;

  -- Keep at most one active announcement at a time
  update public.platform_announcements
  set is_active = false,
      updated_by = v_uid,
      updated_at = now()
  where is_active = true;

  insert into public.platform_announcements (
    title, message, type, is_active, created_by, updated_by
  ) values (
    v_title, v_message, v_type, true, v_uid, v_uid
  ) returning * into v_row;

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (
    v_uid,
    'ANNOUNCEMENT_PUBLISHED',
    'platform',
    v_row.id::text,
    jsonb_build_object(
      'type', v_row.type,
      'title', v_row.title,
      'summary', 'نشر إعلان (' || v_row.type || '): ' || v_row.title
    )
  );

  return jsonb_build_object(
    'ok', true,
    'announcement', jsonb_build_object(
      'id', v_row.id,
      'title', v_row.title,
      'message', v_row.message,
      'type', v_row.type,
      'updated_at', v_row.updated_at
    )
  );
end;
$$;

create or replace function public.admin_list_audit_logs(p_limit integer default 100)
returns table (
  id uuid,
  actor_id uuid,
  actor_name text,
  action text,
  target_type text,
  target_id text,
  metadata jsonb,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lim integer := greatest(1, least(coalesce(p_limit, 100), 250));
begin
  if not public.is_verified_admin() then
    raise exception 'Forbidden: verified admin with MFA (aal2) required';
  end if;

  return query
  select
    al.id,
    al.actor_id,
    coalesce(nullif(trim(p.full_name), ''), 'النظام') as actor_name,
    al.action,
    al.target_type,
    al.target_id,
    al.metadata,
    al.created_at
  from public.audit_logs al
  left join public.profiles p on p.user_id = al.actor_id
  order by al.created_at desc
  limit v_lim;
end;
$$;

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

-- ============================================================================
-- 4. Strict Function EXECUTE Grants (Revoke PUBLIC / anon)
-- ============================================================================

revoke all on function public.set_platform_announcement(text, text, text, boolean) from public, anon;
grant execute on function public.set_platform_announcement(text, text, text, boolean) to authenticated;

revoke all on function public.admin_list_audit_logs(integer) from public, anon;
grant execute on function public.admin_list_audit_logs(integer) to authenticated;

revoke all on function public.terminate_attempt(uuid) from public, anon;
grant execute on function public.terminate_attempt(uuid) to authenticated;
