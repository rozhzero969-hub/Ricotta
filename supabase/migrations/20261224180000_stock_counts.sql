-- Our own count of Main Storage (Rozh, 2026-12-24): a person says once how much there is, and from then on every
-- receipt, transfer and waste Ricotta Restaurant records for Main Storage moves that number by itself.
-- Everything here is read and written only by the server (RLS on, no policies).

-- Every movement of Main Storage, as Ricotta Restaurant recorded it. delta: what it did to the storage, in the
-- item's own (base) unit, below zero when it left. physical: false for a correction of Ricotta Restaurant's own
-- number (its recount), which moves nothing on the shelf and so never moves our count.
create table if not exists public.app_rr_moves (
  id text primary key check (length(id) between 1 and 300),
  at timestamptz not null,
  item text not null check (length(item) between 1 and 200),
  kind text not null check (length(kind) between 1 and 60),
  zone text not null check (length(zone) between 1 and 80),
  other text check (other is null or length(other) <= 200),
  delta numeric(18,4) not null,
  physical boolean not null default true,
  read_at timestamptz not null default now()
);
create index if not exists app_rr_moves_item_at on public.app_rr_moves (item, at desc);
create index if not exists app_rr_moves_at on public.app_rr_moves (at desc);

-- What a person counted. The newest one of an item is its count; the older ones are kept, so a recount can say
-- how far off the shelf was. expected_base: what the count said just before (null: it had none).
create table if not exists public.app_stock_counts (
  id uuid primary key default gen_random_uuid(),
  item_id text not null check (length(item_id) between 1 and 200),
  counted_at timestamptz not null default now(),
  account text not null check (account in ('rozha','yunis','ahmad')),
  qty numeric(14,3) not null check (qty >= 0 and qty <= 9999999),
  unit_id text check (unit_id is null or length(unit_id) <= 200),
  base_qty numeric(18,4) not null check (base_qty >= 0),
  base text not null check (length(base) between 1 and 80),
  stock_items text[] not null check (cardinality(stock_items) between 1 and 40),
  expected_base numeric(18,4),
  rr_base numeric(18,4),
  source text not null default 'app' check (source in ('app','rico'))
);
create index if not exists app_stock_counts_item on public.app_stock_counts (item_id, counted_at desc);

-- The newest count of every item and what came in and went out since.
create or replace function public.app_internal_stock_counts()
returns table (item_id text, counted_at timestamptz, account text, base_qty numeric, base text, stock_items text[], expected_base numeric, came numeric, went numeric, moves bigint, last_at timestamptz)
language sql stable set search_path = '' as $$
  with newest as (select distinct on (c.item_id) c.* from public.app_stock_counts c order by c.item_id, c.counted_at desc, c.id)
  select n.item_id, n.counted_at, n.account, n.base_qty, n.base, n.stock_items, n.expected_base,
    coalesce(sum(m.delta) filter (where m.delta > 0), 0), coalesce(-sum(m.delta) filter (where m.delta < 0), 0), count(m.id), max(m.at)
  from newest n left join public.app_rr_moves m on m.item = any(n.stock_items) and m.at > n.counted_at and m.physical and m.zone = 'Main Storage'
  group by n.item_id, n.counted_at, n.account, n.base_qty, n.base, n.stock_items, n.expected_base
$$;
-- How much of each stock item leaves Main Storage: per item, the days it moved and the amount, since a day.
create or replace function public.app_internal_stock_use(p_since timestamptz)
returns table (item text, went numeric, days bigint, first_at timestamptz, last_at timestamptz)
language sql stable set search_path = '' as $$
  select m.item, -sum(m.delta), count(distinct (m.at at time zone 'Asia/Baghdad')::date), min(m.at), max(m.at)
  from public.app_rr_moves m where m.physical and m.delta < 0 and m.zone = 'Main Storage' and m.at >= p_since group by m.item
$$;
revoke all on function public.app_internal_stock_counts() from public, anon, authenticated;
revoke all on function public.app_internal_stock_use(timestamptz) from public, anon, authenticated;
grant execute on function public.app_internal_stock_counts() to service_role;
grant execute on function public.app_internal_stock_use(timestamptz) to service_role;

do $$
declare t text;
begin
  foreach t in array array['app_rr_moves','app_stock_counts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
  -- The other phones hear about a new count at once.
  drop trigger if exists app_signal_stock_counts on public.app_stock_counts;
  create trigger app_signal_stock_counts after insert or delete on public.app_stock_counts for each statement execute function public.app_signal_bump('data');
end $$;
