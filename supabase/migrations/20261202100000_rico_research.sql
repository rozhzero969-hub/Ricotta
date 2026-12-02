-- Rico's invoice research (rico-research.ts): one row per question Rico answers from Ricotta Restaurant's
-- invoices. The answer is worked out on the server at once (result); when Rico on the Mac can go
-- through the receipts while people watch, plan lists them and progress says how far he is.
create table if not exists public.app_rico_research (
  id uuid primary key default gen_random_uuid(),
  account text not null,
  status text not null default 'done' check (status in ('queued', 'running', 'done', 'failed', 'cancelled')),
  query jsonb not null default '{}'::jsonb,
  plan jsonb not null default '[]'::jsonb,
  progress jsonb not null default '{}'::jsonb,
  result jsonb not null default '{}'::jsonb,
  started_mac boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists app_rico_research_status on public.app_rico_research (status, created_at);
alter table public.app_rico_research enable row level security;
revoke all on public.app_rico_research from anon, authenticated;
