-- Profiles (2026-12-11, Rozh): each person can set the name others see, a profile photo, and their own
-- 6-digit password (PIN), after confirming the current one.
--  * display_name: shown instead of the standard name ("Rozh", "Yunis", "Ahmad") when set.
--  * photo: a small square JPEG (256 x 256) as a data URL; photo_v counts changes so phones fetch it again
--    only when it changed.
alter table public.app_accounts add column if not exists display_name text;
alter table public.app_accounts add column if not exists photo text;
alter table public.app_accounts add column if not exists photo_v integer not null default 0;
do $$ begin
  alter table public.app_accounts add constraint app_accounts_display_name_len check (display_name is null or char_length(display_name) between 1 and 30);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.app_accounts add constraint app_accounts_photo_shape check (photo is null or (photo like 'data:image/jpeg;base64,%' and octet_length(photo) <= 120000));
exception when duplicate_object then null; end $$;

-- Changes the signed-in person's own PIN. The current PIN must match, the new one can't be another
-- account's PIN or the recovery code (sign-in finds the account by its PIN). Other phones of this
-- account are signed out, this one stays signed in, and it is written to the security log.
create or replace function public.app_internal_set_own_pin(p_account text, p_current text, p_new text, p_session uuid)
returns text language plpgsql security definer set search_path = 'public', 'extensions', 'pg_temp' as $$
declare keep_device text;
begin
  if p_account is null or p_account not in ('rozha', 'yunis', 'ahmad') or p_new is null or p_new !~ '^[0-9]{6}$' then return 'invalid'; end if;
  perform id from public.app_accounts order by id for update;
  select device_id into keep_device from public.app_sessions
    where id = p_session and account = p_account and revoked_at is null and expires_at > now() for update;
  if not found then return 'forbidden'; end if;
  if p_current is null or p_current !~ '^[0-9]{6}$'
     or not exists (select 1 from public.app_accounts where id = p_account and extensions.crypt(p_current, pin_hash) = pin_hash) then return 'wrong'; end if;
  if p_new = p_current then return 'same'; end if;
  if exists (select 1 from public.app_accounts where id <> p_account and pin_hash is not null and extensions.crypt(p_new, pin_hash) = pin_hash)
     or exists (select 1 from public.app_secrets where key = 'recovery_code_hash' and extensions.crypt(p_new, value) = value) then return 'duplicate'; end if;
  update public.app_accounts set pin_hash = extensions.crypt(p_new, extensions.gen_salt('bf', 12)), updated_at = now() where id = p_account;
  update public.app_sessions set revoked_at = now() where account = p_account and revoked_at is null and id <> p_session;
  update public.app_devices set logged_in = false, updated_at = now() where account = p_account and logged_in and id is distinct from keep_device;
  insert into public.app_audit_events(id, actor, device_id, action, payload)
    values ('audit_' || extensions.gen_random_uuid()::text, p_account, keep_device, 'change_own_pin', '{}'::jsonb);
  return 'ok';
end $$;
revoke all on function public.app_internal_set_own_pin(text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.app_internal_set_own_pin(text, text, text, uuid) to service_role;
