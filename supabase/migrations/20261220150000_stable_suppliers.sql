-- Stable prices are chosen per supplier in Manage > Suppliers, for everyone (Rozh, 2026-12-20).
alter table public.app_rr_helper add column if not exists stable_suppliers text[] not null default '{}';

-- The last price paid per supplier, item, unit and currency in the last 180 days. The app turns it
-- into the unit on the receipt (a piece price into a set of 6, a kilo price into grams). A day with
-- two different prices for the same unit is left out.
create or replace function public.app_internal_rr_stable_prices() returns jsonb language sql stable set search_path='' as $$
  with latest as (
    select distinct on (supplier,item,unit,currency) supplier,item,unit,currency,day,low,high
    from public.app_rr_price_days
    where supplier<>'' and unit<>'' and left(unit,1)<>'?' and day>=(now() at time zone 'Asia/Baghdad')::date-180
    order by supplier,item,unit,currency,day desc
  ) select coalesce(jsonb_object_agg(supplier,jsonb_build_object('prices',rows)),'{}')
    from (select supplier,jsonb_agg(jsonb_build_array(item,unit,currency,high,day)) rows
          from latest where low=high and high>0 group by supplier) g;
$$;
revoke all on function public.app_internal_rr_stable_prices() from public,anon,authenticated;
grant execute on function public.app_internal_rr_stable_prices() to service_role;

-- The two bakeries Rozh named start on.
update public.app_rr_helper set stable_suppliers = array(
  select distinct supplier from public.app_rr_price_days
  where supplier ilike 'Golden Bread%' or supplier ilike 'Bread House%')
where id and stable_suppliers = '{}';
