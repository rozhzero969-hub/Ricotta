-- How many lines each kept invoice has (worked out by the database), so the 15-minute invoice check
-- (rr-reader.ts planInvoiceMonth) can see which receipts are missing lines without downloading every
-- line of the month each time (up to 200 KB a run, counted against the project's data allowance).
alter table public.app_rr_invoices
  add column if not exists lines_n integer
  generated always as (jsonb_array_length(lines)) stored;
