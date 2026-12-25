-- Etqan — Step 1 Production Hardening Migration (Staging First)
-- Scope: Auth onboarding trigger, immutable registered email, academic year lock + 1-time self-correction,
-- admin year override, server-enforced Admin MFA (aal2), and RPC execute lock-down.

-- ============================================================================
-- 1. Profiles Columns & Backfill
-- ============================================================================

alter table public.profiles
  add column if not exists email text,
  add column if not exists academic_year_changed_at timestamptz;

-- Backfill email safely from auth.users for any existing rows
update public.profiles p
set email = u.email
from auth.users u
where p.user_id = u.id
  and (p.email is null or p.email <> u.email);

-- ============================================================================
-- 2. Auto-Onboarding Trigger (Always assigns role = 'student')
-- ============================================================================

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_raw_year text := new.raw_user_meta_data->>'academic_year_id';
  v_year smallint := null;
  v_name text;
begin
  if v_raw_year ~ '^[1-4]$' then
    v_year := v_raw_year::smallint;
  end if;

  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
    nullif(trim(new.raw_user_meta_data->>'name'), ''),
    split_part(coalesce(new.email, 'student'), '@', 1)
  );

  insert into public.profiles (user_id, email, full_name, academic_year_id, avatar_url)
  values (
    new.id,
    new.email,
    v_name,
    v_year,
    nullif(trim(coalesce(new.raw_user_meta_data->>'avatar_url', new.raw_user_meta_data->>'picture', '')), '')
  )
  on conflict (user_id) do update
    set email = excluded.email,
        updated_at = now();

  insert into public.user_roles (user_id, role)
  values (new.id, 'student')
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- Keep profile email synced ONLY if Supabase Auth itself updates auth.users.email
create or replace function public.sync_auth_user_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is distinct from old.email then
    update public.profiles
    set email = new.email, updated_at = now()
    where user_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_email_updated on auth.users;
create trigger on_auth_user_email_updated
  after update of email on auth.users
  for each row execute function public.sync_auth_user_email();

-- ============================================================================
-- 3. Server-Side Admin Role + MFA (aal2) Enforcement Functions
-- ============================================================================

-- Checks ONLY auth.uid() (never accepts arbitrary client uid to prevent admin enumeration)
create or replace function public.has_admin_role()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and exists (
      select 1 from public.user_roles
      where user_id = auth.uid() and role = 'admin'
    );
$$;

-- Enforces BOTH role='admin' AND verified TOTP MFA (aal2) in JWT
create or replace function public.is_verified_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and coalesce(auth.jwt()->>'aal', '') = 'aal2'
    and exists (
      select 1 from public.user_roles
      where user_id = auth.uid() and role = 'admin'
    );
$$;

-- Harden legacy helper so direct callers cannot probe other UUIDs and always require aal2
create or replace function public.is_admin(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select uid is not null
    and uid = auth.uid()
    and public.is_verified_admin();
$$;

-- ============================================================================
-- 4. Lock Down RLS Policies for Auth, Profiles, Roles & Audit Logs (MFA Required for Admin)
-- ============================================================================

drop policy if exists "academic_years_admin_all" on public.academic_years;
create policy "academic_years_admin_all" on public.academic_years
  for all to authenticated
  using (public.is_verified_admin())
  with check (public.is_verified_admin());

drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin" on public.profiles
  for select to authenticated
  using (user_id = auth.uid() or public.is_verified_admin());

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and academic_year_changed_at is null
  );

drop policy if exists "profiles_update_own_or_admin" on public.profiles;
drop policy if exists "profiles_update_own_safe" on public.profiles;
create policy "profiles_update_own_safe" on public.profiles
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Restrict direct table UPDATE columns for authenticated users:
-- Students CANNOT update academic_year_id, academic_year_changed_at, or email directly.
revoke update on public.profiles from authenticated;
grant update (full_name, avatar_url) on public.profiles to authenticated;

drop policy if exists "user_roles_select_own_or_admin" on public.user_roles;
create policy "user_roles_select_own_or_admin" on public.user_roles
  for select to authenticated
  using (user_id = auth.uid() or public.is_verified_admin());

drop policy if exists "user_roles_admin_write" on public.user_roles;
create policy "user_roles_admin_write" on public.user_roles
  for all to authenticated
  using (public.is_verified_admin())
  with check (public.is_verified_admin());

drop policy if exists "audit_logs_admin_only" on public.audit_logs;
create policy "audit_logs_admin_only" on public.audit_logs
  for select to authenticated
  using (public.is_verified_admin());

-- ============================================================================
-- 5. Safe Academic Year Change RPC (1-Time Student Correction) & Admin Profile RPC
-- ============================================================================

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

  -- First-time onboarding pick does not consume the one-time correction
  if v_cur is null then
    update public.profiles
    set academic_year_id = p_year, updated_at = now()
    where user_id = v_uid;

    return jsonb_build_object('ok', true, 'initial', true, 'to_year', p_year);
  end if;

  if v_used is not null then
    return jsonb_build_object('ok', false, 'reason', 'already_used');
  end if;

  update public.profiles
  set academic_year_id = p_year,
      academic_year_changed_at = now(),
      updated_at = now()
  where user_id = v_uid;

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

