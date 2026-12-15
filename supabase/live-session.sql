-- churchApp: the service running now, per church (the Live page). Run once in the Supabase SQL editor, after
-- churches.sql and churches-services.sql. Safe to run twice.
--
-- What changes:
--   * A new table live_sessions: at most one running service per church.
--   * Anyone can read a church's running service (the Live page shows it without sign-in, as the Nau Mpro App does).
--   * Only a church's admins can start, change or end it.
--   * The slides are not stored here. The presenter's screen window sends them to the Live page over a realtime
--     channel named after the church.

create table if not exists public.live_sessions (
  church_id uuid primary key references public.churches(id) on delete cascade,
  title text not null default '',
  service_date date,
  started_at timestamptz not null default now(),
  started_by uuid references auth.users(id) on delete set null,
  active boolean not null default true
);

alter table public.live_sessions enable row level security;

drop policy if exists "live_sessions_public_read" on public.live_sessions;
create policy "live_sessions_public_read" on public.live_sessions
  for select using (church_id in (select n.id from public.church_names() n));   -- accepted churches

drop policy if exists "live_sessions_admin_insert" on public.live_sessions;
create policy "live_sessions_admin_insert" on public.live_sessions
  for insert to authenticated with check (auth.uid() = started_by and public.is_church_admin(church_id));

drop policy if exists "live_sessions_admin_update" on public.live_sessions;
create policy "live_sessions_admin_update" on public.live_sessions
  for update to authenticated using (public.is_church_admin(church_id))
  with check (public.is_church_admin(church_id));

drop policy if exists "live_sessions_admin_delete" on public.live_sessions;
create policy "live_sessions_admin_delete" on public.live_sessions
  for delete to authenticated using (public.is_church_admin(church_id));
