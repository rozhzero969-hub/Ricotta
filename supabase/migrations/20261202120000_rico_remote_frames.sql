-- Watching Rico from another device (a PC, a phone): Rico on the Mac sends his screen through the server,
-- only while someone is watching. One row: the newest picture and where his pointer is. The picture is
-- cleared as soon as nobody is watching. Only the api function (service role) reads or writes it.
create table if not exists public.app_rico_frames (
  id boolean primary key default true check (id),
  seq bigint not null default 0,
  image text,
  pointer text,
  at timestamptz,
  wanted_at timestamptz
);
insert into public.app_rico_frames (id) values (true) on conflict do nothing;
alter table public.app_rico_frames enable row level security;
revoke all on public.app_rico_frames from anon, authenticated;
