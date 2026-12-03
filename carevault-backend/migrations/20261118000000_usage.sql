-- Rate limiting for the parse-document Edge Function.
-- Only counters are stored: no document text, images or results.

create table if not exists public.usage (
  user_id uuid not null,
  day date not null,
  count integer not null default 0,
  primary key (user_id, day)
);

create table if not exists public.usage_minute (
  user_id uuid not null,
  minute timestamptz not null,
  count integer not null default 0,
  primary key (user_id, minute)
);

alter table public.usage enable row level security;
alter table public.usage_minute enable row level security;
-- No policies: only the service role (used by the Edge Function) can touch these tables.

-- Atomically counts one parse. Returns reason = 'ok', 'daily_limit' or 'minute_limit'.
create or replace function public.consume_quota(
  p_user uuid,
  p_daily_limit integer default 50,
  p_minute_limit integer default 10
) returns table (allowed boolean, reason text, daily_used integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day date := (now() at time zone 'utc')::date;
  v_minute timestamptz := date_trunc('minute', now());
  v_daily integer;
  v_min integer;
begin
  insert into usage (user_id, day, count) values (p_user, v_day, 0)
    on conflict (user_id, day) do nothing;
  insert into usage_minute (user_id, minute, count) values (p_user, v_minute, 0)
    on conflict (user_id, minute) do nothing;

  select count into v_daily from usage where user_id = p_user and day = v_day for update;
  select count into v_min from usage_minute where user_id = p_user and minute = v_minute for update;

  if v_daily >= p_daily_limit then
    return query select false, 'daily_limit', v_daily; return;
  end if;
  if v_min >= p_minute_limit then
    return query select false, 'minute_limit', v_daily; return;
  end if;

  update usage set count = count + 1 where user_id = p_user and day = v_day;
  update usage_minute set count = count + 1 where user_id = p_user and minute = v_minute;
  -- housekeeping: drop old minute rows
  delete from usage_minute where minute < now() - interval '1 hour';
  return query select true, 'ok', v_daily + 1;
end;
$$;

revoke all on function public.consume_quota(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_quota(uuid, integer, integer) to service_role;

-- Read-only helper for the app ("AI reads left today").
create or replace function public.my_usage_today()
returns integer
language sql
security definer
set search_path = public
as $$
  select coalesce((select count from usage where user_id = auth.uid() and day = (now() at time zone 'utc')::date), 0);
$$;
grant execute on function public.my_usage_today() to authenticated;
