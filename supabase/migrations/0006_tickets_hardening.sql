-- Etqan — Step 4 Production Hardening Migration: Tickets, Messages, Notifications & RPCs
-- Security guarantees:
-- 1. Direct client INSERT/UPDATE/DELETE on `tickets` and `ticket_messages` is REVOKED.
--    All writes go through validated SECURITY DEFINER RPCs (`create_ticket`, `reply_to_ticket`, `set_ticket_status`).
-- 2. Students cannot spoof, delete, or alter `notifications`; they may ONLY read their own and update `is_read`.
-- 3. Nobody (student or admin) can reply to a `closed` ticket.
-- 4. Only verified admins (`public.is_verified_admin()`, role='admin' + MFA `aal2`) can close/reopen tickets
--    or read/reply to other users' tickets.
-- 5. Ticket attachments are verified against `public.file_assets` (owner, purpose='ticket_attachment', unbound).

-- ============================================================================
-- 1. Sequential Human-Readable Ticket Numbers (`TKT-1001+`)
-- ============================================================================

create sequence if not exists public.ticket_number_seq start with 1001;
revoke all on sequence public.ticket_number_seq from public, anon, authenticated;
grant usage, select on sequence public.ticket_number_seq to service_role;

-- ============================================================================
-- 2. Extend `tickets` & `ticket_messages` Safely
-- ============================================================================

alter table public.tickets
  add column if not exists ticket_number text,
  add column if not exists student_name text not null default '',
  add column if not exists student_academic_year_id smallint references public.academic_years(id),
  add column if not exists related_exam_title text,
  add column if not exists related_attempt_id uuid references public.attempts(id) on delete set null,
  add column if not exists last_message_preview text not null default '',
  add column if not exists last_activity_at timestamptz not null default now();

-- Backfill existing rows (if any) before adding NOT NULL / CHECK constraints
update public.tickets
set ticket_number = 'TKT-' || nextval('public.ticket_number_seq')::text
where ticket_number is null or trim(ticket_number) = '';

update public.tickets t
set student_name = coalesce(nullif(trim(p.full_name), ''), 'طالب'),
    student_academic_year_id = coalesce(t.student_academic_year_id, p.academic_year_id)
from public.profiles p
where p.user_id = t.user_id
  and (trim(t.student_name) = '' or t.student_academic_year_id is null);

update public.tickets
set status = 'answered'
where status = 'replied';

update public.tickets
set category = 'general'
where category not in ('technical', 'grade_review', 'exam_issue', 'general');

-- Drop any legacy status/category CHECK constraints and apply canonical ones
do $$
declare
  v_con record;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.tickets'::regclass
      and contype = 'c'
      and (pg_get_constraintdef(oid) ilike '%status%' or pg_get_constraintdef(oid) ilike '%category%')
  loop
    execute format('alter table public.tickets drop constraint if exists %I', v_con.conname);
  end loop;
end $$;

alter table public.tickets
  alter column ticket_number set default ('TKT-' || nextval('public.ticket_number_seq')::text),
  alter column ticket_number set not null,
  add constraint tickets_status_check check (status in ('open', 'answered', 'closed')),
  add constraint tickets_category_check check (category in ('technical', 'grade_review', 'exam_issue', 'general'));

create unique index if not exists idx_tickets_ticket_number_uniq on public.tickets (ticket_number);

alter table public.ticket_messages
  add column if not exists sender_name text not null default '',
  add column if not exists sender_role text not null default 'student',
  add column if not exists attachment_id uuid references public.file_assets(id) on delete set null,
  add column if not exists attachment_name text,
  add column if not exists attachment_mime text,
  add column if not exists attachment_size integer;

update public.ticket_messages m
set sender_name = coalesce(nullif(trim(p.full_name), ''), 'مستخدم')
from public.profiles p
where p.user_id = m.sender_id
  and trim(m.sender_name) = '';

