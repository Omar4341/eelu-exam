-- Etqan — Step 6 Production Hardening Migration: Real Server-Side SOC, Detection Rules, Ban Enforcement & Scheduled Cleanup
-- Security guarantees:
-- 1. All 5 SOC tables (`soc_rules`, `soc_events`, `soc_alerts`, `soc_bans`, `soc_cleanup_logs`) have RLS enabled.
-- 2. Direct client INSERT/UPDATE/DELETE is REVOKED on ALL SOC tables; `SELECT` is strictly `public.is_verified_admin()` (MFA `aal2`).
-- 3. `soc_ingest_event`, `soc_check_ban`, and `soc_cleanup_old_records` are `service_role` ONLY (Worker / Cron).
-- 4. Metadata sanitizer strips passwords, tokens, cookies, and API keys at the database layer before storing any event.
-- 5. Active user bans are enforced directly in Postgres via BEFORE INSERT triggers on `attempts`, `tickets`, and `ticket_messages`,
--    AND in Cloudflare Worker for both User and IP bans.
-- 6. Admins CANNOT ban themselves or end their own session.

-- ============================================================================
-- 1. SOC Tables & Default Detection Rules
-- ============================================================================

create table if not exists public.soc_rules (
  id uuid primary key default gen_random_uuid(),
  rule_key text not null unique check (
    rule_key in (
      'repeated_failed_logins',
      'many_accounts_one_ip',
      'dual_device_exam',
      'repeated_unauthorized',
      'request_flooding'
    )
  ),
  title_ar text not null,
  description_ar text not null,
  severity text not null check (severity in ('critical', 'high', 'medium', 'low')),
  threshold integer not null check (threshold >= 1 and threshold <= 10000),
  window_minutes integer not null check (window_minutes >= 1 and window_minutes <= 1440),
  enabled boolean not null default true,
  what_to_do_ar text[] not null default '{}',
  updated_at timestamptz not null default now()
);

insert into public.soc_rules (rule_key, title_ar, description_ar, severity, threshold, window_minutes, enabled, what_to_do_ar)
values
  (
    'repeated_failed_logins',
    'تكرار فشل تسجيل الدخول',
    'رصد محاولات دخول فاشلة متكررة على نفس الحساب أو من نفس عنوان الـ IP.',
    'high',
    5,
    15,
    true,
    array[
      'تحقق من عنوان الـ IP في سجل الأحداث لمعرفة إذا كانت المحاولات من جهاز الطالب أم من مصدر خارجي.',
      'في حال استمرار المحاولات، قم بقفل الحساب مؤقتاً أو حظر عنوان الـ IP لمدة 24 ساعة.',
      'تواصل مع الطالب للتأكد من عدم محاولة اختراق حسابه وتنبيهه لتغيير كلمة المرور.'
    ]
  ),
  (
    'many_accounts_one_ip',
    'تعدد الحسابات من نفس الـ IP',
    'اكتشاف تسجيل دخول عدة حسابات مختلفة من عنوان IP واحد خلال فترة قصيرة.',
    'medium',
    4,
    30,
    true,
    array[
      'تأكد أولاً إذا كان الـ IP يعود لشبكة الجامعة أو معمل حاسب مشترك.',
      'راجع أوقات بدء الاختبارات لهذه الحسابات للتأكد من عدم وجود حل جماعي من نفس الجهاز.',
      'إذا كان النشاط مشبوهاً، علّم التنبيه «قيد التحقيق» أو احظر عنوان الـ IP مؤقتاً.'
    ]
  ),
  (
    'dual_device_exam',
    'نفس الحساب على جهازين أثناء الاختبار',
    'رصد استخدام حساب طالب واحد من جهازين أو متصفحين مختلفين خلال محاولة اختبار جارية.',
    'critical',
    2,
    60,
    true,
    array[
      'راجع تفاصيل الجهازين والـ IP المرتبطين بالمحاولة الجارية فوراً.',
      'قم بإنهاء الجلسات النشطة للطالب وإخطاره لتجنب مشاركة الحساب.',
      'في حال تكرار الواقعة، أنهِ المحاولة الجارية واحفظ ملاحظة في سجل التنبيه.'
    ]
  ),
  (
    'repeated_unauthorized',
    'تكرار محاولات الوصول غير المصرح به',
    'محاولات متكررة لفتح صفحات الأدمن أو قراءة بيانات طلاب آخرين أو مفاتيح الإجابة.',
    'critical',
    3,
    10,
    true,
    array[
      'تأكد من أن جميع المحاولات تم رفضها بالكامل (النتيجة: محظور/فشل).',
      'راجع جدول الأحداث للمستخدم لتحديد المسارات التي حاول الوصول إليها.',
      'نفّذ حظر مؤقت أو دائم للحساب وعنوان الـ IP وأنهِ جميع جلساته فوراً.'
    ]
  ),
  (
    'request_flooding',
    'إغراق الطلبات (Request Flooding)',
    'معدل طلبات مرتفع بشكل غير طبيعي من مستخدم أو IP خلال دقيقة واحدة.',
    'high',
    60,
    1,
    true,
    array[
      'تحقق من نوع الطلبات المتكررة (تسجيل دخول، تصدير، أو حفظ إجابات متكرر بشكل آلي).',
      'نفّذ حظر مؤقت لعنوان الـ IP لحماية استقرار المنصة للطلاب الآخرين.',
      'راقب السجل لمدة 15 دقيقة بعد الحظر للتأكد من توقف الإغراق.'
    ]
  )
