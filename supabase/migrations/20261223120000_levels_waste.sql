-- Order levels, busy days, smallest orders, the format of a draft line, the Waste and Staff meals pages, and drafts made on a phone (Rozh, 2026-12-23).
-- Everything here is read and written only by the server (RLS on, no policies).

-- Per ordering item: warn when what is in stock and on the way is below "warn", and order up to "keep".
-- Both are counted in the item's buying format. pack: how many of the stock item's own unit one buying unit
-- holds, asked once for items Ricotta Restaurant has no buying format for. zone: where it is counted
-- ('*' is every storage together).
create table if not exists public.app_order_levels (
  item_id text primary key check (length(item_id) between 1 and 200),
  warn numeric(12,3) not null check (warn >= 0 and warn <= 99999),
  keep numeric(12,3) not null check (keep > 0 and keep <= 99999),
  zone text not null default 'Main Storage' check (length(zone) between 1 and 80),
  unit_id text check (unit_id is null or length(unit_id) <= 200),   -- the format warn and keep are counted in
  pack numeric(14,4) check (pack is null or (pack > 0 and pack <= 10000000)),
  updated_by text not null check (updated_by in ('rozha','yunis','ahmad')),
  updated_at timestamptz not null default now(),
  alerted_at timestamptz,                       -- said once per drop; empty again when it is back above
  is_out boolean not null default false,        -- none left at the last read
  out_days date[] not null default '{}',        -- the days it ran out (the last ones), for "raise the level"
  hint_off_until date,                          -- the suggestion was put away until this day
  check (warn <= keep)
);
-- Busy days: higher levels between two dates, then back by itself.
create table if not exists public.app_busy_days (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 60),
  from_day date not null,
  to_day date not null,
  percent integer not null check (percent between 5 and 400),
  created_by text not null check (created_by in ('rozha','yunis','ahmad')),
  created_at timestamptz not null default now(),
  check (to_day >= from_day and to_day - from_day <= 62)
);
-- The smallest order worth sending to a supplier, in IQD (0: no smallest order). No row: worked out from the
-- supplier's own deliveries.
create table if not exists public.app_supplier_minimums (
  supplier_id text primary key check (length(supplier_id) between 1 and 200),
  amount numeric(14,0) not null check (amount >= 0 and amount <= 1000000000),
  updated_by text not null check (updated_by in ('rozha','yunis','ahmad')),
  updated_at timestamptz not null default now()
);
-- What was thrown away and what the staff ate. item, unit and zone are exactly as Ricotta Restaurant names
-- them, so it can be written there too once that is built (rr_state). The photo stays only in our app.
create table if not exists public.app_kitchen_log (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('waste','meal')),
  account text not null check (account in ('rozha','yunis','ahmad')),
  at timestamptz not null default now(),
  day date not null,
  item text not null check (length(item) between 1 and 200),
  qty numeric(12,3) not null check (qty > 0 and qty <= 99999),
  unit text not null check (length(unit) between 1 and 80),
  base_qty numeric(18,4) not null check (base_qty > 0),
  zone text not null check (length(zone) between 1 and 80),
  reason text check (reason is null or reason in ('bad','expired','burnt','dropped','returned','other')),
  cost numeric(14,0) check (cost is null or cost >= 0),
  photo_path text check (photo_path is null or length(photo_path) between 10 and 200),
  rr_state text not null default 'waiting' check (rr_state in ('waiting','sent','failed')),
  rr_at timestamptz,
  constraint app_kitchen_log_reason check (kind = 'meal' or reason is not null)
);
create index if not exists app_kitchen_log_day on public.app_kitchen_log (day desc, at desc);

-- Receipts and transfers drafted on a phone. The phone only drafts; they are sent from the computer, where
-- they are listed on their own ("From your phone").
alter table public.app_rr_receipts drop constraint if exists app_rr_receipts_source_check;
alter table public.app_rr_receipts add constraint app_rr_receipts_source_check check (source in ('app','rico','telegram','phone'));
alter table public.app_rr_transfers drop constraint if exists app_rr_transfers_source_check;
alter table public.app_rr_transfers add constraint app_rr_transfers_source_check check (source in ('app','telegram','phone'));

