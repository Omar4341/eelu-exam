-- ============================================================================
-- Migration 0013: Verified Admin (aal2) SOC Clear RPC
-- - Allows verified MFA (aal2) admins to clear SOC logs/alerts (or all SOC records)
--   from the SOC dashboard with explicit server-side authorization.
-- - Strictly refuses anon, students, and aal1 admins without MFA.
-- - Preserves soc_rules intact and writes an immutable SOC_CLEARED record to audit_logs.
-- ============================================================================

create or replace function public.soc_clear_records(
  p_scope text default 'events_and_alerts'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_scope text := lower(trim(coalesce(p_scope, 'events_and_alerts')));
  v_deleted_alerts integer := 0;
  v_deleted_events integer := 0;
  v_deleted_bans integer := 0;
  v_unbanned_user_ids uuid[] := '{}';
begin
  if not public.is_verified_admin() then
    raise exception 'Forbidden: verified admin with MFA (aal2) required';
  end if;

  if v_scope not in ('events_and_alerts', 'all') then
    raise exception 'Invalid clear scope: expected events_and_alerts or all'
      using errcode = '22023';
  end if;

  delete from public.soc_alerts;
  get diagnostics v_deleted_alerts = row_count;

  delete from public.soc_events;
  get diagnostics v_deleted_events = row_count;

  if v_scope = 'all' then
    select coalesce(array_agg(distinct target_user_id), '{}')
      into v_unbanned_user_ids
    from public.soc_bans
    where target_type = 'user'
      and status = 'active'
      and target_user_id is not null;

    delete from public.soc_bans;
    get diagnostics v_deleted_bans = row_count;

    delete from public.soc_cleanup_logs;
  end if;

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (
    v_uid,
    'SOC_CLEARED',
    'soc',
    v_scope,
    jsonb_build_object(
      'scope', v_scope,
      'deleted_events', v_deleted_events,
      'deleted_alerts', v_deleted_alerts,
      'deleted_bans', v_deleted_bans
    )
  );

  return jsonb_build_object(
    'ok', true,
    'scope', v_scope,
    'deleted_events', v_deleted_events,
    'deleted_alerts', v_deleted_alerts,
    'deleted_bans', v_deleted_bans,
    'unbanned_user_ids', to_jsonb(v_unbanned_user_ids)
  );
end;
$$;

revoke all on function public.soc_clear_records(text) from public, anon;
grant execute on function public.soc_clear_records(text) to authenticated;
