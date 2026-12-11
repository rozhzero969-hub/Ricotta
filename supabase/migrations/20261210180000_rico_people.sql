-- Rico 2026-12-10: people reach each other through Rico.
--  * app_order_requests: "Remind Yunis to order oranges" -- a list of items for one person to order. It
--    waits on their Order screen until they add it to the basket, send it, or put it away.
--  * app_phone_links / app_phone_codes: a person's own phone number, confirmed with a 6-digit code sent
--    by WhatsApp or SMS. Only a hash of the code is kept; it works once, for 10 minutes.
--  * app_connections: other apps and websites Rico may use (Admin > Connections). A website link's
--    signing secret and any sign-in tokens stay here, on the server only.
--  * app_screen_notes: a note one person asks Rico to pin on others' screens ("Rozh loves you", with
--    hearts). It stays until each person puts it away (hidden_for) or the sender takes it back (removed_at).
-- Only the API (service role) reads or writes these tables.

create table if not exists public.app_order_requests (
  id uuid primary key default gen_random_uuid(),
  from_account text not null check (from_account in ('rozha','yunis','ahmad')),
  to_account text not null check (to_account in ('rozha','yunis','ahmad')),
  lines jsonb not null check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) between 1 and 40 and octet_length(lines::text) <= 16384),
  note text check (note is null or length(note) <= 300),
  status text not null default 'open' check (status in ('open','added','sent','dismissed')),
  created_at timestamptz not null default now(),
  done_at timestamptz,
  done_by text
);
create index if not exists app_order_requests_to on public.app_order_requests (to_account, status, created_at desc);
alter table public.app_order_requests enable row level security;
revoke all on public.app_order_requests from public, anon, authenticated;
grant select, insert, update on public.app_order_requests to service_role;
drop trigger if exists app_signal_order_requests on public.app_order_requests;
create trigger app_signal_order_requests after insert or update on public.app_order_requests
  for each statement execute function public.app_signal_bump('inbox');

create table if not exists public.app_phone_links (
  account text primary key check (account in ('rozha','yunis','ahmad')),
  phone text not null check (phone ~ '^\+[0-9]{8,15}$'),
  channel text not null check (channel in ('whatsapp','sms')),
  verified_at timestamptz not null default now()
);
alter table public.app_phone_links enable row level security;
revoke all on public.app_phone_links from public, anon, authenticated;
grant select, insert, update, delete on public.app_phone_links to service_role;

create table if not exists public.app_phone_codes (
  account text primary key check (account in ('rozha','yunis','ahmad')),
  phone text not null check (phone ~ '^\+[0-9]{8,15}$'),
  channel text not null check (channel in ('whatsapp','sms')),
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0 check (attempts >= 0),
  sent_at timestamptz not null default now(),
  sends_today integer not null default 1 check (sends_today >= 0),
  sends_day date not null default (now() at time zone 'Asia/Baghdad')::date,
  locked_until timestamptz
);
alter table public.app_phone_codes enable row level security;
revoke all on public.app_phone_codes from public, anon, authenticated;
grant select, insert, update, delete on public.app_phone_codes to service_role;

create table if not exists public.app_connections (
  id text primary key check (length(id) between 1 and 60),
  kind text not null check (kind in ('webhook','google')),
  name text not null check (length(name) between 1 and 60),
  url text check (url is null or (length(url) <= 500 and url ~ '^https://')),
  secret text check (secret is null or length(secret) <= 200),
  tokens jsonb check (tokens is null or jsonb_typeof(tokens) = 'object'),
  scopes text[] not null default '{}',
  enabled boolean not null default true,
  added_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_used_at timestamptz,
  last_status text check (last_status is null or length(last_status) <= 60)
);
alter table public.app_connections enable row level security;
revoke all on public.app_connections from public, anon, authenticated;
grant select, insert, update, delete on public.app_connections to service_role;

-- A Google sign-in in progress: the random state sent to Google, checked once when it comes back.
create table if not exists public.app_oauth_states (
  state text primary key check (length(state) between 20 and 100),
  account text not null,
  created_at timestamptz not null default now()
);
alter table public.app_oauth_states enable row level security;
revoke all on public.app_oauth_states from public, anon, authenticated;
grant select, insert, delete on public.app_oauth_states to service_role;

create table if not exists public.app_screen_notes (
  id uuid primary key default gen_random_uuid(),
  from_account text not null check (from_account in ('rozha','yunis','ahmad')),
  to_accounts text[] not null check (cardinality(to_accounts) between 1 and 3 and to_accounts <@ array['rozha','yunis','ahmad']::text[]),
  body text not null check (length(body) between 1 and 300),
  look text not null default 'hearts' check (look in ('hearts','confetti','stars','plain')),
  hidden_for text[] not null default '{}' check (hidden_for <@ array['rozha','yunis','ahmad']::text[]),
  created_at timestamptz not null default now(),
  removed_at timestamptz
);
create index if not exists app_screen_notes_recent on public.app_screen_notes (created_at desc) where removed_at is null;
alter table public.app_screen_notes enable row level security;
revoke all on public.app_screen_notes from public, anon, authenticated;
grant select, insert, update on public.app_screen_notes to service_role;
drop trigger if exists app_signal_screen_notes on public.app_screen_notes;
create trigger app_signal_screen_notes after insert or update on public.app_screen_notes
  for each statement execute function public.app_signal_bump('inbox');
