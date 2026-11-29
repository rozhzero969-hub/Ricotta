Migrations written but not applied yet. They stay out of supabase/migrations so the PGlite tests and `supabase db push` do not run them; each file says when it may be moved into supabase/migrations (keep its name and version).

Waiting:
- 20261129130000_drop_rico_orders_message_id.sql: only after an api deploy whose assistant.ts no longer writes `app_rico_orders.message_id`.
