-- Order links (2026-12-11, Rozh): she prepares an order and, instead of sending it to the suppliers, shares
-- it as a link. Whoever opens it (signed in, with the Order screen) gets the order in their own basket to
-- change and send. A link works for 24 hours. The id is a random UUID, and only the API reads this table.
create table if not exists public.app_order_links (
  id uuid primary key default gen_random_uuid(),
  from_account text not null check (from_account in ('rozha','yunis','ahmad')),
  lines jsonb not null check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) between 1 and 200 and octet_length(lines::text) <= 65536),
  note text check (note is null or length(note) <= 300),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  opened jsonb not null default '{}'::jsonb check (jsonb_typeof(opened) = 'object' and octet_length(opened::text) <= 512)
);
create index if not exists app_order_links_from on public.app_order_links (from_account, created_at desc);
alter table public.app_order_links enable row level security;
revoke all on public.app_order_links from public, anon, authenticated;
grant select, insert, update on public.app_order_links to service_role;
