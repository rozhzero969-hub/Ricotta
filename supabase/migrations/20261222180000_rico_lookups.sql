-- What Rico looked up in a chat, so his next answer still has the real numbers (Rozh, 2026-12-22). Read and
-- written only by the server, for the same person and chat; kept two days, never sent to the app.
create table if not exists public.app_rico_lookups (
  id bigint generated always as identity primary key,
  chat_id uuid not null,
  account text not null check (account in ('rozha','yunis','ahmad')),
  access text not null default '' check (length(access) <= 200),
  tool text not null check (length(tool) <= 60),
  args text not null default '' check (length(args) <= 600),
  result text not null check (length(result) <= 4000),
  at timestamptz not null default now()
);
create index if not exists app_rico_lookups_chat on public.app_rico_lookups (chat_id, account, id desc);
create index if not exists app_rico_lookups_at on public.app_rico_lookups (at);
alter table public.app_rico_lookups enable row level security;
revoke all on public.app_rico_lookups from public, anon, authenticated;
grant select, insert, delete on public.app_rico_lookups to service_role;
-- A deleted chat takes them along.
create or replace function public.app_rico_lookups_forget() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.app_rico_lookups where chat_id = old.id;
  return old;
end $$;
revoke all on function public.app_rico_lookups_forget() from public, anon, authenticated;
drop trigger if exists app_rico_lookups_forget on public.app_rico_chats;
create trigger app_rico_lookups_forget after delete on public.app_rico_chats for each row execute function public.app_rico_lookups_forget();
