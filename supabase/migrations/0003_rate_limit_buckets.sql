-- EELU EXAMS — Step 1 Addendum: Persistent Service-Role Atomic Rate Limiting
-- Security properties:
-- 1. Stores ONLY SHA-256 hashed keys (never raw emails or raw IPs).
-- 2. Accessible ONLY by `service_role` (RLS enabled with zero policies + REVOKE ALL from public/anon/authenticated).
-- 3. Atomic single-statement upsert (`INSERT ... ON CONFLICT DO UPDATE`) prevents race conditions across Worker isolates.
-- 4. Automatic cleanup of expired buckets + dedicated cleanup function.

create table if not exists public.rate_limit_buckets (
  key_hash text primary key check (length(key_hash) = 64 and key_hash ~ '^[0-9a-f]+$'),
  window_start timestamptz not null default now(),
  window_seconds integer not null check (window_seconds > 0 and window_seconds <= 86400),
  hit_count integer not null default 1 check (hit_count >= 1),
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_rate_limit_buckets_expires_at
  on public.rate_limit_buckets (expires_at);

alter table public.rate_limit_buckets enable row level security;

-- Lock table completely to service_role (zero access for public, anon, or authenticated)
revoke all on table public.rate_limit_buckets from public, anon, authenticated;
grant select, insert, update, delete on table public.rate_limit_buckets to service_role;

-- Atomic rate-limit consumer with bounded cleanup of expired rows
create or replace function public.consume_rate_limit(
  p_key_hash text,
  p_max_requests integer,
  p_window_seconds integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_window interval;
  v_count integer;
  v_expires timestamptz;
  v_allowed boolean;
  v_retry_after integer;
begin
  if p_key_hash is null or length(p_key_hash) <> 64 or p_key_hash !~ '^[0-9a-f]+$' then
    raise exception 'Invalid rate limit key hash';
  end if;
  if p_max_requests is null or p_max_requests < 1 or p_max_requests > 10000 then
    raise exception 'Invalid max requests';
  end if;
  if p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'Invalid window seconds';
  end if;

  v_window := make_interval(secs => p_window_seconds);

  -- Opportunistically prune up to 100 expired rows so table stays tiny
  delete from public.rate_limit_buckets
  where key_hash in (
    select key_hash
    from public.rate_limit_buckets
    where expires_at <= v_now
      and key_hash <> p_key_hash
    limit 100
  );

  insert into public.rate_limit_buckets (key_hash, window_start, window_seconds, hit_count, expires_at, updated_at)
  values (p_key_hash, v_now, p_window_seconds, 1, v_now + v_window, v_now)
  on conflict (key_hash) do update
    set window_start = case
          when public.rate_limit_buckets.expires_at <= v_now then v_now
          else public.rate_limit_buckets.window_start
        end,
        window_seconds = case
          when public.rate_limit_buckets.expires_at <= v_now then p_window_seconds
          else public.rate_limit_buckets.window_seconds
        end,
        expires_at = case
          when public.rate_limit_buckets.expires_at <= v_now then v_now + v_window
          else public.rate_limit_buckets.expires_at
        end,
        hit_count = case
          when public.rate_limit_buckets.expires_at <= v_now then 1
          else public.rate_limit_buckets.hit_count + 1
        end,
        updated_at = v_now
  returning hit_count, expires_at into v_count, v_expires;

  v_allowed := v_count <= p_max_requests;
  v_retry_after := case
    when v_allowed then 0
    else greatest(1, ceil(extract(epoch from (v_expires - v_now)))::integer)
  end;

  return jsonb_build_object(
    'allowed', v_allowed,
    'remaining', greatest(0, p_max_requests - v_count),
    'retry_after_sec', v_retry_after
  );
end;
$$;

-- Dedicated cleanup function (can also be called by scheduled Worker Cron)
create or replace function public.cleanup_expired_rate_limits()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  delete from public.rate_limit_buckets
  where expires_at <= now();
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

-- Strictly service_role ONLY — anon and authenticated CANNOT invoke these functions
revoke all on function public.consume_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text, integer, integer) to service_role;

revoke all on function public.cleanup_expired_rate_limits() from public, anon, authenticated;
grant execute on function public.cleanup_expired_rate_limits() to service_role;
