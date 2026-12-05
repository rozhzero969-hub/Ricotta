-- 2026-12-05: the month archive counts the way the live report does, so "All time" can add them up.
--   topItems: per item (its id, kept across renames) and unit: in how many orders it was (times) and how
--             much in all (qty); the 60 most ordered, not 10.
--   suppliers: also the supplier's id.
-- Months already archived keep their summary (their orders are gone); the app matches their items by name.
create or replace function public.app_internal_month_summary(p_from timestamptz, p_to timestamptz)
returns jsonb language sql stable set search_path = '' as $$
 with o as (
  select id, (coalesce(sent_at, created_at) at time zone 'Asia/Baghdad') as t, sent_by
  from public.app_orders where status = 'sent' and coalesce(sent_at, created_at) >= p_from and coalesce(sent_at, created_at) < p_to
 ), l as (
  select l.* from public.app_order_lines l join o on o.id = l.order_id
 )
 select jsonb_build_object(
  'orders', (select count(*) from o),
  'activeDays', (select count(distinct t::date) from o),
  'lines', (select count(*) from l),
  'byPerson', (select coalesce(jsonb_object_agg(who, n), '{}'::jsonb) from (select coalesce(sent_by, 'unknown') who, count(*) n from o group by 1) x),
  'byWeekday', (select jsonb_agg(coalesce(x.n, 0) order by d) from generate_series(0, 6) d left join (select extract(dow from t)::int dw, count(*) n from o group by 1) x on x.dw = d),
  'suppliers', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'orders', orders, 'lines', lines) order by orders desc, name), '[]'::jsonb)
    from (select max(l.supplier_id::text) id, coalesce(nullif(l.supplier_name, ''), '-') name, count(distinct l.order_id) orders, count(*) lines from l group by 2) x),
  'topItems', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'unit', unit_id, 'times', times, 'qty', qty) order by times desc, qty desc, name), '[]'::jsonb)
    from (select max(item_id::text) id, max(item_name) name, unit_id, count(distinct order_id) times, sum(qty) qty
          from l group by coalesce(item_id::text, item_name), unit_id order by 4 desc, 5 desc, 2 limit 60) x)
 );
$$;
