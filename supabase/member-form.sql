-- churchApp: the member form behind each church's QR code (/member/#CODE). People send their own information without
-- signing in, and an admin checks it on the Members page before it goes in the list (member_profiles).
-- Run after members.sql. Run once in the Supabase SQL editor. Safe to run twice.
--
-- Who can do what:
--   * Anyone with the code can see the church's name and send the form. They never see anything about members, and
--     are not told whether someone is already in the list.
--   * The church's admins make, replace and turn off the code, and read and delete what is waiting.
--   * Nobody else: not editors, not pastors who aren't admins, not other churches, not the public.
-- Against floods: 10 an hour from one phone, and at most 500 waiting for one church.

-- 1. The code: one per church. No row means the form is off.
create table if not exists public.member_forms (
  church_id uuid primary key references public.churches(id) on delete cascade,
  code text not null unique check (code ~ '^[A-Z2-9]{8}$'),
  created_at timestamptz not null default now()
);
alter table public.member_forms enable row level security;
revoke all on public.member_forms from anon, authenticated;
grant select, insert, update, delete on public.member_forms to authenticated;

drop policy if exists "member_forms_admin" on public.member_forms;
create policy "member_forms_admin" on public.member_forms
  for all to authenticated using (public.is_church_admin(church_id))
  with check (public.is_church_admin(church_id) and church_id in (select n.id from public.church_names() n));

-- 2. What people sent. An admin saves it in the list or discards it; either way the row is deleted.
create table if not exists public.member_submissions (
  id uuid primary key,                                          -- made on the phone, so sending twice makes one row
  church_id uuid not null references public.churches(id) on delete cascade,
  name text not null check (length(name) between 1 and 200),
  phone text not null default '' check (length(phone) <= 40),
  email text not null default '' check (length(email) <= 200),
  birthday text check (birthday ~ '^(\d{4}|-)-\d{2}-\d{2}$'),   -- as in member_profiles
  address text not null default '' check (length(address) <= 500),
  status text not null default 'Member' check (status in ('Member', 'Visitor')),
  family uuid,                                                  -- the same on everyone one phone sent as a family
  relative_id uuid references public.member_profiles(id) on delete set null,  -- the family's first saved person
  device text not null default '' check (length(device) <= 64), -- a random id for the hourly limit; admins can't read it
  created_at timestamptz not null default now()
);
create index if not exists member_submissions_church on public.member_submissions (church_id, created_at);
create index if not exists member_submissions_device on public.member_submissions (device, created_at desc) where device <> '';

alter table public.member_submissions enable row level security;
revoke all on public.member_submissions from anon, authenticated;
grant select (id, church_id, name, phone, email, birthday, address, status, family, relative_id, created_at),
      update (relative_id), delete on public.member_submissions to authenticated;

drop policy if exists "member_submissions_read" on public.member_submissions;
create policy "member_submissions_read" on public.member_submissions
  for select to authenticated using (public.is_church_admin(church_id));
drop policy if exists "member_submissions_link" on public.member_submissions;
create policy "member_submissions_link" on public.member_submissions
  for update to authenticated using (public.is_church_admin(church_id)) with check (public.is_church_admin(church_id));
drop policy if exists "member_submissions_delete" on public.member_submissions;
create policy "member_submissions_delete" on public.member_submissions
  for delete to authenticated using (public.is_church_admin(church_id));

-- 3. The form page: the church's name for a code, or nothing when the code is wrong, replaced or off
create or replace function public.member_form(form_code text)
returns text language sql stable security definer set search_path = public as $$
  select c.name from public.member_forms f join public.churches c on c.id = f.church_id
  where f.code = form_code and c.status = 'active';
$$;
revoke all on function public.member_form(text) from public;
grant execute on function public.member_form(text) to anon, authenticated;

-- 4. Sending the form. Errors: form_closed, empty_name, bad_birthday, send_limit, church_limit.
create or replace function public.send_member_info(form_code text, sub_id uuid, p_name text, p_phone text, p_email text,
  p_birthday text, p_address text, p_visitor boolean, p_family uuid, device_id text)
returns void language plpgsql security definer set search_path = public as $$
declare
  cid uuid;
  n text := left(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), 200);
  b text := nullif(trim(coalesce(p_birthday, '')), '');
  d text := left(coalesce(device_id, ''), 64);
begin
  select f.church_id into cid from public.member_forms f join public.churches c on c.id = f.church_id
   where f.code = form_code and c.status = 'active';
  if cid is null then raise exception 'form_closed'; end if;
  -- Sent again after a lost answer: it is already here
  if exists (select 1 from public.member_submissions s where s.id = sub_id) then return; end if;
  if n = '' then raise exception 'empty_name'; end if;
  if b is not null then
    if b !~ '^(\d{4}|-)-\d{2}-\d{2}$' then raise exception 'bad_birthday'; end if;
    begin
      perform (case when b like '--%' then '2000' || substr(b, 2) else b end)::date;   -- 2000 has a February 29
    exception when others then raise exception 'bad_birthday';
    end;
  end if;
  if d <> '' and (select count(*) from public.member_submissions s
                  where s.device = d and s.created_at > now() - interval '1 hour') >= 10 then
    raise exception 'send_limit';
  end if;
  if (select count(*) from public.member_submissions s where s.church_id = cid) >= 500 then
    raise exception 'church_limit';
  end if;
  insert into public.member_submissions (id, church_id, name, phone, email, birthday, address, status, family, device)
  values (sub_id, cid, n, left(trim(coalesce(p_phone, '')), 40), left(trim(coalesce(p_email, '')), 200), b,
          left(trim(coalesce(p_address, '')), 500), case when p_visitor then 'Visitor' else 'Member' end, p_family, d)
  on conflict (id) do nothing;
end $$;
revoke all on function public.send_member_info(text, uuid, text, text, text, text, text, boolean, uuid, text) from public;
grant execute on function public.send_member_info(text, uuid, text, text, text, text, text, boolean, uuid, text) to anon, authenticated;
