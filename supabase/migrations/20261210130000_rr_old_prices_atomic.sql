-- An item's last price from older invoices (app_rr_old_prices) is now decided in the database, in one
-- step per batch: a row is replaced only by a newer purchase (a later day, or the same day and a later
-- receipt by "rank": the time Ricotta Restaurant gives the receipt, then its id). Two readers at once, or
-- an older batch arriving last, can't put an older price back. The price, unit, supplier, currency, rate
-- and invoice number always come from the same receipt. The same batch read again changes nothing (so
-- read_at, and the copy the server keeps, stay as they are). A price marked "?unit" after the item's unit
-- changed is replaced only by a newer purchase, never by the same old receipt read again.
alter table public.app_rr_old_prices add column if not exists rank text not null default '' check (length(rank) <= 120);

create or replace function public.app_internal_rr_old_prices_fold(p_rows jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  with src as (
    select distinct on (x.item) x.*
    from jsonb_to_recordset(coalesce(p_rows, '[]'::jsonb)) as x(item text, day date, rank text, unit text, cost numeric, supplier text, invoice text, paid_usd boolean, rate numeric)
    where x.item is not null and length(x.item) between 1 and 200 and x.day is not null and x.cost > 0
    order by x.item, x.day desc, coalesce(x.rank, '') desc
  ), up as (
    insert into public.app_rr_old_prices as t (item, day, rank, unit, cost, supplier, invoice, paid_usd, rate, read_at)
    select item, day, left(coalesce(rank, ''), 120), left(coalesce(unit, ''), 40), cost, left(coalesce(supplier, ''), 200), left(coalesce(invoice, ''), 80),
      coalesce(paid_usd, false), rate, now()
    from src
    on conflict (item) do update set day = excluded.day, rank = excluded.rank, unit = excluded.unit, cost = excluded.cost,
      supplier = excluded.supplier, invoice = excluded.invoice, paid_usd = excluded.paid_usd, rate = excluded.rate, read_at = now()
    where (excluded.day, excluded.rank) > (t.day, t.rank)
       or ((excluded.day, excluded.rank) = (t.day, t.rank) and left(t.unit, 1) <> '?'
           and (t.unit, t.cost, t.supplier, t.invoice, t.paid_usd, t.rate) is distinct from
               (excluded.unit, excluded.cost, excluded.supplier, excluded.invoice, excluded.paid_usd, excluded.rate))
    returning 1
  )
  select count(*) into n from up;
  return n;
end $$;
revoke all on function public.app_internal_rr_old_prices_fold(jsonb) from public, anon, authenticated;
grant execute on function public.app_internal_rr_old_prices_fold(jsonb) to service_role;
