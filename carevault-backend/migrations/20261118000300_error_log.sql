-- Metadata-only record of failed model calls, so failures can be diagnosed without dashboard logs.
-- Never stores document text, images or user input. Rows older than 7 days are pruned.
create table if not exists public.ai_error_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  provider text,
  model text,
  error text,
  provider_status integer,
  provider_kind text,
  provider_message text
);
alter table public.ai_error_log enable row level security;
-- No policies: only the service role (the Edge Function and the project owner) can access it.
