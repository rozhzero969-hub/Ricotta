-- 2026-11-30: the dollar rate Ricotta Restaurant uses (GET /fx/usd-iqd, the price of $100 in IQD), read by
-- Cloud Rico every 5 minutes. app_rr_fx holds the latest read; app_rr_fx_rates keeps each change, so the
-- app can say by how much it went up or down and draw the last days. Server only.
create table if not exists public.app_rr_fx (
  id boolean primary key default true check (id),
  rate_per_100 numeric check (rate_per_100 is null or (rate_per_100 > 0 and rate_per_100 < 10000000)),
  mode text check (mode is null or length(mode) <= 20),
  stale boolean not null default false,
  read_at timestamptz,
  changed_at timestamptz
);
create table if not exists public.app_rr_fx_rates (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  rate_per_100 numeric not null check (rate_per_100 > 0 and rate_per_100 < 10000000)
);
create index if not exists app_rr_fx_rates_at on public.app_rr_fx_rates (at desc);
alter table public.app_rr_fx enable row level security;
alter table public.app_rr_fx_rates enable row level security;
revoke all on public.app_rr_fx, public.app_rr_fx_rates from public, anon, authenticated;
grant all on public.app_rr_fx, public.app_rr_fx_rates to service_role;