alter table public.ticket_messages
  drop constraint if exists ticket_messages_sender_role_check,
  drop constraint if exists ticket_messages_attachment_mime_check,
  drop constraint if exists ticket_messages_attachment_size_check,
  drop constraint if exists ticket_messages_body_or_attachment_check;

alter table public.ticket_messages
  add constraint ticket_messages_sender_role_check
    check (sender_role in ('student', 'admin')),
  add constraint ticket_messages_attachment_mime_check
    check (attachment_mime is null or attachment_mime in ('image/png', 'image/jpeg')),
  add constraint ticket_messages_attachment_size_check
    check (attachment_size is null or (attachment_size > 0 and attachment_size <= 2097152)),
  add constraint ticket_messages_body_or_attachment_check
    check (length(trim(coalesce(body, ''))) > 0 or attachment_id is not null);

-- ============================================================================
-- 3. Performance Indexes for RLS & Ticket / Notification Queries
-- ============================================================================

create index if not exists idx_tickets_user_activity
  on public.tickets (user_id, last_activity_at desc);

create index if not exists idx_tickets_status_activity
  on public.tickets (status, last_activity_at desc);

create index if not exists idx_ticket_messages_ticket_created
  on public.ticket_messages (ticket_id, created_at asc);

create index if not exists idx_ticket_messages_attachment_id
  on public.ticket_messages (attachment_id) where attachment_id is not null;

create index if not exists idx_notifications_user_created
  on public.notifications (user_id, created_at desc);

create index if not exists idx_notifications_user_unread
  on public.notifications (user_id) where is_read = false;

-- ============================================================================
-- 4. Lock Down Table Grants & RLS Policies (Strict SELECT + Narrow Notifications Update)
-- ============================================================================

drop policy if exists "tickets_select_own_or_admin" on public.tickets;
drop policy if exists "tickets_insert_own" on public.tickets;
drop policy if exists "tickets_update_admin" on public.tickets;

revoke insert, update, delete on table public.tickets from public, anon, authenticated;
grant select on table public.tickets to authenticated;
grant all on table public.tickets to service_role;

create policy "tickets_select_own_or_admin" on public.tickets
  for select to authenticated using (
    user_id = (select auth.uid()) or public.is_verified_admin()
  );

drop policy if exists "ticket_messages_select" on public.ticket_messages;
drop policy if exists "ticket_messages_insert" on public.ticket_messages;

revoke insert, update, delete on table public.ticket_messages from public, anon, authenticated;
grant select on table public.ticket_messages to authenticated;
grant all on table public.ticket_messages to service_role;

create policy "ticket_messages_select" on public.ticket_messages
  for select to authenticated using (
    public.is_verified_admin()
    or exists (
      select 1 from public.tickets t
      where t.id = ticket_messages.ticket_id
        and t.user_id = (select auth.uid())
    )
  );

drop policy if exists "notifications_own" on public.notifications;
drop policy if exists "notifications_select_own" on public.notifications;
drop policy if exists "notifications_update_own_read" on public.notifications;

revoke insert, update, delete on table public.notifications from public, anon, authenticated;
grant select on table public.notifications to authenticated;
grant update (is_read) on table public.notifications to authenticated;
grant all on table public.notifications to service_role;

create policy "notifications_select_own" on public.notifications
  for select to authenticated using (
    user_id = (select auth.uid())
  );

create policy "notifications_update_own_read" on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ============================================================================
-- 5. Hardened Server RPCs (Replace legacy 0001 reply_to_ticket)
-- ============================================================================

drop function if exists public.reply_to_ticket(uuid, text, text);

