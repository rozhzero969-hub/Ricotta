-- 2026-12-05 audit fixes.

-- Which months of Ricotta Restaurant's invoices were read through (api rr-reader.ts finishInvoiceMonth):
-- complete_at is when every receipt in the month's list was kept with its lines and cancelled ones were
-- removed. Reports use it to say when a month may be incomplete or is only as of a time. held: receipts
-- that vanished from the list all at once, kept until the next read shows them gone again.
create table if not exists public.app_rr_invoice_months (
  month text primary key check (month ~ '^\d{4}-\d{2}$'),
  complete_at timestamptz,
  checked_at timestamptz not null default now(),
  receipts integer not null default 0 check (receipts >= 0),
  held jsonb not null default '[]'::jsonb check (jsonb_typeof(held) = 'array' and jsonb_array_length(held) <= 2000)
);
alter table public.app_rr_invoice_months enable row level security;
revoke all on public.app_rr_invoice_months from public, anon, authenticated;
grant all on public.app_rr_invoice_months to service_role;

-- One reader run at a time: a run holds the reader until running_until (or until it finishes).
alter table public.app_rr_reader add column if not exists running_until timestamptz;

-- Invoices older than 60 days go every night. The months they were in are no longer complete, so their
-- record goes too (a report of such a month reads it again from Ricotta Restaurant first).
create or replace function public.app_internal_rr_invoices_cleanup(p_now timestamptz default now())
returns void language sql security definer set search_path = '' as $$
  delete from public.app_rr_invoices where entry_date < ((p_now at time zone 'Asia/Baghdad')::date - 60);
  delete from public.app_rr_invoice_months where month <= to_char(((p_now at time zone 'Asia/Baghdad')::date - 60), 'YYYY-MM');
$$;
revoke all on function public.app_internal_rr_invoices_cleanup(timestamptz) from public, anon, authenticated;
grant execute on function public.app_internal_rr_invoices_cleanup(timestamptz) to service_role;

-- Indexes for the two foreign keys without one (database advisor). app_recipes_category_idx and
-- app_devices_account_idx stay: they show as unused only because the tables are small, and each one
-- covers a foreign key, so dropping them would bring back the same warning for those keys.
create index if not exists app_recipe_categories_created_by_idx on public.app_recipe_categories (created_by);
create index if not exists app_recipes_updated_by_idx on public.app_recipes (updated_by);

-- Not in this file on purpose: the every-minute tick (cron job ricotta-reminder-tick) now reads its
-- x-cron-secret from Vault (vault.decrypted_secrets, name ricotta_cron_secret) instead of keeping it in
-- the job's text. That was done once by hand in SQL so the secret's value never goes into git.
