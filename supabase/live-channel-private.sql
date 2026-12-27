-- churchApp: makes the Live page's channel private. Run once in the Supabase SQL editor, after churches.sql and
-- live-session.sql, and after the app version that uses it is on the website. Safe to run twice.
--
-- What changes:
--   * The channel that carries the running service's slides to the Live page (church-live-<church id>) accepts only the
--     signed-in team of that church, for sending and for listening. Before, anyone who knew the church's id could send.
--   * The phone remote is not touched: its channel is protected by the pairing code.
--
-- To undo: drop the two policies below. The app then goes back to the open channel by itself.

create or replace function public.can_use_live_channel(topic text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.church_members m
    where m.user_id = auth.uid() and topic = 'church-live-' || m.church_id::text
  );
$$;
revoke all on function public.can_use_live_channel(text) from public;
grant execute on function public.can_use_live_channel(text) to authenticated;

drop policy if exists "live_channel_team_listen" on realtime.messages;
create policy "live_channel_team_listen" on realtime.messages
  for select to authenticated
  using (realtime.messages.extension = 'broadcast' and public.can_use_live_channel((select realtime.topic())));

drop policy if exists "live_channel_team_send" on realtime.messages;
create policy "live_channel_team_send" on realtime.messages
  for insert to authenticated
  with check (realtime.messages.extension = 'broadcast' and public.can_use_live_channel((select realtime.topic())));
