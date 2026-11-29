-- AFTER DEPLOY ONLY. app_rico_orders.message_id is a copy of message_ids[1]; nothing reads it.
-- The API in main (c0d40fa) still writes it in supabase/functions/api/assistant.ts
-- ("message_ids: ids, message_id: ids[0] ?? null"), so a send would fail to save its record if this
-- ran first. Order: 1) deploy an api that no longer writes message_id, 2) move this file into
-- supabase/migrations (same name) and apply it. The backup in
-- ~/Documents/Ricotta-db-backups-2026-11-29/data/app_rico_orders.json keeps the old values.
-- 15 older rows (before message_ids existed) only have message_id, so copy it over first.
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public'
             and table_name = 'app_rico_orders' and column_name = 'message_id') then
    execute $q$update public.app_rico_orders set message_ids = array[message_id]
      where message_id is not null and coalesce(cardinality(message_ids), 0) = 0$q$;
    alter table public.app_rico_orders drop column message_id;
  end if;
end $$;
