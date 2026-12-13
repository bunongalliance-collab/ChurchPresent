-- churchApp: background photos for Lyric slides, shared through a public bucket 'lyric-backgrounds'.
-- Run once in the Supabase SQL editor, after churches.sql (needs can_edit_row). Safe to run twice.
--
-- Photos are read by anyone with the link (the slides show on every device, like the hymn scores).
-- Only a church's editors can add, replace or remove a photo. Each church has its own folder: the first
-- part of the file path is the church id, and the rule checks that the signed-in person can edit that church.

-- 1. The bucket: public to read, JPG/PNG/WebP only, 2 MB at most.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lyric-backgrounds', 'lyric-backgrounds', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 2. Who may write: the church id must be the first folder of the path, and the person must be able to edit that church.
create or replace function public.can_edit_background(object_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when object_name ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/'
      then public.can_edit_row(split_part(object_name, '/', 1)::uuid, null)
    else false
  end;
$$;
revoke all on function public.can_edit_background(text) from public;
grant execute on function public.can_edit_background(text) to authenticated;

-- 3. The rules on the bucket's files. Reading is public through the bucket setting above.
drop policy if exists "lyric backgrounds: editors add" on storage.objects;
drop policy if exists "lyric backgrounds: editors change" on storage.objects;
drop policy if exists "lyric backgrounds: editors remove" on storage.objects;

create policy "lyric backgrounds: editors add" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'lyric-backgrounds' and public.can_edit_background(name));

create policy "lyric backgrounds: editors change" on storage.objects
  for update to authenticated
  using (bucket_id = 'lyric-backgrounds' and public.can_edit_background(name))
  with check (bucket_id = 'lyric-backgrounds' and public.can_edit_background(name));

create policy "lyric backgrounds: editors remove" on storage.objects
  for delete to authenticated
  using (bucket_id = 'lyric-backgrounds' and public.can_edit_background(name));