on conflict (rule_key) do nothing;

create table if not exists public.soc_events (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid references auth.users(id) on delete set null,
  actor_name text,
  actor_email text,
  ip_address text,
  device_info text,
  action text not null check (
    action in (
      'login_success',
      'login_failure',
      'account_lockout',
      'password_changed',
      'permission_denied',
      'session_anomaly',
      'upload_rejected',
      'admin_action',
      'data_export',
      'exam_start',
      'exam_submit'
    )
  ),
  result text not null check (result in ('success', 'failure', 'blocked')),
  severity text not null check (severity in ('critical', 'high', 'medium', 'low')),
  summary text not null,
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists idx_soc_events_created_at on public.soc_events (created_at desc);
create index if not exists idx_soc_events_action_created on public.soc_events (action, created_at desc);
create index if not exists idx_soc_events_user_created on public.soc_events (user_id, created_at desc) where user_id is not null;
create index if not exists idx_soc_events_ip_created on public.soc_events (ip_address, created_at desc) where ip_address is not null;
create index if not exists idx_soc_events_severity_created on public.soc_events (severity, created_at desc);

create table if not exists public.soc_alerts (
  id uuid primary key default gen_random_uuid(),
  rule_key text not null references public.soc_rules(rule_key),
  title_ar text not null,
  summary_ar text not null,
  severity text not null check (severity in ('critical', 'high', 'medium', 'low')),
  status text not null default 'new' check (status in ('new', 'investigating', 'resolved', 'false_positive')),
  target_user_id uuid references auth.users(id) on delete set null,
  target_user_name text,
  target_ip text,
  event_count integer not null default 1,
  related_event_ids uuid[] not null default '{}',
  notes text not null default '',
  what_to_do_ar text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_by text
);

create index if not exists idx_soc_alerts_status_created on public.soc_alerts (status, created_at desc);
create index if not exists idx_soc_alerts_created_at on public.soc_alerts (created_at desc);
create index if not exists idx_soc_alerts_dedup_user on public.soc_alerts (rule_key, target_user_id)
  where status in ('new', 'investigating') and target_user_id is not null;
create index if not exists idx_soc_alerts_dedup_ip on public.soc_alerts (rule_key, target_ip)
  where status in ('new', 'investigating') and target_ip is not null;

create table if not exists public.soc_bans (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('user', 'ip')),
  target_user_id uuid references auth.users(id) on delete cascade,
  target_user_name text,
  target_ip text,
  reason text not null check (length(trim(reason)) between 1 and 500),
  is_permanent boolean not null default false,
  expires_at timestamptz,
  status text not null default 'active' check (status in ('active', 'revoked', 'expired')),
  created_by uuid references auth.users(id) on delete set null,
  created_by_name text not null default '',
  created_at timestamptz not null default now(),
  revoked_by uuid references auth.users(id) on delete set null,
  revoked_by_name text,
  revoked_at timestamptz,
  revoke_reason text,
  constraint soc_bans_target_consistency check (
    (target_type = 'user' and target_user_id is not null and target_ip is null)
    or (target_type = 'ip' and target_ip is not null and target_user_id is null)
  )
);

create index if not exists idx_soc_bans_active_user on public.soc_bans (target_user_id) where status = 'active';
create index if not exists idx_soc_bans_active_ip on public.soc_bans (target_ip) where status = 'active';
create index if not exists idx_soc_bans_status_created on public.soc_bans (status, created_at desc);

create table if not exists public.soc_cleanup_logs (
  id uuid primary key default gen_random_uuid(),
  ran_at timestamptz not null default now(),
  deleted_normal_events integer not null default 0,
  deleted_critical_events integer not null default 0,
  deleted_alerts integer not null default 0,
  expired_bans_marked integer not null default 0,
  deleted_old_bans integer not null default 0
);

-- ============================================================================
-- 2. Strict RLS & Grants on ALL SOC Tables (Verified Admin aal2 SELECT ONLY)
-- ============================================================================

alter table public.soc_rules enable row level security;
alter table public.soc_events enable row level security;
alter table public.soc_alerts enable row level security;
alter table public.soc_bans enable row level security;
alter table public.soc_cleanup_logs enable row level security;

revoke all on table public.soc_rules, public.soc_events, public.soc_alerts, public.soc_bans, public.soc_cleanup_logs
  from public, anon, authenticated;

