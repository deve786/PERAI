-- PERAI: Telegram keyword push — the server side.
-- Run this once in Supabase: Dashboard -> SQL Editor -> New query -> paste -> Run.
--
-- It makes three small tables the phone fills in (the push address of your
-- phone, the public channels to watch, and your keywords). Each person can see
-- and change only their own rows.

create table if not exists public.push_tokens (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  token      text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, token)
);

create table if not exists public.telegram_watch_channels (
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  handle          text not null,
  -- The last post already looked at; the function fills this in.
  last_message_id bigint not null default 0,
  primary key (user_id, handle)
);

create table if not exists public.telegram_watch_keywords (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  keyword    text not null,
  starts_at  timestamptz,
  ends_at    timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, keyword)
);

alter table public.push_tokens enable row level security;
alter table public.telegram_watch_channels enable row level security;
alter table public.telegram_watch_keywords enable row level security;

drop policy if exists "own push tokens" on public.push_tokens;
create policy "own push tokens" on public.push_tokens
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own watched channels" on public.telegram_watch_channels;
create policy "own watched channels" on public.telegram_watch_channels
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own watched keywords" on public.telegram_watch_keywords;
create policy "own watched keywords" on public.telegram_watch_keywords
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ------------------------------------------------------------------
-- The once-a-minute schedule. Do this AFTER the function is deployed.
-- First turn on the two extensions: Dashboard -> Database -> Extensions ->
-- pg_cron and pg_net. Then replace the two values in capitals and run:
--
--   select cron.schedule(
--     'telegram-keyword-push',
--     '* * * * *',
--     $$ select net.http_post(
--          url := 'https://YOUR-PROJECT-REF.supabase.co/functions/v1/telegram-keyword-push',
--          headers := jsonb_build_object('x-cron-secret', 'YOUR-CRON-SECRET', 'Content-Type', 'application/json'),
--          body := '{}'::jsonb
--        ) $$
--   );
--
-- To stop it later:  select cron.unschedule('telegram-keyword-push');