-- Verified admins (aal2) can change a student's academic year, name, or role (NEVER email, NEVER self-demote)
create or replace function public.admin_update_user_profile(
  p_target_user_id uuid,
  p_full_name text default null,
  p_academic_year_id smallint default null,
  p_role text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_old_year smallint;
  v_old_role text;
begin
  if not public.is_verified_admin() then
    raise exception 'Forbidden: verified admin with MFA (aal2) required';
  end if;

  if p_target_user_id is null then
    raise exception 'Target user is required';
  end if;

  if p_academic_year_id is not null and (p_academic_year_id < 1 or p_academic_year_id > 4) then
    raise exception 'Invalid academic year';
  end if;

  if p_role is not null and p_role not in ('student', 'admin') then
    raise exception 'Invalid role';
  end if;

  if p_target_user_id = v_uid and p_role is not null and p_role <> 'admin' then
    raise exception 'Forbidden: admin cannot demote themselves';
  end if;

  select academic_year_id into v_old_year
  from public.profiles
  where user_id = p_target_user_id
  for update;

  if not found then
    raise exception 'Target user not found';
  end if;

  select role into v_old_role
  from public.user_roles
  where user_id = p_target_user_id;

  update public.profiles
  set full_name = coalesce(nullif(trim(p_full_name), ''), full_name),
      academic_year_id = coalesce(p_academic_year_id, academic_year_id),
      updated_at = now()
  where user_id = p_target_user_id;

  if p_role is not null and p_role is distinct from v_old_role then
    insert into public.user_roles (user_id, role, assigned_by, updated_at)
    values (p_target_user_id, p_role, v_uid, now())
    on conflict (user_id) do update
      set role = excluded.role,
          assigned_by = excluded.assigned_by,
          updated_at = now();
  end if;

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (
    v_uid,
    'ADMIN_USER_PROFILE_UPDATED',
    'user',
    p_target_user_id::text,
    jsonb_build_object(
      'old_year', v_old_year,
      'new_year', coalesce(p_academic_year_id, v_old_year),
      'old_role', v_old_role,
      'new_role', coalesce(p_role, v_old_role)
    )
  );

  return jsonb_build_object('ok', true);
end;
$$;

-- Verified admins (aal2) list users without ever exposing passwords or auth tokens
create or replace function public.admin_list_users()
returns table (
  user_id uuid,
  full_name text,
  email text,
  role text,
  academic_year_id smallint,
  academic_year_changed_at timestamptz,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_verified_admin() then
    raise exception 'Forbidden: verified admin with MFA (aal2) required';
  end if;

  return query
  select
    p.user_id,
    p.full_name,
    coalesce(p.email, u.email, ''),
    coalesce(r.role, 'student'),
    p.academic_year_id,
    p.academic_year_changed_at,
    p.created_at
  from public.profiles p
  left join auth.users u on u.id = p.user_id
  left join public.user_roles r on r.user_id = p.user_id
  order by p.created_at desc;
end;
$$;

-- ============================================================================
-- 6. Revoke PUBLIC / anon EXECUTE on All Sensitive Functions (Audit H2)
-- ============================================================================

revoke all on function public.handle_new_auth_user() from public, anon, authenticated;
revoke all on function public.sync_auth_user_email() from public, anon, authenticated;

revoke all on function public.is_admin(uuid) from public, anon, authenticated;
revoke all on function public.has_admin_role() from public, anon;
grant execute on function public.has_admin_role() to authenticated;

revoke all on function public.is_verified_admin() from public, anon;
grant execute on function public.is_verified_admin() to authenticated;

revoke all on function public.change_my_academic_year(smallint) from public, anon;
grant execute on function public.change_my_academic_year(smallint) to authenticated;

revoke all on function public.admin_update_user_profile(uuid, text, smallint, text) from public, anon;
grant execute on function public.admin_update_user_profile(uuid, text, smallint, text) to authenticated;

revoke all on function public.admin_list_users() from public, anon;
grant execute on function public.admin_list_users() to authenticated;

revoke all on function public.start_attempt(uuid) from public, anon;
grant execute on function public.start_attempt(uuid) to authenticated;

revoke all on function public.save_attempt_answers(uuid, jsonb, integer) from public, anon;
grant execute on function public.save_attempt_answers(uuid, jsonb, integer) to authenticated;

revoke all on function public.submit_attempt(uuid, jsonb, integer) from public, anon;
grant execute on function public.submit_attempt(uuid, jsonb, integer) to authenticated;

revoke all on function public.grade_essay_answer(uuid, uuid, numeric, text, text) from public, anon;
grant execute on function public.grade_essay_answer(uuid, uuid, numeric, text, text) to authenticated;

revoke all on function public.reply_to_ticket(uuid, text, text) from public, anon;
grant execute on function public.reply_to_ticket(uuid, text, text) to authenticated;

-- ============================================================================
-- SAFE FIRST-ADMIN PROMOTION RUNBOOK (Run manually ONCE in Supabase SQL Editor)
-- ============================================================================
-- 1. Sign in with your Google/email account on the app first so auth.users + profiles + user_roles are created.
-- 2. Find your user_id in Supabase Dashboard -> Authentication -> Users.
-- 3. Run ONCE in SQL Editor (never commit your real UUID):
--      update public.user_roles set role = 'admin', updated_at = now()
--      where user_id = '00000000-0000-0000-0000-000000000000';
-- 4. Sign back in, open /account (or /admin), and enroll TOTP MFA (Authenticator app).
--    Server RLS & Worker will enforce aal2 immediately.