do $$
declare t text;
begin
  foreach t in array array['app_order_levels','app_busy_days','app_supplier_minimums','app_kitchen_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
  -- The other phones hear about a change at once. Levels: only what a person changes, not the checks' own notes.
  drop trigger if exists app_signal_levels_rows on public.app_order_levels;
  create trigger app_signal_levels_rows after insert or delete on public.app_order_levels for each statement execute function public.app_signal_bump('data');
  drop trigger if exists app_signal_levels on public.app_order_levels;
  create trigger app_signal_levels after update on public.app_order_levels for each row
    when (old.warn is distinct from new.warn or old.keep is distinct from new.keep or old.zone is distinct from new.zone or old.pack is distinct from new.pack or old.unit_id is distinct from new.unit_id)
    execute function public.app_signal_bump('data');
  drop trigger if exists app_signal_kitchen_log on public.app_kitchen_log;
  create trigger app_signal_kitchen_log after insert or update or delete on public.app_kitchen_log for each statement execute function public.app_signal_bump('receipts');
end $$;

-- The format a line of the order is written in, when it is not the item's own unit: {item id: unit id}.
alter table public.app_order_drafts add column if not exists units jsonb not null default '{}'::jsonb;
-- The amounts and the formats of one save together, so another phone never sees one without the other.
create or replace function public.app_internal_draft_units(p_account text, p_changes jsonb, p_units jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare d public.app_order_drafts%rowtype; k text; v jsonb; next_units jsonb; patched jsonb;
begin
 if p_account is null or p_account not in ('rozha','yunis') then raise exception 'Invalid account'; end if;
 if p_units is null or jsonb_typeof(p_units) <> 'object' then raise exception 'Invalid units'; end if;
 if (select count(*) from jsonb_object_keys(p_units)) > 2000 then raise exception 'Too many units'; end if;
 if p_changes is not null and jsonb_array_length(p_changes) > 0 then
  patched := public.app_internal_patch_draft(p_account, p_changes);
  if jsonb_array_length(coalesce(patched->'conflicts', '[]'::jsonb)) > 0 then
   select units into next_units from public.app_order_drafts where account=p_account;
   return patched || jsonb_build_object('units', coalesce(next_units, '{}'::jsonb));
  end if;
 end if;
 select * into d from public.app_order_drafts where account=p_account for update;
 if not found then return jsonb_build_object('cart','{}'::jsonb,'units','{}'::jsonb,'revision',0,'conflicts','[]'::jsonb); end if;
 next_units := d.units;
 for k, v in select key, value from jsonb_each(p_units) loop
  if jsonb_typeof(v) = 'null' then next_units := next_units - k;
  elsif jsonb_typeof(v) = 'string' and exists(select 1 from public.app_units where id = v #>> '{}') then next_units := jsonb_set(next_units, array[k], v);
  else raise exception 'Invalid unit'; end if;
 end loop;
 -- Only lines that are in the order keep a format.
 select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into next_units from jsonb_each(next_units) e where d.cart ? e.key;
 if next_units <> d.units then
  update public.app_order_drafts set units=next_units, revision=revision+1, updated_at=now() where account=p_account returning * into d;
 end if;
 return jsonb_build_object('cart',d.cart,'units',d.units,'revision',d.revision,'conflicts','[]'::jsonb);
end $$;
revoke all on function public.app_internal_draft_units(text,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.app_internal_draft_units(text,jsonb,jsonb) to service_role;

-- Access: who may record waste and staff meals. Nobody until Rozh gives it (she always may).
alter table public.app_accounts drop constraint if exists app_accounts_roles_known;
alter table public.app_accounts add constraint app_accounts_roles_known check (roles is null or (cardinality(roles) <= 13
  and roles <@ array['order','recipes','history','manage','catalog','record','assistant','send','exports','notify','receipts','transfers','waste']::text[]));
