-- Who else opened a Rico chat, so its own person sees "Seen by ..." under their message (Rozh, 2026-12-22).
create table if not exists public.app_rico_chat_seen (
  chat_id uuid not null references public.app_rico_chats(id) on delete cascade,
  viewer text not null check (viewer in ('rozha','yunis','ahmad')),
  seen_at timestamptz not null default now(),
  seen_count integer not null default 0 check (seen_count >= 0),
  primary key (chat_id, viewer)
);
alter table public.app_rico_chat_seen enable row level security;
revoke all on public.app_rico_chat_seen from public, anon, authenticated;
grant select, insert, update, delete on public.app_rico_chat_seen to service_role;
drop trigger if exists app_signal_rico_chat_seen on public.app_rico_chat_seen;
create trigger app_signal_rico_chat_seen after insert or update on public.app_rico_chat_seen
  for each statement execute function public.app_signal_bump('inbox');
