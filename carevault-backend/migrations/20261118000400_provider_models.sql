-- Cache of the model ids each provider currently offers to this server's keys.
-- Holds only public model names; refreshed whenever the app opens Smart reading settings.
create table if not exists public.provider_models (
  provider text not null,
  model text not null,
  seen_at timestamptz not null default now(),
  primary key (provider, model)
);
alter table public.provider_models enable row level security;
-- No policies: only the service role writes it; the project owner can read it.
