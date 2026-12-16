-- Written pages for transfers on every device (Rozh, 2026-12-16): a page photographed on the phone shows on
-- the computer at once. Each zone's page photo waits here for 3 days; the file is in the private
-- receipt-photos bucket under tpages/<account>/. "read" keeps what Rico read from the page, so a page read
-- on one device is read on all of them.
create table if not exists public.app_tf_pages (
  id uuid primary key default gen_random_uuid(),
  account text not null check (account in ('rozha','yunis','ahmad')),
  zone text check (zone is null or length(zone) between 1 and 80),
  title text check (title is null or length(title) <= 120),
  path text not null check (length(path) between 10 and 200),
  read jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists app_tf_pages_account on public.app_tf_pages (account, created_at desc);
alter table public.app_tf_pages enable row level security;
revoke all on public.app_tf_pages from public, anon, authenticated;
grant select, insert, update, delete on public.app_tf_pages to service_role;
drop trigger if exists app_signal_tf_pages on public.app_tf_pages;
create trigger app_signal_tf_pages after insert or update or delete on public.app_tf_pages
  for each statement execute function public.app_signal_bump('receipts');
