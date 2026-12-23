-- Stable prices (2026-12-21 audit): a receipt or invoice line with no quantity or no price was noted as a
-- price of 0 for that day. That day then became the item's latest, its 0 failed the "high>0" check, and the
-- item's last real price was dropped, leaving its price box empty. A line now counts only with a quantity
-- above 0 and a price above 0; any other line is skipped, so the last real price stays.
create or replace function public.app_internal_rr_note_prices(s text, c text, d date, lines jsonb, field text)
returns void language sql set search_path = '' as $$
  insert into public.app_rr_price_days as p
  select s, l->>'item', coalesce(l->>'unit',''), c, d, min(price), max(price)
  from jsonb_array_elements(case when jsonb_typeof(lines)='array' then lines else '[]'::jsonb end) l
  -- CASE keeps a text value from ever being cast; only a number above 0 for both counts.
  cross join lateral (select case when jsonb_typeof(l->field)='number' and jsonb_typeof(l->'qty')='number'
    and (l->>'qty')::numeric>0 then (l->>field)::numeric end price) v
  where s<>'' and d is not null and c in ('IQD','USD') and l->>'item'<>'' and price>0
  group by 2,3
  on conflict(supplier,item,unit,currency,day) do update
    set low=least(p.low,excluded.low),high=greatest(p.high,excluded.high)
    where p.low>excluded.low or p.high<excluded.high;
$$;
revoke all on function public.app_internal_rr_note_prices(text,text,date,jsonb,text) from public,anon,authenticated;
grant execute on function public.app_internal_rr_note_prices(text,text,date,jsonb,text) to service_role;

-- A day without a real price is never an item's latest price, even if one is already stored.
create or replace function public.app_internal_rr_stable_prices() returns jsonb language sql stable set search_path='' as $$
  with latest as (
    select distinct on (supplier,item,unit,currency) supplier,item,unit,currency,day,low,high
    from public.app_rr_price_days
    where supplier<>'' and unit<>'' and left(unit,1)<>'?' and low>0
      and day>=(now() at time zone 'Asia/Baghdad')::date-180
    order by supplier,item,unit,currency,day desc
  ) select coalesce(jsonb_object_agg(supplier,jsonb_build_object('prices',rows)),'{}')
    from (select supplier,jsonb_agg(jsonb_build_array(item,unit,currency,high,day)) rows
          from latest where low=high and high>0 group by supplier) g;
$$;
revoke all on function public.app_internal_rr_stable_prices() from public,anon,authenticated;
grant execute on function public.app_internal_rr_stable_prices() to service_role;

-- Repair the days already stored with a 0: drop them, then note those days again from the receipts,
-- invoices and old prices still kept, with blank lines skipped. A day with no real price left stays gone.
do $$
declare r record;
begin
  create temp table rr_bad_days on commit drop as
    select distinct supplier, currency, day from public.app_rr_price_days where low<=0;
  delete from public.app_rr_price_days where low<=0;
  for r in select x.* from public.app_rr_receipts x join rr_bad_days b
      on b.supplier=x.supplier and b.currency=x.currency and b.day=(x.saved_at at time zone 'Asia/Baghdad')::date
      where x.status='saved' loop
    perform public.app_internal_rr_note_prices(r.supplier,r.currency,(r.saved_at at time zone 'Asia/Baghdad')::date,r.lines,'cost');
  end loop;
  for r in select x.* from public.app_rr_invoices x join rr_bad_days b
      on b.supplier=x.supplier_name and b.currency=x.currency and b.day=x.entry_date
      where lower(x.status) not in ('draft','cancelled','canceled','void','rejected') loop
    perform public.app_internal_rr_note_prices(r.supplier_name,r.currency,r.entry_date,r.lines,'unit_cost');
  end loop;
  insert into public.app_rr_price_days as p
    select o.supplier,o.item,o.unit,'IQD',o.day,o.cost,o.cost from public.app_rr_old_prices o
    join rr_bad_days b on b.supplier=o.supplier and b.currency='IQD' and b.day=o.day
    where not o.paid_usd and o.supplier<>''
    on conflict(supplier,item,unit,currency,day) do update
      set low=least(p.low,excluded.low),high=greatest(p.high,excluded.high);
end $$;
