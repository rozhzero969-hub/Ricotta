-- Existing scheduled orders remain in-app drafts. WhatsApp delivery to the server-configured
-- owner's number requires a separate opt-in per routine; no model or supplier can enable it.
alter table public.app_rico_routines
  add column whatsapp_review boolean not null default false,
  add constraint app_rico_routines_owner_whatsapp_review_check
    check (not whatsapp_review or (account = 'rozha' and kind = 'prepare_order' and run_at is null));

-- Durable duplicate protection for owner reviews without changing the old assistant test-send lane.
create unique index app_rico_orders_owner_review_idem_idx
  on public.app_rico_orders (idem_key)
  where reason = 'WhatsApp owner review' and status <> 'failed';
