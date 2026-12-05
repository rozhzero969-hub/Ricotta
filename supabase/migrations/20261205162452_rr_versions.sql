-- Change counters for receipts, transfers and Ricotta Restaurant's lists, so an app that already has the
-- newest copy of a list is told "nothing new" in a few bytes instead of being sent the whole list again
-- (api/rr-versions.ts). The lists were most of the project's data traffic (egress).
create table if not exists public.app_rr_versions (
  kind text primary key check (kind in ('receipts', 'transfers', 'catalog')),
  n bigint not null default 0,
  at timestamptz not null default now()
);
alter table public.app_rr_versions enable row level security;
revoke all on public.app_rr_versions from public, anon, authenticated;
grant all on public.app_rr_versions to service_role;
insert into public.app_rr_versions(kind) values ('receipts'), ('transfers'), ('catalog') on conflict (kind) do nothing;

create or replace function public.app_rr_version_bump() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.app_rr_versions set n = n + 1, at = now() where kind = tg_argv[0];
  return null;
end $$;
revoke all on function public.app_rr_version_bump() from public, anon, authenticated;

drop trigger if exists app_rr_version_receipts on public.app_rr_receipts;
create trigger app_rr_version_receipts after insert or update or delete on public.app_rr_receipts
  for each statement execute function public.app_rr_version_bump('receipts');
drop trigger if exists app_rr_version_transfers on public.app_rr_transfers;
create trigger app_rr_version_transfers after insert or update or delete on public.app_rr_transfers
  for each statement execute function public.app_rr_version_bump('transfers');
-- The lists: any change but the stock read time (that one is sent on its own, every time).
drop trigger if exists app_rr_version_catalog_insert on public.app_rr_catalog;
create trigger app_rr_version_catalog_insert after insert on public.app_rr_catalog
  for each row execute function public.app_rr_version_bump('catalog');
drop trigger if exists app_rr_version_catalog on public.app_rr_catalog;
create trigger app_rr_version_catalog after update on public.app_rr_catalog
  for each row when ((old.data - 'stockAt') is distinct from (new.data - 'stockAt'))
  execute function public.app_rr_version_bump('catalog');
