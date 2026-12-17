-- Smart Transfer sessions on every device (Rozh, 2026-12-17): start a session on the computer, take the
-- zone's page on the phone, and both show the same session, day and zone at once. One row per account;
-- "session" is {on, yesterday, zone} or null when no session runs. Changes bump the 'receipts' signal,
-- like the written pages, so the other devices read it again within about a second.
create table if not exists public.app_tf_session (
  account text primary key check (account in ('rozha','yunis','ahmad')),
  session jsonb,
  updated_at timestamptz not null default now()
);
alter table public.app_tf_session enable row level security;
revoke all on public.app_tf_session from public, anon, authenticated;
grant select, insert, update, delete on public.app_tf_session to service_role;
drop trigger if exists app_signal_tf_session on public.app_tf_session;
create trigger app_signal_tf_session after insert or update or delete on public.app_tf_session
  for each statement execute function public.app_signal_bump('receipts');
