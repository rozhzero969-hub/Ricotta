-- Calmer screen notes (2026-12-11, Rozh): a note shows once at a calm moment and then gets out of the way.
--  * seen: {account: when they first saw it}. A seen note clears by itself at the end of that day (Baghdad);
--    one not seen yet waits up to 7 days.
--  * reactions: {account: {kind: love | thanks, at}}. Love or Thanks goes back to the sender and puts the
--    note away for the person who answered.
alter table public.app_screen_notes add column if not exists seen jsonb not null default '{}'::jsonb;
alter table public.app_screen_notes add column if not exists reactions jsonb not null default '{}'::jsonb;
do $$ begin
  alter table public.app_screen_notes add constraint app_screen_notes_seen_obj check (jsonb_typeof(seen) = 'object' and octet_length(seen::text) <= 512);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.app_screen_notes add constraint app_screen_notes_reactions_obj check (jsonb_typeof(reactions) = 'object' and octet_length(reactions::text) <= 1024);
exception when duplicate_object then null; end $$;
-- The daily limit counts a sender's notes since midnight.
create index if not exists app_screen_notes_from_day on public.app_screen_notes (from_account, created_at desc);