grant select on table public.soc_rules, public.soc_events, public.soc_alerts, public.soc_bans, public.soc_cleanup_logs
  to authenticated;

grant all on table public.soc_rules, public.soc_events, public.soc_alerts, public.soc_bans, public.soc_cleanup_logs
  to service_role;

drop policy if exists "soc_rules_admin_select" on public.soc_rules;
create policy "soc_rules_admin_select" on public.soc_rules
  for select to authenticated using (public.is_verified_admin());

drop policy if exists "soc_events_admin_select" on public.soc_events;
create policy "soc_events_admin_select" on public.soc_events
  for select to authenticated using (public.is_verified_admin());

drop policy if exists "soc_alerts_admin_select" on public.soc_alerts;
create policy "soc_alerts_admin_select" on public.soc_alerts
  for select to authenticated using (public.is_verified_admin());

drop policy if exists "soc_bans_admin_select" on public.soc_bans;
create policy "soc_bans_admin_select" on public.soc_bans
  for select to authenticated using (public.is_verified_admin());

drop policy if exists "soc_cleanup_logs_admin_select" on public.soc_cleanup_logs;
create policy "soc_cleanup_logs_admin_select" on public.soc_cleanup_logs
  for select to authenticated using (public.is_verified_admin());

-- ============================================================================
-- 3. Metadata Sanitizer (NEVER Persist Passwords, Tokens, or Secrets)
-- ============================================================================

