-- Clean-up of leftovers found in the 2026-11-29 database audit. Safe to apply before any code
-- deploy: nothing in the app, the API, send-push, the Mac helper or the Mac app reads or writes
-- anything removed here. A full JSON backup was taken first
-- (~/Documents/Ricotta-db-backups-2026-11-29). Every statement can be run twice.

-- 1. app_rr_helper.auto_approve: the old "Rico approves by himself" switch. Since 2026-11-09 a
--    person always approves (the person_approves check on receipts and transfers) and this column
--    was pinned to false by app_rr_helper_never_auto. No code uses it. With the column gone there
--    is nothing left to switch on. The receipts signal trigger watched it, so it is rebuilt first
--    with the same conditions minus that one.
drop trigger if exists app_signal_receipts_helper on public.app_rr_helper;
create trigger app_signal_receipts_helper after update on public.app_rr_helper for each row
  when (old.signed_in is distinct from new.signed_in or old.stopped is distinct from new.stopped
    or old.mode is distinct from new.mode or old.command is distinct from new.command or old.launch_result is distinct from new.launch_result
    or old.launch_at is distinct from new.launch_at
    or old.sync_state is distinct from new.sync_state or old.sync_done_at is distinct from new.sync_done_at
    or (old.last_seen is null) <> (new.last_seen is null) or old.last_seen < now() - interval '2 minutes'
    or (old.launcher_seen is null) <> (new.launcher_seen is null) or old.launcher_seen < now() - interval '2 minutes')
  execute function public.app_signal_bump('receipts');
alter table public.app_rr_helper drop constraint if exists app_rr_helper_never_auto;
alter table public.app_rr_helper drop column if exists auto_approve;

-- 2. Phone/account pairs whose phone row is gone. Phones are removed 30 days after signing out,
--    but their pairs were kept forever. Remove the orphans now and in the nightly clean-up.
delete from public.app_device_accounts da
 where not exists (select 1 from public.app_devices d where d.id = da.device_id);

create or replace function public.app_internal_cleanup()
returns void language plpgsql set search_path = '' as $$
begin
 perform public.app_internal_monthly_cleanup();
 perform public.app_internal_make_backup();
 delete from public.app_item_undo where expires_at<=now();
 delete from public.app_login_attempts where attempted_at<now()-interval '2 days';
 delete from public.app_sessions where coalesce(revoked_at,expires_at)<now()-interval '2 days';
 delete from public.app_devices where not logged_in and coalesce(last_seen,updated_at)<now()-interval '30 days';
 delete from public.app_device_accounts da where not exists (select 1 from public.app_devices d where d.id = da.device_id);
 delete from public.app_assistant_alerts where sent_at<now()-interval '30 days';
 delete from public.app_assistant_usage where created_at<now()-interval '90 days';
 delete from public.app_rico_inbox where created_at<now()-interval '30 days';
 delete from public.app_security_events where occurred_at<now()-interval '90 days';
 delete from public.app_problem_reports where (resolved_at is not null and resolved_at<now()-interval '30 days') or last_at<now()-interval '120 days';
 delete from public.app_usage_batches where created_at<now()-interval '7 days';
end $$;
revoke all on function public.app_internal_cleanup() from public, anon, authenticated;
grant execute on function public.app_internal_cleanup() to service_role;

-- 3. The public "item-photos" bucket from the item pictures feature removed in #144. It is empty
--    and nothing uploads to it any more. Only removed while it holds no files. (The test database
--    has no storage schema, so this step is skipped there.)
do $$
declare empty boolean;
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then return; end if;
  execute $q$select exists (select 1 from storage.buckets where id = 'item-photos')
    and not exists (select 1 from storage.objects where bucket_id = 'item-photos')$q$ into empty;
  if empty then
    perform set_config('storage.allow_delete_query', 'true', true);
    execute $q$delete from storage.buckets where id = 'item-photos'$q$;
  end if;
end $$;
