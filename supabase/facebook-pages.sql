-- churchApp: post verses straight to a Facebook Page from the app (Scripture page and Nau Brah Ndu Ngơi).
-- Run once in the Supabase SQL editor. Safe to run twice.
--
-- After someone signs in with Facebook, the app's server (app/api/facebook.js) stores the Pages they manage here, with
-- each Page's access token, and which Page they picked. The tokens never reach the browser: row-level security is on
-- and there are no policies, so only the server (service role key) reads or writes these tables. The app asks the
-- server for the Page names and to post.

create table if not exists public.facebook_links (
  user_id uuid primary key references auth.users(id) on delete cascade,
  fb_user_id text not null,
  page_id text,                                       -- the Page this person picked (remembered)
  updated_at timestamptz not null default now()
);

create table if not exists public.facebook_pages (
  user_id uuid not null references auth.users(id) on delete cascade,
  page_id text not null,
  name text not null,
  picture text,
  access_token text not null,                         -- Page access token (long-lived). Server only.
  updated_at timestamptz not null default now(),
  primary key (user_id, page_id)
);

-- What was posted, for the daily limit and for looking back
create table if not exists public.facebook_posts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  page_id text not null,
  post_id text not null,
  created_at timestamptz not null default now()
);
create index if not exists facebook_posts_user_time on public.facebook_posts (user_id, created_at desc);

alter table public.facebook_links enable row level security;
alter table public.facebook_pages enable row level security;
alter table public.facebook_posts enable row level security;
revoke all on public.facebook_links, public.facebook_pages, public.facebook_posts from anon, authenticated;
