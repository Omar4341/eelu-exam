-- Etqan — Step 3 Production Hardening Migration: Private R2 File Assets Registry
-- Security guarantees:
-- 1. All binary uploads pass through the Worker (magic-bytes verified, SVG/HTML forbidden, stored in private R2).
-- 2. Only `image/png`, `image/jpeg`, `image/webp`, and `application/pdf` are permitted at DB CHECK constraint level.
-- 3. Direct client INSERT/UPDATE/DELETE is REVOKED; only `service_role` (Worker) writes `file_assets`.
-- 4. Strict RLS SELECT enforces ownership, academic-year isolation, post-submit review policy, and narrow `allow_guest=true`.

create table if not exists public.file_assets (
  id uuid primary key default gen_random_uuid(),
  r2_key text not null unique,
  owner_id uuid not null references auth.users(id) on delete cascade,
  purpose text not null check (
    purpose in (
      'folder_cover',
      'folder_resource',
      'question_image',
      'answer_image',
      'essay_attachment',
      'ticket_attachment'
    )
  ),
  mime_type text not null check (
    mime_type in ('image/png', 'image/jpeg', 'image/webp', 'application/pdf')
  ),
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 15728640),
  original_filename text not null,
  folder_id uuid references public.folders(id) on delete set null,
  exam_id uuid references public.exams(id) on delete set null,
  attempt_id uuid references public.attempts(id) on delete set null,
  ticket_id uuid references public.tickets(id) on delete set null,
  allow_guest boolean not null default false,
  created_at timestamptz not null default now(),
  constraint file_assets_guest_only_study_content check (
    allow_guest = false or purpose in ('folder_cover', 'folder_resource', 'question_image')
  )
);

create index if not exists idx_file_assets_owner_id on public.file_assets (owner_id);
create index if not exists idx_file_assets_folder_id on public.file_assets (folder_id) where folder_id is not null;
create index if not exists idx_file_assets_exam_id on public.file_assets (exam_id) where exam_id is not null;
create index if not exists idx_file_assets_attempt_id on public.file_assets (attempt_id) where attempt_id is not null;
create index if not exists idx_file_assets_ticket_id on public.file_assets (ticket_id) where ticket_id is not null;

alter table public.file_assets enable row level security;

-- Clients NEVER insert/update/delete file_assets directly — Worker (service_role) registers verified R2 uploads only.
revoke insert, update, delete on table public.file_assets from public, anon, authenticated;
grant select on table public.file_assets to anon, authenticated;
grant all on table public.file_assets to service_role;

drop policy if exists "file_assets_select_authenticated" on public.file_assets;
create policy "file_assets_select_authenticated" on public.file_assets
  for select to authenticated using (
    public.is_verified_admin()
    or owner_id = (select auth.uid())
    or (
      purpose = 'ticket_attachment'
      and ticket_id is not null
      and exists (
        select 1 from public.tickets t
        where t.id = file_assets.ticket_id
          and t.user_id = (select auth.uid())
      )
    )
    or (
      purpose in ('folder_cover', 'folder_resource')
      and folder_id is not null
      and exists (
        select 1 from public.folders f
        join public.profiles p on p.academic_year_id = f.academic_year_id
        where f.id = file_assets.folder_id
          and not f.is_archived
          and p.user_id = (select auth.uid())
      )
    )
    or (
      purpose = 'question_image'
      and exam_id is not null
      and exists (
        select 1 from public.exams e
        join public.folders f on f.id = e.folder_id
        join public.profiles p on p.academic_year_id = f.academic_year_id
        where e.id = file_assets.exam_id
          and e.is_published = true
          and not f.is_archived
          and p.user_id = (select auth.uid())
      )
    )
    or (
      purpose = 'answer_image'
      and exam_id is not null
      and exists (
        select 1 from public.attempts a
        join public.exams e on e.id = a.exam_id
        where a.exam_id = file_assets.exam_id
          and a.user_id = (select auth.uid())
          and (
            (e.review_policy = 'after_submit' and a.status in ('submitted', 'graded'))
            or (e.review_policy = 'after_grading' and a.status = 'graded')
          )
      )
    )
  );

drop policy if exists "file_assets_select_guest" on public.file_assets;
create policy "file_assets_select_guest" on public.file_assets
  for select to anon using (
    allow_guest = true
    and purpose in ('folder_cover', 'folder_resource', 'question_image')
  );

-- Ensure tickets & ticket_messages policies use is_verified_admin() instead of revoked legacy is_admin(uuid)
drop policy if exists "tickets_select_own_or_admin" on public.tickets;
create policy "tickets_select_own_or_admin" on public.tickets
  for select to authenticated using (
    user_id = (select auth.uid()) or public.is_verified_admin()
  );

drop policy if exists "tickets_update_admin" on public.tickets;
create policy "tickets_update_admin" on public.tickets
  for update to authenticated
  using (public.is_verified_admin())
  with check (public.is_verified_admin());

drop policy if exists "ticket_messages_select" on public.ticket_messages;
create policy "ticket_messages_select" on public.ticket_messages
  for select to authenticated using (
    public.is_verified_admin()
    or exists (
      select 1 from public.tickets t
      where t.id = ticket_id and t.user_id = (select auth.uid())
    )
  );

drop policy if exists "ticket_messages_insert" on public.ticket_messages;
create policy "ticket_messages_insert" on public.ticket_messages
  for insert to authenticated with check (
    sender_id = (select auth.uid())
    and (
      public.is_verified_admin()
      or exists (
        select 1 from public.tickets t
        where t.id = ticket_id and t.user_id = (select auth.uid())
      )
    )
  );
