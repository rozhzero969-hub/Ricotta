-- Retain price evidence after the 60-day document cleanup. A later return
-- to the original price must never hide a change. No invoice or user details.
create table public.app_rr_price_days (
  supplier text not null, item text not null, unit text not null, currency text not null,
  day date not null, low numeric not null, high numeric not null,
  primary key(supplier,item,unit,currency,day)
);
alter table public.app_rr_price_days enable row level security;
revoke all on public.app_rr_price_days from public, anon, authenticated;
grant select,insert,update on public.app_rr_price_days to service_role;

create function public.app_internal_rr_note_prices(s text, c text, d date, lines jsonb, field text)
returns void language sql set search_path = '' as $$
  insert into public.app_rr_price_days as p
  select s, l->>'item', coalesce(l->>'unit',''), c, d, min(price), max(price)
  from jsonb_array_elements(lines) l
  cross join lateral (select case when jsonb_typeof(l->field)='number'
    and jsonb_typeof(l->'qty')='number' and (l->>'qty')::numeric>0
    then (l->>field)::numeric else 0 end price) v
  where s<>'' and d is not null and c in ('IQD','USD') and l->>'item'<>''
  group by 2,3
  on conflict(supplier,item,unit,currency,day) do update
    set low=least(p.low,excluded.low),high=greatest(p.high,excluded.high)
    where p.low>excluded.low or p.high<excluded.high;
$$;
revoke all on function public.app_internal_rr_note_prices(text,text,date,jsonb,text) from public,anon,authenticated;
grant execute on function public.app_internal_rr_note_prices(text,text,date,jsonb,text) to service_role;

create function public.app_internal_rr_record_prices() returns trigger language plpgsql set search_path='' as $$
begin
  if tg_table_name='app_rr_receipts' then
    perform public.app_internal_rr_note_prices(new.supplier,new.currency,(new.saved_at at time zone 'Asia/Baghdad')::date,new.lines,'cost');
  elsif tg_table_name='app_rr_old_prices' then
    insert into public.app_rr_price_days as p values (new.supplier,new.item,new.unit,'IQD',new.day,new.cost,new.cost)
      on conflict(supplier,item,unit,currency,day) do update
      set low=least(p.low,excluded.low),high=greatest(p.high,excluded.high);
  else
    perform public.app_internal_rr_note_prices(new.supplier_name,new.currency,new.entry_date,new.lines,'unit_cost');
  end if;
  return new;
end $$;
revoke all on function public.app_internal_rr_record_prices() from public,anon,authenticated;
create trigger rr_saved_cost after insert or update on public.app_rr_receipts
  for each row when (new.status='saved') execute function public.app_internal_rr_record_prices();
-- The restaurant labels imported invoices 'pending' even after payment.
-- These are persisted purchases, distinct from unsubmitted app drafts.
create trigger rr_invoice_cost after insert or update on public.app_rr_invoices
  for each row when (lower(new.status) not in ('draft','cancelled','canceled','void','rejected')) execute function public.app_internal_rr_record_prices();

-- Keep each old IQD price even when the reader replaces its last-known record.
-- Older USD costs have already been converted and cannot establish a USD price.
create trigger rr_old_cost after insert or update on public.app_rr_old_prices
  for each row when (not new.paid_usd and new.supplier<>'') execute function public.app_internal_rr_record_prices();
insert into public.app_rr_price_days
  select supplier,item,unit,'IQD',day,cost,cost from public.app_rr_old_prices where not paid_usd and supplier<>'';

do $$
declare r record;
begin
  for r in select * from public.app_rr_receipts where status='saved' loop
    perform public.app_internal_rr_note_prices(r.supplier,r.currency,(r.saved_at at time zone 'Asia/Baghdad')::date,r.lines,'cost');
  end loop;
  for r in select * from public.app_rr_invoices where lower(status) not in ('draft','cancelled','canceled','void','rejected') loop
    perform public.app_internal_rr_note_prices(r.supplier_name,r.currency,r.entry_date,r.lines,'unit_cost');
  end loop;
end $$;

create function public.app_internal_rr_stable_prices() returns jsonb language sql stable set search_path='' as $$
  with prices as (
    select supplier,item,unit,currency,
      case when count(distinct day)>=3 and max(day)-min(day)>=30 and min(low)=max(high)
        and min(low)>0 and unit<>'' and left(unit,1)<>'?' and max(day)>=(now() at time zone 'Asia/Baghdad')::date-90
        then min(low) end cost
    from public.app_rr_price_days where supplier<>'' group by supplier,item,unit,currency
  ), groups as (
    select supplier,jsonb_build_object('automatic',bool_and(cost is not null),
      'prices',coalesce(jsonb_agg(jsonb_build_array(item,unit,currency,cost)) filter(where cost is not null),'[]')) info
    from prices group by supplier
  ) select coalesce(jsonb_object_agg(supplier,info),'{}') from groups;
$$;
revoke all on function public.app_internal_rr_stable_prices() from public,anon,authenticated;
grant execute on function public.app_internal_rr_stable_prices() to service_role;
