-- Direct messages between people (Rozh, 2026-12-15): open someone's profile and message them.
create table if not exists public.app_messages (
  id uuid primary key default gen_random_uuid(),
  from_account text not null check (from_account in ('rozha','yunis','ahmad')),
  to_account text not null check (to_account in ('rozha','yunis','ahmad') and to_account <> from_account),
  body text not null check (length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists app_messages_to on public.app_messages (to_account, created_at desc);
create index if not exists app_messages_from on public.app_messages (from_account, created_at desc);
alter table public.app_messages enable row level security;
revoke all on public.app_messages from public, anon, authenticated;
grant select, insert, update on public.app_messages to service_role;
drop trigger if exists app_signal_messages on public.app_messages;
create trigger app_signal_messages after insert or update on public.app_messages
  for each statement execute function public.app_signal_bump('inbox');
