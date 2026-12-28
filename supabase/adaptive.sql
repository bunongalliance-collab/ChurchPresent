-- churchApp: adaptive form defaults. Counts what a church usually picks in a few repeated fields (song language and
-- category, reading category, sermon series, who leads an item), so the app can suggest it. No AI, only counting.
-- Run after churches.sql and churches-songs-readings.sql (can_edit_row).
-- Run once in the Supabase SQL editor. Safe to run twice.
--
-- Who can do what, in their own church only:
--   * The church's team reads both tables and adds events. Nobody changes or deletes events from the app.
--   * adaptive_arms (the running counts) is written only by the database, when an event is added.
-- No record of who made a choice.

-- 1. Every outcome, never changed afterwards
create table if not exists public.adaptive_events (
  id bigint generated always as identity primary key,
  church_id uuid not null references public.churches(id) on delete cascade,
  scope text not null check (char_length(scope) between 1 and 60),
  context_key text not null check (char_length(context_key) between 1 and 200),
  suggested_value text check (char_length(suggested_value) between 1 and 300),   -- null: nothing was suggested
  shown text check (shown in ('autofill', 'chip')),                              -- how it was suggested
  final_value text not null check (char_length(final_value) <= 300),             -- '' : undone and left empty
  was_override boolean not null generated always as (suggested_value is not null and suggested_value <> final_value) stored,
  undone boolean not null default false,
  created_at timestamptz not null default now(),
  constraint adaptive_events_shown_with_value check ((shown is null) = (suggested_value is null))
);
create index if not exists adaptive_events_recent on public.adaptive_events (church_id, scope, created_at desc);

-- 2. The running counts per value. Older choices fade: both counts lose half their weight every half-life.
create table if not exists public.adaptive_arms (
  church_id uuid not null references public.churches(id) on delete cascade,
  scope text not null,
  context_key text not null,
  value text not null,
  wins double precision not null default 0,
  losses double precision not null default 0,
  updated_at timestamptz not null default now(),
  primary key (church_id, scope, context_key, value)
);

-- The half-life in days. The same numbers are in app/src/lib/adaptive/rules.ts: change both together.
create or replace function public.adaptive_half_life(s text)
returns double precision language sql immutable set search_path = public as $$
  select case when s = 'sermon.series' then 21 else 90 end::double precision;
$$;

-- 3. An added event updates the counts, in the same step, so two people saving at once can't lose one
create or replace function public.adaptive_count(e public.adaptive_events, v text, w double precision, l double precision)
returns void language sql security definer set search_path = public as $$
  insert into public.adaptive_arms as a (church_id, scope, context_key, value, wins, losses, updated_at)
  values (e.church_id, e.scope, e.context_key, v, w, l, e.created_at)
  on conflict (church_id, scope, context_key, value) do update set
    wins = a.wins * power(0.5, greatest(0, extract(epoch from excluded.updated_at - a.updated_at)) / 86400 / public.adaptive_half_life(a.scope)) + excluded.wins,
    losses = a.losses * power(0.5, greatest(0, extract(epoch from excluded.updated_at - a.updated_at)) / 86400 / public.adaptive_half_life(a.scope)) + excluded.losses,
    updated_at = greatest(a.updated_at, excluded.updated_at);
$$;

create or replace function public.adaptive_events_count()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- The value kept wins. A fill nobody touched counts half, so the system doesn't convince itself.
  if new.final_value <> '' then
    perform public.adaptive_count(new, new.final_value,
      case when new.shown = 'autofill' and not new.undone and new.final_value = new.suggested_value then 0.5 else 1 end, 0);
  end if;
  -- A suggestion that was replaced loses
  if new.was_override then
    perform public.adaptive_count(new, new.suggested_value, 0, 1);
  end if;
  return null;
end $$;
drop trigger if exists adaptive_events_count on public.adaptive_events;
create trigger adaptive_events_count after insert on public.adaptive_events
  for each row execute function public.adaptive_events_count();
revoke all on function public.adaptive_count(public.adaptive_events, text, double precision, double precision),
  public.adaptive_events_count() from public, anon, authenticated;

-- 4. Rules
alter table public.adaptive_events enable row level security;
alter table public.adaptive_arms enable row level security;
revoke all on public.adaptive_events, public.adaptive_arms from anon, authenticated;
grant select on public.adaptive_events, public.adaptive_arms to authenticated;
grant insert (church_id, scope, context_key, suggested_value, shown, final_value, undone) on public.adaptive_events to authenticated;

drop policy if exists "adaptive_events_team_read" on public.adaptive_events;
create policy "adaptive_events_team_read" on public.adaptive_events
  for select to authenticated using (public.can_edit_row(church_id, null));
drop policy if exists "adaptive_events_team_add" on public.adaptive_events;
create policy "adaptive_events_team_add" on public.adaptive_events
  for insert to authenticated with check (public.can_edit_row(church_id, null));
drop policy if exists "adaptive_arms_team_read" on public.adaptive_arms;
create policy "adaptive_arms_team_read" on public.adaptive_arms
  for select to authenticated using (public.can_edit_row(church_id, null));
