-- Per-provider / per-model usage so the app can show what was used. Counters only: no text.

create table if not exists public.usage_model (
  user_id uuid not null,
  day date not null,
  provider text not null,
  model text not null,
  reads integer not null default 0,
  input_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  primary key (user_id, day, provider, model)
);
alter table public.usage_model enable row level security;
-- No policies: only the service role and the security-definer functions below touch it.

create or replace function public.record_usage(
  p_user uuid, p_provider text, p_model text, p_in bigint, p_out bigint
) returns void
language sql
security definer
set search_path = public
as $$
  insert into usage_model (user_id, day, provider, model, reads, input_tokens, output_tokens)
  values (p_user, (now() at time zone 'utc')::date, p_provider, p_model, 1, coalesce(p_in, 0), coalesce(p_out, 0))
  on conflict (user_id, day, provider, model) do update
    set reads = usage_model.reads + 1,
        input_tokens = usage_model.input_tokens + coalesce(p_in, 0),
        output_tokens = usage_model.output_tokens + coalesce(p_out, 0);
$$;
revoke all on function public.record_usage(uuid, text, text, bigint, bigint) from public, anon, authenticated;
grant execute on function public.record_usage(uuid, text, text, bigint, bigint) to service_role;

-- The caller's own usage: today and the last 30 days, per provider and model.
create or replace function public.my_usage()
returns table (
  provider text, model text,
  reads_today integer, reads_month integer,
  in_today bigint, out_today bigint, in_month bigint, out_month bigint
)
language sql
security definer
set search_path = public
as $$
  select u.provider, u.model,
    coalesce(sum(u.reads) filter (where u.day = (now() at time zone 'utc')::date), 0)::integer,
    coalesce(sum(u.reads), 0)::integer,
    coalesce(sum(u.input_tokens) filter (where u.day = (now() at time zone 'utc')::date), 0)::bigint,
    coalesce(sum(u.output_tokens) filter (where u.day = (now() at time zone 'utc')::date), 0)::bigint,
    coalesce(sum(u.input_tokens), 0)::bigint,
    coalesce(sum(u.output_tokens), 0)::bigint
  from usage_model u
  where u.user_id = auth.uid() and u.day > (now() at time zone 'utc')::date - 30
  group by u.provider, u.model
  order by u.provider, u.model;
$$;
grant execute on function public.my_usage() to authenticated;
