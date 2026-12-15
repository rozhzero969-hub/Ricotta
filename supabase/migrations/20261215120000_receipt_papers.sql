-- The receipt's own photo (the paper from the supplier), for the accountant (Rozh, 2026-12-15).
-- Taken on a phone, it waits in app_rr_papers until it is put on a receipt (on any device); Rico then adds
-- it to the receipt in Ricotta Restaurant. Files live in the private receipt-photos bucket.
alter table public.app_rr_receipts add column if not exists paper_path text;
alter table public.app_rr_receipts add column if not exists paper_at timestamptz;

create table if not exists public.app_rr_papers (
  id uuid primary key default gen_random_uuid(),
  account text not null check (account in ('rozha','yunis','ahmad')),
  path text not null check (length(path) between 10 and 200),
  created_at timestamptz not null default now()
);
create index if not exists app_rr_papers_account on public.app_rr_papers (account, created_at desc);
alter table public.app_rr_papers enable row level security;
revoke all on public.app_rr_papers from public, anon, authenticated;
grant select, insert, delete on public.app_rr_papers to service_role;
drop trigger if exists app_signal_papers on public.app_rr_papers;
create trigger app_signal_papers after insert or delete on public.app_rr_papers
  for each statement execute function public.app_signal_bump('receipts');
