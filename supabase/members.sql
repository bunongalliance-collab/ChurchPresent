-- churchApp: the Members page (#members). The people of a church: contact details, birthday, household, groups, photo.
-- These are people the church looks after, not sign-ins (the team's accounts stay in church_members).
-- Run after churches.sql, churches-songs-readings.sql (church_names) and pastors.sql.
-- Run once in the Supabase SQL editor. Safe to run twice.
--
-- Who can do what, in their own church only:
--   * Admins read, add, change and delete members and their photos.
--   * Team members marked Pastor read members and photos. They change them only if they are also admins.
--   * Nobody else sees anything: not editors, not other churches, not the public.

-- 1. The table
create table if not exists public.member_profiles (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.churches(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 200),
  status text not null default 'Member',
  phone text not null default '',
  email text not null default '',
  birthday text check (birthday ~ '^(\d{4}|-)-\d{2}-\d{2}$'),  -- 1990-03-14, or --03-14 when the year isn't known
  joined date,
  address text not null default '',
  groups text[] not null default '{}',
  household_id uuid,                                           -- the same id on everyone in one household
  has_photo boolean not null default false,                    -- the file is member-photos/<church_id>/<id>.jpg
  notes text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists member_profiles_church on public.member_profiles (church_id, name);

-- 2. Who can look: the church's admins, and its members marked Pastor
create or replace function public.can_view_members(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.church_members m
                 where m.church_id = cid and m.user_id = auth.uid() and (m.role = 'admin' or m.is_pastor));
$$;
revoke all on function public.can_view_members(uuid) from public;
grant execute on function public.can_view_members(uuid) to authenticated;

alter table public.member_profiles enable row level security;
revoke all on public.member_profiles from anon;
grant select, insert, update, delete on public.member_profiles to authenticated;

drop policy if exists "member_profiles_read" on public.member_profiles;
create policy "member_profiles_read" on public.member_profiles
  for select to authenticated using (public.can_view_members(church_id));

drop policy if exists "member_profiles_admin_add" on public.member_profiles;
create policy "member_profiles_admin_add" on public.member_profiles
  for insert to authenticated
  with check (public.is_church_admin(church_id) and church_id in (select n.id from public.church_names() n));

drop policy if exists "member_profiles_admin_change" on public.member_profiles;
create policy "member_profiles_admin_change" on public.member_profiles
  for update to authenticated using (public.is_church_admin(church_id)) with check (public.is_church_admin(church_id));

drop policy if exists "member_profiles_admin_delete" on public.member_profiles;
create policy "member_profiles_admin_delete" on public.member_profiles
  for delete to authenticated using (public.is_church_admin(church_id));

-- 3. Photos: a private bucket (no public links), JPG only, 1 MB at most. The first folder of the path is the church id.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('member-photos', 'member-photos', false, 1048576, array['image/jpeg'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.member_photo_church(object_name text)
returns uuid language sql immutable set search_path = public as $$
  select case when object_name ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/'
    then split_part(object_name, '/', 1)::uuid end;
$$;

drop policy if exists "member photos: view" on storage.objects;
create policy "member photos: view" on storage.objects
  for select to authenticated
  using (bucket_id = 'member-photos' and public.can_view_members(public.member_photo_church(name)));

drop policy if exists "member photos: admins add" on storage.objects;
create policy "member photos: admins add" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'member-photos' and public.is_church_admin(public.member_photo_church(name)));

drop policy if exists "member photos: admins change" on storage.objects;
create policy "member photos: admins change" on storage.objects
  for update to authenticated
  using (bucket_id = 'member-photos' and public.is_church_admin(public.member_photo_church(name)))
  with check (bucket_id = 'member-photos' and public.is_church_admin(public.member_photo_church(name)));

drop policy if exists "member photos: admins remove" on storage.objects;
create policy "member photos: admins remove" on storage.objects
  for delete to authenticated
  using (bucket_id = 'member-photos' and public.is_church_admin(public.member_photo_church(name)));
