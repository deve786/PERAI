-- Daily quota for assistant questions (counted once per question, not per tool round). Counters only.
create table if not exists public.assistant_usage (
  user_id uuid not null,
  day date not null,
  turns integer not null default 0,
  primary key (user_id, day)
);
alter table public.assistant_usage enable row level security;

create or replace function public.consume_assistant_turn(p_user uuid, p_limit integer default 30)
returns table (allowed boolean, used integer)
language plpgsql security definer set search_path = public as $$
declare v_day date := (now() at time zone 'utc')::date; v_used integer;
begin
  insert into assistant_usage (user_id, day, turns) values (p_user, v_day, 0) on conflict (user_id, day) do nothing;
  select turns into v_used from assistant_usage where user_id = p_user and day = v_day for update;
  if v_used >= p_limit then return query select false, v_used; return; end if;
  update assistant_usage set turns = turns + 1 where user_id = p_user and day = v_day;
  return query select true, v_used + 1;
end; $$;

create or replace function public.refund_assistant_turn(p_user uuid)
returns void language sql security definer set search_path = public as $$
  update assistant_usage set turns = greatest(0, turns - 1) where user_id = p_user and day = (now() at time zone 'utc')::date;
$$;

create or replace function public.my_assistant_turns_today()
returns integer language sql security definer set search_path = public as $$
  select coalesce((select turns from assistant_usage where user_id = auth.uid() and day = (now() at time zone 'utc')::date), 0);
$$;

revoke all on function public.consume_assistant_turn(uuid, integer) from public, anon, authenticated;
revoke all on function public.refund_assistant_turn(uuid) from public, anon, authenticated;
grant execute on function public.consume_assistant_turn(uuid, integer) to service_role;
grant execute on function public.refund_assistant_turn(uuid) to service_role;
grant execute on function public.my_assistant_turns_today() to authenticated;