create or replace function public.soc_sanitize_metadata(p_meta jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_result jsonb := '{}'::jsonb;
  v_k text;
  v_v jsonb;
begin
  if p_meta is null or jsonb_typeof(p_meta) <> 'object' then
    return '{}'::jsonb;
  end if;

  for v_k, v_v in select key, value from jsonb_each(p_meta)
  loop
    if v_k ~* '(password|passwd|secret|token|cookie|authorization|jwt|apikey|api_key)' then
      continue;
    end if;
    if jsonb_typeof(v_v) = 'object' then
      v_result := v_result || jsonb_build_object(v_k, public.soc_sanitize_metadata(v_v));
    else
      v_result := v_result || jsonb_build_object(v_k, v_v);
    end if;
  end loop;

  return v_result;
end;
$$;

-- ============================================================================
-- 4. Server-Side Ban Enforcement (Worker Lookup + Postgres Write Triggers)
-- ============================================================================

create or replace function public.soc_check_ban(
  p_user_id uuid default null,
  p_ip text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ban public.soc_bans%rowtype;
begin
  select * into v_ban
  from public.soc_bans
  where status = 'active'
    and (is_permanent = true or expires_at > now())
    and (
      (p_user_id is not null and target_type = 'user' and target_user_id = p_user_id)
      or (p_ip is not null and trim(p_ip) <> '' and target_type = 'ip' and target_ip = trim(p_ip))
    )
  order by is_permanent desc, created_at desc
  limit 1;

  if not found then
    return jsonb_build_object('banned', false);
  end if;

  return jsonb_build_object(
    'banned', true,
    'ban_id', v_ban.id,
    'target_type', v_ban.target_type,
    'reason', v_ban.reason,
    'is_permanent', v_ban.is_permanent,
    'expires_at', v_ban.expires_at
  );
end;
$$;

create or replace function public.enforce_soc_user_ban()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_target_uid uuid;
begin
  -- Verified admins are never blocked by student ban triggers
  if public.is_verified_admin() then
    return new;
  end if;

  if tg_table_name = 'ticket_messages' then
    v_target_uid := new.sender_id;
  else
    v_target_uid := new.user_id;
  end if;

  if v_target_uid is not null and exists (
    select 1 from public.soc_bans
    where target_type = 'user'
      and target_user_id = v_target_uid
      and status = 'active'
      and (is_permanent = true or expires_at > now())
  ) then
    raise exception 'Forbidden: account is currently banned by security policy';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_attempts_enforce_soc_ban on public.attempts;
create trigger trg_attempts_enforce_soc_ban
  before insert on public.attempts
  for each row execute function public.enforce_soc_user_ban();

drop trigger if exists trg_tickets_enforce_soc_ban on public.tickets;
create trigger trg_tickets_enforce_soc_ban
  before insert on public.tickets
  for each row execute function public.enforce_soc_user_ban();

drop trigger if exists trg_ticket_messages_enforce_soc_ban on public.ticket_messages;
create trigger trg_ticket_messages_enforce_soc_ban
  before insert on public.ticket_messages
  for each row execute function public.enforce_soc_user_ban();

-- ============================================================================
-- 5. Server-Only Event Ingestion & 5-Rule Detection Engine (`service_role` ONLY)
-- ============================================================================

create or replace function public.soc_upsert_alert(
  p_rule public.soc_rules,
  p_target_user_id uuid,
  p_target_user_name text,
  p_target_ip text,
  p_event_id uuid,
  p_count integer,
  p_summary text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing_id uuid;
  v_alert_id uuid;
begin
  select id into v_existing_id
  from public.soc_alerts
  where rule_key = p_rule.rule_key
    and status in ('new', 'investigating')
    and (
      (p_target_user_id is not null and target_user_id = p_target_user_id)
      or (p_target_user_id is null and p_target_ip is not null and target_ip = p_target_ip)
    )
    and updated_at >= now() - make_interval(mins => greatest(p_rule.window_minutes * 2, 30))
  order by updated_at desc
  limit 1;

  if v_existing_id is not null then
    update public.soc_alerts
    set event_count = greatest(event_count + 1, p_count),
        summary_ar = p_summary,
        related_event_ids = (
          select array_agg(x)
          from (
            select unnest(array_prepend(p_event_id, related_event_ids)) as x
            limit 50
          ) sub
        ),
        updated_at = now()
    where id = v_existing_id
    returning id into v_alert_id;
  else
    insert into public.soc_alerts (
      rule_key,
      title_ar,
      summary_ar,
      severity,
      status,
      target_user_id,
      target_user_name,
      target_ip,
      event_count,
      related_event_ids,
      what_to_do_ar
    ) values (
      p_rule.rule_key,
      p_rule.title_ar,
      p_summary,
      p_rule.severity,
      'new',
      p_target_user_id,
      p_target_user_name,
      p_target_ip,
      p_count,
      array[p_event_id],
      p_rule.what_to_do_ar
    ) returning id into v_alert_id;
  end if;

  return v_alert_id;
end;
$$;

create or replace function public.soc_ingest_event(
  p_action text,
  p_result text,
  p_summary text,
  p_severity text default null,
  p_user_id uuid default null,
  p_actor_name text default null,
  p_actor_email text default null,
  p_ip_address text default null,
  p_device_info text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sev text;
  v_ip text := nullif(trim(coalesce(p_ip_address, '')), '');
  v_dev text := nullif(trim(coalesce(p_device_info, '')), '');
  v_actor_name text := nullif(trim(coalesce(p_actor_name, '')), '');
  v_actor_email text := nullif(trim(coalesce(p_actor_email, '')), '');
  v_clean_meta jsonb := public.soc_sanitize_metadata(p_metadata);
  v_ev public.soc_events%rowtype;
  v_rule public.soc_rules%rowtype;
  v_cnt integer;
  v_triggered text[] := '{}';
begin
  v_sev := coalesce(
    nullif(lower(trim(coalesce(p_severity, ''))), ''),
    case
      when p_result = 'blocked' then 'high'
      when p_result = 'failure' then 'medium'
      else 'low'
    end
  );

  if p_user_id is not null and (v_actor_name is null or v_actor_email is null) then
    select coalesce(v_actor_name, full_name), coalesce(v_actor_email, email)
      into v_actor_name, v_actor_email
    from public.profiles
    where user_id = p_user_id;
  end if;

  insert into public.soc_events (
    user_id, actor_name, actor_email, ip_address, device_info,
    action, result, severity, summary, metadata
  ) values (
    p_user_id,
    v_actor_name,
    v_actor_email,
    v_ip,
    v_dev,
    p_action,
    p_result,
    v_sev,
    left(trim(coalesce(p_summary, p_action)), 500),
    v_clean_meta
  ) returning * into v_ev;

  -- Rule 1: repeated_failed_logins
  if p_action = 'login_failure' then
    select * into v_rule from public.soc_rules where rule_key = 'repeated_failed_logins' and enabled = true;
    if found then
      select count(*) into v_cnt
      from public.soc_events
      where action = 'login_failure'
        and created_at >= now() - make_interval(mins => v_rule.window_minutes)
        and (
          (p_user_id is not null and user_id = p_user_id)
          or (p_user_id is null and v_ip is not null and ip_address = v_ip)
        );
      if v_cnt >= v_rule.threshold then
        perform public.soc_upsert_alert(
          v_rule, p_user_id, v_actor_name, v_ip, v_ev.id, v_cnt,
          format('تم رصد %s محاولة دخول فاشلة خلال %s دقيقة.', v_cnt, v_rule.window_minutes)
        );
        v_triggered := array_append(v_triggered, v_rule.rule_key);
      end if;
    end if;
  end if;

  -- Rule 2: many_accounts_one_ip
  if p_action = 'login_success' and v_ip is not null and p_user_id is not null then
    select * into v_rule from public.soc_rules where rule_key = 'many_accounts_one_ip' and enabled = true;
    if found then
      select count(distinct user_id) into v_cnt
      from public.soc_events
      where action = 'login_success'
        and ip_address = v_ip
        and user_id is not null
        and created_at >= now() - make_interval(mins => v_rule.window_minutes);
      if v_cnt >= v_rule.threshold then
        perform public.soc_upsert_alert(
          v_rule, null, null, v_ip, v_ev.id, v_cnt,
          format('تم تسجيل دخول %s حسابات مختلفة من نفس عنوان IP (%s) خلال %s دقيقة.', v_cnt, v_ip, v_rule.window_minutes)
        );
        v_triggered := array_append(v_triggered, v_rule.rule_key);
      end if;
    end if;
  end if;

  -- Rule 3: dual_device_exam
  if p_action = 'exam_start' and p_user_id is not null then
    select * into v_rule from public.soc_rules where rule_key = 'dual_device_exam' and enabled = true;
    if found then
      select count(distinct coalesce(device_info, 'unknown') || '|' || coalesce(ip_address, 'unknown')) into v_cnt
      from public.soc_events
      where action = 'exam_start'
        and user_id = p_user_id
        and created_at >= now() - make_interval(mins => v_rule.window_minutes);
      if v_cnt >= v_rule.threshold then
        perform public.soc_upsert_alert(
          v_rule, p_user_id, v_actor_name, v_ip, v_ev.id, v_cnt,
          format('تم رصد استخدام نفس الحساب من %s أجهزة/جلسات مختلفة أثناء الاختبار خلال %s دقيقة.', v_cnt, v_rule.window_minutes)
        );
        v_triggered := array_append(v_triggered, v_rule.rule_key);
      end if;
    end if;
  end if;

  -- Rule 4: repeated_unauthorized
  if p_action in ('permission_denied', 'upload_rejected') then
    select * into v_rule from public.soc_rules where rule_key = 'repeated_unauthorized' and enabled = true;
    if found then
      select count(*) into v_cnt
      from public.soc_events
      where action in ('permission_denied', 'upload_rejected')
        and created_at >= now() - make_interval(mins => v_rule.window_minutes)
        and (
          (p_user_id is not null and user_id = p_user_id)
          or (p_user_id is null and v_ip is not null and ip_address = v_ip)
        );
      if v_cnt >= v_rule.threshold then
        perform public.soc_upsert_alert(
          v_rule, p_user_id, v_actor_name, v_ip, v_ev.id, v_cnt,
          format('تم رصد %s محاولات وصول أو رفع غير مصرح به خلال %s دقيقة.', v_cnt, v_rule.window_minutes)
        );
        v_triggered := array_append(v_triggered, v_rule.rule_key);
      end if;
    end if;
  end if;

  -- Rule 5: request_flooding
  if v_ip is not null or p_user_id is not null then
    select * into v_rule from public.soc_rules where rule_key = 'request_flooding' and enabled = true;
    if found then
      select count(*) into v_cnt
      from public.soc_events
      where created_at >= now() - make_interval(mins => v_rule.window_minutes)
        and (
          (v_ip is not null and ip_address = v_ip)
          or (v_ip is null and p_user_id is not null and user_id = p_user_id)
        );
      if v_cnt >= v_rule.threshold then
        perform public.soc_upsert_alert(
          v_rule, p_user_id, v_actor_name, v_ip, v_ev.id, v_cnt,
          format('تم رصد إغراق طلبات (%s حدث خلال %s دقيقة).', v_cnt, v_rule.window_minutes)
        );
        v_triggered := array_append(v_triggered, v_rule.rule_key);
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'event_id', v_ev.id,
    'created_at', v_ev.created_at,
    'triggered_rules', to_jsonb(v_triggered)
  );
end;
$$;

-- ============================================================================
-- 6. Verified Admin (aal2) SOC Action RPCs
-- ============================================================================

create or replace function public.soc_update_alert(
  p_alert_id uuid,
  p_status text default null,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_admin_name text;
  v_alert public.soc_alerts%rowtype;
begin
  if not public.is_verified_admin() then
    raise exception 'Forbidden: verified admin with MFA (aal2) required';
  end if;

  if p_status is not null and p_status not in ('new', 'investigating', 'resolved', 'false_positive') then
    raise exception 'Invalid alert status';
  end if;

  select coalesce(nullif(trim(full_name), ''), 'الأدمن') into v_admin_name
  from public.profiles where user_id = v_uid;

  update public.soc_alerts
  set status = coalesce(p_status, status),
      notes = coalesce(p_notes, notes),
      resolved_by = case
        when p_status in ('resolved', 'false_positive') then v_admin_name
        else resolved_by
      end,
      updated_at = now()
  where id = p_alert_id
  returning * into v_alert;

  if not found then
    raise exception 'Alert not found';
  end if;

  insert into public.soc_events (user_id, actor_name, action, result, severity, summary, metadata)
  values (
    v_uid,
    v_admin_name,
    'admin_action',
    'success',
    'low',
    'تحديث تنبيه SOC (' || v_alert.title_ar || ') إلى حالة: ' || v_alert.status,
    jsonb_build_object('alert_id', p_alert_id, 'status', v_alert.status)
  );

  return jsonb_build_object('ok', true, 'alert', to_jsonb(v_alert));
end;
$$;

create or replace function public.soc_create_ban(
  p_target_type text,
  p_target_user_id uuid default null,
  p_target_ip text default null,
  p_reason text default '',
  p_is_permanent boolean default false,
  p_duration_hours integer default 24
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_admin_name text;
  v_target_name text := null;
  v_ip text := nullif(trim(coalesce(p_target_ip, '')), '');
  v_reason text := trim(coalesce(p_reason, ''));
  v_expires timestamptz := null;
  v_ban public.soc_bans%rowtype;
begin
  if not public.is_verified_admin() then
    raise exception 'Forbidden: verified admin with MFA (aal2) required';
  end if;

  if length(v_reason) < 1 or length(v_reason) > 500 then
    raise exception 'Ban reason must be between 1 and 500 characters';
  end if;

  if p_target_type not in ('user', 'ip') then
    raise exception 'Invalid ban target type';
  end if;

  if p_target_type = 'user' then
    if p_target_user_id is null then
      raise exception 'Target user is required';
    end if;
    -- STRICT SECURITY RULE: Admin can NEVER ban themselves
    if p_target_user_id = v_uid then
      raise exception 'Forbidden: admin cannot ban themselves';
    end if;
    select coalesce(nullif(trim(full_name), ''), email, p_target_user_id::text) into v_target_name
    from public.profiles where user_id = p_target_user_id;
    v_ip := null;
  else
    if v_ip is null or length(v_ip) > 64 or not (v_ip ~ '^[0-9a-fA-F:.]+$') then
      raise exception 'Valid IP address is required';
    end if;
    p_target_user_id := null;
  end if;

  if not coalesce(p_is_permanent, false) then
    v_expires := now() + make_interval(hours => greatest(1, least(coalesce(p_duration_hours, 24), 8760)));
  end if;

  select coalesce(nullif(trim(full_name), ''), 'الأدمن') into v_admin_name
  from public.profiles where user_id = v_uid;

  insert into public.soc_bans (
    target_type, target_user_id, target_user_name, target_ip,
    reason, is_permanent, expires_at, status,
    created_by, created_by_name
  ) values (
    p_target_type, p_target_user_id, v_target_name, v_ip,
    v_reason, coalesce(p_is_permanent, false), v_expires, 'active',
    v_uid, v_admin_name
  ) returning * into v_ban;

  -- Immediately revoke active auth sessions for banned user
  if p_target_type = 'user' and p_target_user_id is not null then
    delete from auth.sessions where user_id = p_target_user_id;
    update auth.refresh_tokens set revoked = true where user_id = p_target_user_id::text and revoked = false;
  end if;

  insert into public.soc_events (user_id, actor_name, ip_address, action, result, severity, summary, metadata)
  values (
    v_uid,
    v_admin_name,
    v_ip,
    'admin_action',
    'success',
    'high',
    'تطبيق حظر ' || case when v_ban.is_permanent then 'دائم' else 'مؤقت' end || ' على ' ||
      coalesce(v_target_name, v_ip, 'هدف') || ' — السبب: ' || v_reason,
    jsonb_build_object(
      'ban_id', v_ban.id,
      'target_type', p_target_type,
      'target_user_id', p_target_user_id,
      'target_ip', v_ip,
      'is_permanent', v_ban.is_permanent
    )
  );

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (
    v_uid,
    'SOC_BAN_CREATED',
    p_target_type,
    coalesce(p_target_user_id::text, v_ip),
    jsonb_build_object('ban_id', v_ban.id, 'reason', v_reason, 'is_permanent', v_ban.is_permanent)
  );

  return jsonb_build_object('ok', true, 'ban', to_jsonb(v_ban));
end;
$$;

create or replace function public.soc_revoke_ban(
  p_ban_id uuid,
  p_revoke_reason text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_admin_name text;
  v_reason text := coalesce(nullif(trim(coalesce(p_revoke_reason, '')), ''), 'تم رفع الحظر بواسطة الأدمن');
  v_ban public.soc_bans%rowtype;
begin
  if not public.is_verified_admin() then
    raise exception 'Forbidden: verified admin with MFA (aal2) required';
  end if;

  select coalesce(nullif(trim(full_name), ''), 'الأدمن') into v_admin_name
  from public.profiles where user_id = v_uid;

  update public.soc_bans
  set status = 'revoked',
      revoked_by = v_uid,
      revoked_by_name = v_admin_name,
      revoked_at = now(),
      revoke_reason = v_reason
  where id = p_ban_id
  returning * into v_ban;

  if not found then
    raise exception 'Ban not found';
  end if;

  insert into public.soc_events (user_id, actor_name, ip_address, action, result, severity, summary, metadata)
  values (
    v_uid,
    v_admin_name,
    v_ban.target_ip,
    'admin_action',
    'success',
    'medium',
    'رفع الحظر عن ' || coalesce(v_ban.target_user_name, v_ban.target_ip, 'هدف'),
    jsonb_build_object('ban_id', p_ban_id, 'revoke_reason', v_reason)
  );

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (
    v_uid,
    'SOC_BAN_REVOKED',
    v_ban.target_type,
    coalesce(v_ban.target_user_id::text, v_ban.target_ip),
    jsonb_build_object('ban_id', p_ban_id, 'revoke_reason', v_reason)
  );

  return jsonb_build_object('ok', true, 'ban', to_jsonb(v_ban));
end;
$$;

create or replace function public.soc_end_user_sessions(p_target_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_admin_name text;
  v_target_name text;
  v_deleted integer := 0;
begin
  if not public.is_verified_admin() then
    raise exception 'Forbidden: verified admin with MFA (aal2) required';
  end if;

  if p_target_user_id is null then
    raise exception 'Target user is required';
  end if;

  if p_target_user_id = v_uid then
    raise exception 'Forbidden: admin cannot end their own session here';
  end if;

  select coalesce(nullif(trim(full_name), ''), 'الأدمن') into v_admin_name
  from public.profiles where user_id = v_uid;

  select coalesce(nullif(trim(full_name), ''), p_target_user_id::text) into v_target_name
  from public.profiles where user_id = p_target_user_id;

  delete from auth.sessions where user_id = p_target_user_id;
  get diagnostics v_deleted = row_count;
  update auth.refresh_tokens set revoked = true where user_id = p_target_user_id::text and revoked = false;

  insert into public.soc_events (user_id, actor_name, action, result, severity, summary, metadata)
  values (
    p_target_user_id,
    v_target_name,
    'admin_action',
    'success',
    'medium',
    'إنهاء الجلسات النشطة للمستخدم ' || v_target_name || ' بواسطة ' || v_admin_name,
    jsonb_build_object('performed_by', v_uid, 'sessions_ended', v_deleted)
  );

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (
    v_uid,
    'SOC_SESSIONS_ENDED',
    'user',
    p_target_user_id::text,
    jsonb_build_object('sessions_ended', v_deleted)
  );

  return jsonb_build_object('ok', true, 'sessions_ended', v_deleted);
end;
$$;

create or replace function public.soc_update_rule(
  p_rule_key text,
  p_threshold integer default null,
  p_window_minutes integer default null,
  p_enabled boolean default null,
  p_severity text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_admin_name text;
  v_rule public.soc_rules%rowtype;
begin
  if not public.is_verified_admin() then
    raise exception 'Forbidden: verified admin with MFA (aal2) required';
  end if;

  if p_severity is not null and p_severity not in ('critical', 'high', 'medium', 'low') then
    raise exception 'Invalid severity';
  end if;

  select coalesce(nullif(trim(full_name), ''), 'الأدمن') into v_admin_name
  from public.profiles where user_id = v_uid;

  update public.soc_rules
  set threshold = coalesce(greatest(1, least(p_threshold, 10000)), threshold),
      window_minutes = coalesce(greatest(1, least(p_window_minutes, 1440)), window_minutes),
      enabled = coalesce(p_enabled, enabled),
      severity = coalesce(p_severity, severity),
      updated_at = now()
  where rule_key = p_rule_key
  returning * into v_rule;

  if not found then
    raise exception 'Rule not found';
  end if;

  insert into public.soc_events (user_id, actor_name, action, result, severity, summary, metadata)
  values (
    v_uid,
    v_admin_name,
    'admin_action',
    'success',
    'low',
    'تعديل قاعدة الكشف «' || v_rule.title_ar || '» (الحد: ' || v_rule.threshold || ' خلال ' || v_rule.window_minutes || ' دقيقة)',
    jsonb_build_object('rule_key', p_rule_key, 'threshold', v_rule.threshold, 'window_minutes', v_rule.window_minutes, 'enabled', v_rule.enabled)
  );

  return jsonb_build_object('ok', true, 'rule', to_jsonb(v_rule));
end;
$$;

create or replace function public.soc_log_export(p_row_count integer default 0)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_admin_name text;
begin
  if not public.is_verified_admin() then
    raise exception 'Forbidden: verified admin with MFA (aal2) required';
  end if;

  select coalesce(nullif(trim(full_name), ''), 'الأدمن') into v_admin_name
  from public.profiles where user_id = v_uid;

  insert into public.soc_events (user_id, actor_name, action, result, severity, summary, metadata)
  values (
    v_uid,
    v_admin_name,
    'data_export',
    'success',
    'low',
    'تصدير سجل أحداث SOC بصيغة CSV (' || greatest(0, coalesce(p_row_count, 0)) || ' سجل)',
    jsonb_build_object('exported_rows', greatest(0, coalesce(p_row_count, 0)), 'format', 'csv')
  );

  return jsonb_build_object('ok', true);
end;
$$;

-- ============================================================================
-- 7. Scheduled 3-Day Cleanup (`service_role` ONLY, Logged Every Run)
--    - Delete normal logs (low/medium/high) older than 30 days
--    - Keep critical events, alerts, and inactive bans for 180 days
--    - Mark expired temporary bans as 'expired'; NEVER delete active bans
-- ============================================================================

create or replace function public.soc_cleanup_old_records()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_del_normal integer := 0;
  v_del_critical integer := 0;
  v_del_alerts integer := 0;
  v_exp_bans integer := 0;
  v_del_bans integer := 0;
  v_log_id uuid;
begin
  delete from public.soc_events
  where severity in ('low', 'medium', 'high')
    and created_at < now() - interval '30 days';
  get diagnostics v_del_normal = row_count;

  delete from public.soc_events
  where severity = 'critical'
    and created_at < now() - interval '180 days';
  get diagnostics v_del_critical = row_count;

  delete from public.soc_alerts
  where created_at < now() - interval '180 days';
  get diagnostics v_del_alerts = row_count;

  update public.soc_bans
  set status = 'expired'
  where status = 'active'
    and is_permanent = false
    and expires_at is not null
    and expires_at <= now();
  get diagnostics v_exp_bans = row_count;

  delete from public.soc_bans
  where status in ('expired', 'revoked')
    and coalesce(revoked_at, expires_at, created_at) < now() - interval '180 days';
  get diagnostics v_del_bans = row_count;

  insert into public.soc_cleanup_logs (
    deleted_normal_events,
    deleted_critical_events,
    deleted_alerts,
    expired_bans_marked,
    deleted_old_bans
  ) values (
    v_del_normal,
    v_del_critical,
    v_del_alerts,
    v_exp_bans,
    v_del_bans
  ) returning id into v_log_id;

  insert into public.soc_events (actor_name, action, result, severity, summary, metadata)
  values (
    'نظام التنظيف المجدول',
    'admin_action',
    'success',
    'low',
    format(
      'تنظيف دوري لسجلات SOC: حذف %s حدث عادي (>30 يوم)، %s حرج (>180 يوم)، %s تنبيه (>180 يوم)، وإنهاء %s حظر منتهي.',
      v_del_normal, v_del_critical, v_del_alerts, v_exp_bans
    ),
    jsonb_build_object(
      'cleanup_log_id', v_log_id,
      'deleted_normal_events', v_del_normal,
      'deleted_critical_events', v_del_critical,
      'deleted_alerts', v_del_alerts,
      'expired_bans_marked', v_exp_bans,
      'deleted_old_bans', v_del_bans
    )
  );

  return jsonb_build_object(
    'ok', true,
    'cleanup_log_id', v_log_id,
    'deleted_normal_events', v_del_normal,
    'deleted_critical_events', v_del_critical,
    'deleted_alerts', v_del_alerts,
    'expired_bans_marked', v_exp_bans,
    'deleted_old_bans', v_del_bans
  );
end;
$$;

-- ============================================================================
-- 8. Strict Function EXECUTE Grants
-- ============================================================================

-- Internal trigger & service_role-only helpers: NEVER callable by public, anon, or authenticated
revoke all on function public.enforce_soc_user_ban() from public, anon, authenticated;
revoke all on function public.soc_sanitize_metadata(jsonb) from public, anon, authenticated;
grant execute on function public.soc_sanitize_metadata(jsonb) to service_role;

revoke all on function public.soc_upsert_alert(public.soc_rules, uuid, text, text, uuid, integer, text) from public, anon, authenticated;
grant execute on function public.soc_upsert_alert(public.soc_rules, uuid, text, text, uuid, integer, text) to service_role;

revoke all on function public.soc_ingest_event(text, text, text, text, uuid, text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.soc_ingest_event(text, text, text, text, uuid, text, text, text, text, jsonb) to service_role;

revoke all on function public.soc_check_ban(uuid, text) from public, anon, authenticated;
grant execute on function public.soc_check_ban(uuid, text) to service_role;

revoke all on function public.soc_cleanup_old_records() from public, anon, authenticated;
grant execute on function public.soc_cleanup_old_records() to service_role;

-- Admin (aal2) RPCs: revoked from public & anon, granted to authenticated (guarded inside by is_verified_admin())
revoke all on function public.soc_update_alert(uuid, text, text) from public, anon;
grant execute on function public.soc_update_alert(uuid, text, text) to authenticated;

revoke all on function public.soc_create_ban(text, uuid, text, text, boolean, integer) from public, anon;
grant execute on function public.soc_create_ban(text, uuid, text, text, boolean, integer) to authenticated;

revoke all on function public.soc_revoke_ban(uuid, text) from public, anon;
grant execute on function public.soc_revoke_ban(uuid, text) to authenticated;

revoke all on function public.soc_end_user_sessions(uuid) from public, anon;
grant execute on function public.soc_end_user_sessions(uuid) to authenticated;

revoke all on function public.soc_update_rule(text, integer, integer, boolean, text) from public, anon;
grant execute on function public.soc_update_rule(text, integer, integer, boolean, text) to authenticated;

revoke all on function public.soc_log_export(integer) from public, anon;
grant execute on function public.soc_log_export(integer) to authenticated;
