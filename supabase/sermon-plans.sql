-- churchApp: sermon planner (Pastor page, Plan tab). Run in the Supabase SQL editor after churches-team-work.sql and programs.sql.
-- Run once. Safe to run twice.
--
-- One row per church per Sunday: the sermon title, passage, series and notes the pastor plans.
-- Kept apart from programs.data, because the Program page saves the whole program draft and would overwrite extra keys.
-- Read and written by the church's team (can_edit_row), the same rule as programs.

create table if not exists public.sermon_plans (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.churches(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  service_date date not null,
  title text not null default '',
  passage text not null default '',
  series text not null default '',
  notes text not null default '',
  updated_by uuid default auth.uid() references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint sermon_plans_church_date_key unique (church_id, service_date),
  constraint sermon_plans_len check (char_length(title) <= 200 and char_length(passage) <= 200 and char_length(series) <= 200 and char_length(notes) <= 4000)
);

alter table public.sermon_plans enable row level security;

drop policy if exists "sermon_plans_team_select" on public.sermon_plans;
create policy "sermon_plans_team_select" on public.sermon_plans
  for select to authenticated using (public.can_edit_row(church_id, owner_id));
drop policy if exists "sermon_plans_team_insert" on public.sermon_plans;
create policy "sermon_plans_team_insert" on public.sermon_plans
  for insert to authenticated with check (public.can_edit_row(church_id, owner_id));
drop policy if exists "sermon_plans_team_update" on public.sermon_plans;
create policy "sermon_plans_team_update" on public.sermon_plans
  for update to authenticated using (public.can_edit_row(church_id, owner_id)) with check (public.can_edit_row(church_id, owner_id));
drop policy if exists "sermon_plans_team_delete" on public.sermon_plans;
create policy "sermon_plans_team_delete" on public.sermon_plans
  for delete to authenticated using (public.can_edit_row(church_id, owner_id));
revoke all on public.sermon_plans from anon;
