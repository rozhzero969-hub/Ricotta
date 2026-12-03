-- Friendly Admin labels for the independent per-account permission lists.
-- Null uses the localized app default. The owner's Admin role is fixed.
alter table public.app_accounts add column role_label text;
alter table public.app_accounts add constraint app_accounts_role_label_valid check (
  role_label is null or (id in ('yunis', 'ahmad')
    and char_length(role_label) between 1 and 40 and role_label = btrim(role_label)
    and role_label !~ '[[:cntrl:]]'
    and lower(role_label) not in ('admin', 'administrator', 'بەڕێوەبەر', 'المشرف', 'مسؤول النظام'))
);

create function public.app_internal_set_role_label(p_actor text, p_account text, p_label text, p_device text)
returns text language plpgsql security invoker set search_path = '' as $$
declare old_label text;
begin
  if p_actor is distinct from 'rozha' or p_account is null or p_account not in ('yunis', 'ahmad') then
    raise exception 'Forbidden';
  end if;
  select role_label into old_label from public.app_accounts where id = p_account for update;
  if not found then raise exception 'Unknown account'; end if;
  if old_label is distinct from p_label then
    update public.app_accounts set role_label = p_label where id = p_account;
    insert into public.app_audit_events(id,actor,device_id,action,payload)
      values('audit_' || pg_catalog.gen_random_uuid()::text,'rozha',left(p_device, 200),'role_label_changed',
        jsonb_build_object('account',p_account));
  end if;
  return p_label;
end $$;
revoke all on function public.app_internal_set_role_label(text,text,text,text) from public, anon, authenticated;
grant execute on function public.app_internal_set_role_label(text,text,text,text) to service_role;