create or replace function public.create_ticket(
  p_subject text,
  p_category text default 'general',
  p_body text default '',
  p_related_exam_id uuid default null,
  p_related_exam_title text default null,
  p_related_attempt_id uuid default null,
  p_attachment_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_is_adm boolean := public.is_verified_admin();
  v_subject text := trim(coalesce(p_subject, ''));
  v_body text := trim(coalesce(p_body, ''));
  v_category text := lower(trim(coalesce(p_category, 'general')));
  v_open_count integer;
  v_profile record;
  v_student_name text;
  v_exam_title text := nullif(trim(coalesce(p_related_exam_title, '')), '');
  v_attempt_owner uuid;
  v_asset record;
  v_att_id uuid := null;
  v_att_name text := null;
  v_att_mime text := null;
  v_att_size integer := null;
  v_preview text;
  v_ticket public.tickets%rowtype;
  v_msg public.ticket_messages%rowtype;
begin
  if v_uid is null then
    raise exception 'Unauthorized';
  end if;

  if length(v_subject) < 1 or length(v_subject) > 200 then
    raise exception 'Subject must be between 1 and 200 characters';
  end if;

  if length(v_body) < 1 or length(v_body) > 5000 then
    raise exception 'Message body must be between 1 and 5000 characters';
  end if;

  if v_category not in ('technical', 'grade_review', 'exam_issue', 'general') then
    v_category := 'general';
  end if;

  if not v_is_adm then
    select count(*) into v_open_count
    from public.tickets
    where user_id = v_uid and status = 'open';

    if v_open_count >= 5 then
      raise exception 'Maximum open tickets limit reached (5)';
    end if;
  end if;

  if p_related_exam_id is not null then
    select e.title into v_exam_title
    from public.exams e
    where e.id = p_related_exam_id;

    if not found then
      raise exception 'Related exam not found';
    end if;
  end if;

  if p_related_attempt_id is not null then
    select a.user_id into v_attempt_owner
    from public.attempts a
    where a.id = p_related_attempt_id;

    if not found or (not v_is_adm and v_attempt_owner <> v_uid) then
      raise exception 'Forbidden: invalid related attempt';
    end if;
  end if;

  if p_attachment_id is not null then
    select id, owner_id, purpose, ticket_id, original_filename, mime_type, size_bytes
      into v_asset
    from public.file_assets
    where id = p_attachment_id
    for update;

    if not found
       or v_asset.owner_id <> v_uid
       or v_asset.purpose <> 'ticket_attachment'
       or v_asset.ticket_id is not null
       or v_asset.mime_type not in ('image/png', 'image/jpeg')
       or v_asset.size_bytes > 2097152 then
      raise exception 'Forbidden: invalid ticket attachment';
    end if;

    v_att_id := v_asset.id;
    v_att_name := v_asset.original_filename;
    v_att_mime := v_asset.mime_type;
    v_att_size := v_asset.size_bytes;
  end if;

  select full_name, academic_year_id into v_profile
  from public.profiles
  where user_id = v_uid;

  v_student_name := coalesce(nullif(trim(v_profile.full_name), ''), 'طالب');
  v_preview := case
    when length(v_body) > 140 then left(v_body, 140) || '…'
    else v_body
  end;

  insert into public.tickets (
    user_id,
    student_name,
    student_academic_year_id,
    subject,
    category,
    status,
    related_exam_id,
    related_exam_title,
    related_attempt_id,
    last_message_preview,
    last_activity_at
  ) values (
    v_uid,
    v_student_name,
    v_profile.academic_year_id,
    v_subject,
    v_category,
    'open',
    p_related_exam_id,
    v_exam_title,
    p_related_attempt_id,
    v_preview,
    now()
  ) returning * into v_ticket;

  insert into public.ticket_messages (
    ticket_id,
    sender_id,
    sender_name,
    sender_role,
    body,
    attachment_id,
    attachment_name,
    attachment_mime,
    attachment_size
  ) values (
    v_ticket.id,
    v_uid,
    v_student_name,
    case when v_is_adm then 'admin' else 'student' end,
    v_body,
    v_att_id,
    v_att_name,
    v_att_mime,
    v_att_size
  ) returning * into v_msg;

  if v_att_id is not null then
    update public.file_assets
    set ticket_id = v_ticket.id
    where id = v_att_id;
  end if;

  -- Notify all admins in-app
  insert into public.notifications (user_id, title, body, link)
  select ur.user_id,
         'تذكرة جديدة #' || v_ticket.ticket_number || ' من ' || v_student_name,
         v_ticket.subject,
         '/tickets'
  from public.user_roles ur
  where ur.role = 'admin' and ur.user_id <> v_uid;

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (
    v_uid,
    'TICKET_CREATED',
    'ticket',
    v_ticket.id::text,
    jsonb_build_object(
      'ticket_number', v_ticket.ticket_number,
      'category', v_ticket.category
    )
  );

  return jsonb_build_object(
    'ok', true,
    'ticket', jsonb_build_object(
      'id', v_ticket.id,
      'ticket_number', v_ticket.ticket_number,
      'user_id', v_ticket.user_id,
      'student_name', v_ticket.student_name,
      'student_academic_year_id', v_ticket.student_academic_year_id,
      'subject', v_ticket.subject,
      'category', v_ticket.category,
      'status', v_ticket.status,
      'related_exam_id', v_ticket.related_exam_id,
      'related_exam_title', v_ticket.related_exam_title,
      'related_attempt_id', v_ticket.related_attempt_id,
      'last_message_preview', v_ticket.last_message_preview,
      'last_activity_at', v_ticket.last_activity_at,
      'created_at', v_ticket.created_at,
      'updated_at', v_ticket.updated_at
    ),
    'message', jsonb_build_object(
      'id', v_msg.id,
      'sender_id', v_msg.sender_id,
      'sender_name', v_msg.sender_name,
      'sender_role', v_msg.sender_role,
      'body', v_msg.body,
      'attachment_id', v_msg.attachment_id,
      'attachment_name', v_msg.attachment_name,
      'attachment_mime', v_msg.attachment_mime,
      'attachment_size', v_msg.attachment_size,
      'created_at', v_msg.created_at
    )
  );
end;
$$;

create or replace function public.reply_to_ticket(
  p_ticket_id uuid,
  p_body text default '',
  p_attachment_id uuid default null,
  p_close_after_reply boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_is_adm boolean := public.is_verified_admin();
  v_ticket public.tickets%rowtype;
  v_body text := trim(coalesce(p_body, ''));
  v_asset record;
  v_att_id uuid := null;
  v_att_name text := null;
  v_att_mime text := null;
  v_att_size integer := null;
  v_sender_name text;
  v_next_status text;
  v_preview text;
  v_msg public.ticket_messages%rowtype;
begin
  if v_uid is null then
    raise exception 'Unauthorized';
  end if;

  select * into v_ticket
  from public.tickets
  where id = p_ticket_id
  for update;

  if not found then
    raise exception 'Ticket not found';
  end if;

  if not v_is_adm and v_ticket.user_id <> v_uid then
    raise exception 'Forbidden';
  end if;

  -- STRICT RULE: Nobody (student or admin) can reply to a closed ticket
  if v_ticket.status = 'closed' then
    raise exception 'Ticket is closed';
  end if;

  if length(v_body) > 5000 then
    raise exception 'Reply body exceeds maximum length';
  end if;

  if v_body = '' and p_attachment_id is null then
    raise exception 'Reply body or attachment is required';
  end if;

  if p_attachment_id is not null then
    select id, owner_id, purpose, ticket_id, original_filename, mime_type, size_bytes
      into v_asset
    from public.file_assets
    where id = p_attachment_id
    for update;

    if not found
       or v_asset.owner_id <> v_uid
       or v_asset.purpose <> 'ticket_attachment'
       or (v_asset.ticket_id is not null and v_asset.ticket_id <> p_ticket_id)
       or v_asset.mime_type not in ('image/png', 'image/jpeg')
       or v_asset.size_bytes > 2097152 then
      raise exception 'Forbidden: invalid ticket attachment';
    end if;

    v_att_id := v_asset.id;
    v_att_name := v_asset.original_filename;
    v_att_mime := v_asset.mime_type;
    v_att_size := v_asset.size_bytes;
  end if;

  select coalesce(nullif(trim(full_name), ''), case when v_is_adm then 'الدعم الفني' else 'طالب' end)
    into v_sender_name
  from public.profiles
  where user_id = v_uid;

  v_sender_name := coalesce(v_sender_name, case when v_is_adm then 'الدعم الفني' else 'طالب' end);

  v_next_status := case
    when v_is_adm and coalesce(p_close_after_reply, false) then 'closed'
    when v_is_adm then 'answered'
    else 'open'
  end;

  v_preview := case
    when v_body = '' then 'مرفق صورة'
    when length(v_body) > 140 then left(v_body, 140) || '…'
    else v_body
  end;

  insert into public.ticket_messages (
    ticket_id,
    sender_id,
    sender_name,
    sender_role,
    body,
    attachment_id,
    attachment_name,
    attachment_mime,
    attachment_size
  ) values (
    p_ticket_id,
    v_uid,
    v_sender_name,
    case when v_is_adm then 'admin' else 'student' end,
    v_body,
    v_att_id,
    v_att_name,
    v_att_mime,
    v_att_size
  ) returning * into v_msg;

  if v_att_id is not null then
    update public.file_assets
    set ticket_id = p_ticket_id
    where id = v_att_id;
  end if;

  update public.tickets
  set status = v_next_status,
      last_message_preview = v_preview,
      last_activity_at = v_msg.created_at,
      updated_at = v_msg.created_at
  where id = p_ticket_id
  returning * into v_ticket;

  if v_is_adm then
    if v_ticket.user_id <> v_uid then
      insert into public.notifications (user_id, title, body, link)
      values (
        v_ticket.user_id,
        'تم الرد على تذكرتك #' || v_ticket.ticket_number,
        'رد الدعم الفني على: ' || v_ticket.subject,
        '/tickets'
      );
    end if;
  else
    insert into public.notifications (user_id, title, body, link)
    select ur.user_id,
           'رد جديد على #' || v_ticket.ticket_number || ' من ' || v_sender_name,
           v_preview,
           '/tickets'
    from public.user_roles ur
    where ur.role = 'admin' and ur.user_id <> v_uid;
  end if;

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (
    v_uid,
    case when v_is_adm then 'TICKET_ANSWERED' else 'TICKET_STUDENT_REPLIED' end,
    'ticket',
    p_ticket_id::text,
    jsonb_build_object(
      'ticket_number', v_ticket.ticket_number,
      'status', v_next_status
    )
  );

  return jsonb_build_object(
    'ok', true,
    'ticket_id', v_ticket.id,
    'ticket_number', v_ticket.ticket_number,
    'status', v_ticket.status,
    'last_message_preview', v_ticket.last_message_preview,
    'last_activity_at', v_ticket.last_activity_at,
    'updated_at', v_ticket.updated_at,
    'notify_student', (v_is_adm and v_ticket.user_id <> v_uid),
    'message', jsonb_build_object(
      'id', v_msg.id,
      'sender_id', v_msg.sender_id,
      'sender_name', v_msg.sender_name,
      'sender_role', v_msg.sender_role,
      'body', v_msg.body,
      'attachment_id', v_msg.attachment_id,
      'attachment_name', v_msg.attachment_name,
      'attachment_mime', v_msg.attachment_mime,
      'attachment_size', v_msg.attachment_size,
      'created_at', v_msg.created_at
    )
  );
end;
$$;

create or replace function public.set_ticket_status(
  p_ticket_id uuid,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_ticket public.tickets%rowtype;
begin
  if not public.is_verified_admin() then
    raise exception 'Forbidden: verified admin with MFA (aal2) required';
  end if;

  if p_status not in ('open', 'closed') then
    raise exception 'Invalid ticket status';
  end if;

  select * into v_ticket
  from public.tickets
  where id = p_ticket_id
  for update;

  if not found then
    raise exception 'Ticket not found';
  end if;

  update public.tickets
  set status = p_status,
      updated_at = now()
  where id = p_ticket_id
  returning * into v_ticket;

  if v_ticket.user_id <> v_uid then
    insert into public.notifications (user_id, title, body, link)
    values (
      v_ticket.user_id,
      case
        when p_status = 'closed' then 'تم إغلاق تذكرتك #' || v_ticket.ticket_number
        else 'تمت إعادة فتح تذكرتك #' || v_ticket.ticket_number
      end,
      v_ticket.subject,
      '/tickets'
    );
  end if;

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (
    v_uid,
    case when p_status = 'closed' then 'TICKET_CLOSED' else 'TICKET_REOPENED' end,
    'ticket',
    p_ticket_id::text,
    jsonb_build_object(
      'ticket_number', v_ticket.ticket_number,
      'status', p_status
    )
  );

  return jsonb_build_object(
    'ok', true,
    'ticket_id', v_ticket.id,
    'ticket_number', v_ticket.ticket_number,
    'status', v_ticket.status,
    'updated_at', v_ticket.updated_at
  );
end;
$$;

-- Enhance change_my_academic_year so 1-time Support Bot correction also persists an in-app notification
create or replace function public.change_my_academic_year(p_year smallint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_cur smallint;
  v_used timestamptz;
  v_year_name text;
begin
  if v_uid is null then
    raise exception 'Unauthorized';
  end if;

  if p_year is null or p_year < 1 or p_year > 4 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_year');
  end if;

  select academic_year_id, academic_year_changed_at
    into v_cur, v_used
  from public.profiles
  where user_id = v_uid
  for update;

  if not found then
    raise exception 'Profile not found';
  end if;

  if v_cur = p_year then
    return jsonb_build_object('ok', false, 'reason', 'same_year');
  end if;

  if v_cur is null then
    update public.profiles
    set academic_year_id = p_year, updated_at = now()
    where user_id = v_uid;

    return jsonb_build_object('ok', true, 'initial', true, 'to_year', p_year);
  end if;

  if v_used is not null then
    return jsonb_build_object('ok', false, 'reason', 'already_used');
  end if;

  select name_ar into v_year_name from public.academic_years where id = p_year;
  v_year_name := coalesce(v_year_name, 'الفرقة ' || p_year::text);

  update public.profiles
  set academic_year_id = p_year,
      academic_year_changed_at = now(),
      updated_at = now()
  where user_id = v_uid;

  insert into public.notifications (user_id, title, body, link)
  values (
    v_uid,
    'تم تحويلك إلى ' || v_year_name || ' بنجاح',
    'تم تنفيذ طلب التصحيح التلقائي للفرقة الدراسية وإغلاق الطلب فوراً.',
    '/account'
  );

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (
    v_uid,
    'USER_YEAR_AUTO_CORRECTED',
    'user',
    v_uid::text,
    jsonb_build_object('from_year', v_cur, 'to_year', p_year)
  );

  return jsonb_build_object('ok', true, 'initial', false, 'from_year', v_cur, 'to_year', p_year);
end;
$$;

-- ============================================================================
-- 6. Strict Function EXECUTE Grants (Revoke PUBLIC / anon)
-- ============================================================================

revoke all on function public.create_ticket(text, text, text, uuid, text, uuid, uuid) from public, anon;
grant execute on function public.create_ticket(text, text, text, uuid, text, uuid, uuid) to authenticated;

revoke all on function public.reply_to_ticket(uuid, text, uuid, boolean) from public, anon;
grant execute on function public.reply_to_ticket(uuid, text, uuid, boolean) to authenticated;

revoke all on function public.set_ticket_status(uuid, text) from public, anon;
grant execute on function public.set_ticket_status(uuid, text) to authenticated;

revoke all on function public.change_my_academic_year(smallint) from public, anon;
grant execute on function public.change_my_academic_year(smallint) to authenticated;
