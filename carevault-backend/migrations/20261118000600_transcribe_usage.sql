-- Daily transcription allowance in seconds of audio. Counters only; audio is never stored.
create table if not exists public.transcribe_usage (
  user_id uuid not null,
  day date not null,
  seconds integer not null default 0,
  primary key (user_id, day)
);
alter table public.transcribe_usage enable row level security;

create or replace function public.consume_transcribe_seconds(p_user uuid, p_seconds integer, p_limit integer default 1800)
returns table (allowed boolean, used integer)
language plpgsql security definer set search_path = public as $$
declare v_day date := (now() at time zone 'utc')::date; v_used integer;
begin
  insert into transcribe_usage (user_id, day, seconds) values (p_user, v_day, 0) on conflict (user_id, day) do nothing;
  select seconds into v_used from transcribe_usage where user_id = p_user and day = v_day for update;
  if v_used + p_seconds > p_limit then return query select false, v_used; return; end if;
  update transcribe_usage set seconds = seconds + p_seconds where user_id = p_user and day = v_day;
  return query select true, v_used + p_seconds;
end; $$;

create or replace function public.refund_transcribe_seconds(p_user uuid, p_seconds integer)
returns void language sql security definer set search_path = public as $$
  update transcribe_usage set seconds = greatest(0, seconds - p_seconds) where user_id = p_user and day = (now() at time zone 'utc')::date;
$$;

revoke all on function public.consume_transcribe_seconds(uuid, integer, integer) from public, anon, authenticated;
revoke all on function public.refund_transcribe_seconds(uuid, integer) from public, anon, authenticated;
grant execute on function public.consume_transcribe_seconds(uuid, integer, integer) to service_role;
grant execute on function public.refund_transcribe_seconds(uuid, integer) to service_role;
