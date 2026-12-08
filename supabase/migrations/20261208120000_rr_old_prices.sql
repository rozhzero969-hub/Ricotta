-- 2026-12-08 (Rozh): some items are bought only every few months (M Blue Curacao Syrup), so a last price
-- from the 60 days of invoices kept is not enough. app_rr_old_prices keeps, per stock item, only its last
-- price from Ricotta Restaurant's invoices of the last 6 months (filled a little each minute by the
-- server's reader, rr-old-prices.ts). Small: one row per item, never the whole invoices.
create table if not exists public.app_rr_old_prices (
  item text primary key check (length(item) between 1 and 200),
  day date not null,
  unit text not null default '' check (length(unit) <= 40),
  cost numeric not null check (cost > 0),
  supplier text not null default '' check (length(supplier) <= 200),
  invoice text not null default '' check (length(invoice) <= 80),
  paid_usd boolean not null default false,
  rate numeric,
  read_at timestamptz not null default now()
);
alter table public.app_rr_old_prices enable row level security;
revoke all on public.app_rr_old_prices from public, anon, authenticated;
grant all on public.app_rr_old_prices to service_role;

-- Invoices still go after 60 days; an item's old last price after 6 months (183 days).
create or replace function public.app_internal_rr_invoices_cleanup(p_now timestamptz default now())
returns void language sql security definer set search_path = '' as $$
  delete from public.app_rr_invoices where entry_date < ((p_now at time zone 'Asia/Baghdad')::date - 60);
  delete from public.app_rr_invoice_months where month <= to_char(((p_now at time zone 'Asia/Baghdad')::date - 60), 'YYYY-MM');
  delete from public.app_rr_old_prices where day < ((p_now at time zone 'Asia/Baghdad')::date - 183);
$$;
revoke all on function public.app_internal_rr_invoices_cleanup(timestamptz) from public, anon, authenticated;
grant execute on function public.app_internal_rr_invoices_cleanup(timestamptz) to service_role;
