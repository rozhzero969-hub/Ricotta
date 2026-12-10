create table public.app_rico_shift (
  kind text not null check (kind in ('count','barcode','follow','cutoff')),
  id text not null check (length(id) between 1 and 200),
  data jsonb not null check (jsonb_typeof(data)='object' and octet_length(data::text)<=16384),
  revision integer not null default 1 check (revision>0),
  updated_by text not null,
  updated_at timestamptz not null default now(),
  primary key(kind,id)
);
alter table public.app_rico_shift enable row level security;
revoke all on public.app_rico_shift from public,anon,authenticated;
grant select,insert,update on public.app_rico_shift to service_role;
