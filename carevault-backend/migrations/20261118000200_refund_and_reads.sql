-- Failed reads must not count against the daily allowance, and usage_model.reads counts successes only.

create or replace function public.refund_quota(p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day date := (now() at time zone 'utc')::date;
begin
  update usage set count = greatest(0, count - 1) where user_id = p_user and day = v_day;
  update usage_minute set count = greatest(0, count - 1)
    where user_id = p_user and minute = (select max(minute) from usage_minute where user_id = p_user);
end;
$$;
revoke all on function public.refund_quota(uuid) from public, anon, authenticated;
grant execute on function public.refund_quota(uuid) to service_role;

drop function if exists public.record_usage(uuid, text, text, bigint, bigint);
create or replace function public.record_usage(
  p_user uuid, p_provider text, p_model text, p_in bigint, p_out bigint, p_reads integer default 1
) returns void
language sql
security definer
set search_path = public
as $$
  insert into usage_model (user_id, day, provider, model, reads, input_tokens, output_tokens)
  values (p_user, (now() at time zone 'utc')::date, p_provider, p_model, coalesce(p_reads, 1), coalesce(p_in, 0), coalesce(p_out, 0))
  on conflict (user_id, day, provider, model) do update
    set reads = usage_model.reads + coalesce(p_reads, 1),
        input_tokens = usage_model.input_tokens + coalesce(p_in, 0),
        output_tokens = usage_model.output_tokens + coalesce(p_out, 0);
$$;
revoke all on function public.record_usage(uuid, text, text, bigint, bigint, integer) from public, anon, authenticated;
grant execute on function public.record_usage(uuid, text, text, bigint, bigint, integer) to service_role;
