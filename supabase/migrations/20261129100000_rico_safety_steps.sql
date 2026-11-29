-- 2026-11-29: Rico's steps are checked by the database itself, whatever the API or Rico would do.
-- A receipt is approved only from "review", by a person, after a fresh photo of what Rico filled in; it
-- is saved only after Rico recorded that he pressed Save, and Save is recorded once per send. A
-- transfer is the same, except that "Move without asking again" (the sender's own setting) counts as
-- the approval when it is sent. When a stopped one is sent again, the time Save or Move it was last
-- pressed is kept (prior_pressed_at), so Rico first checks Ricotta Restaurant for that earlier attempt.

alter table public.app_rr_receipts add column if not exists prior_pressed_at timestamptz;
alter table public.app_rr_transfers add column if not exists prior_pressed_at timestamptz;

create or replace function public.app_rr_fresh_photo(p_photos jsonb, p_since timestamptz)
returns boolean language sql immutable set search_path = '' as $$
  select exists (select 1 from jsonb_array_elements(coalesce(p_photos, '[]'::jsonb)) p
    where p ->> 'kind' = 'before' and (p_since is null or (p ->> 'at')::timestamptz >= p_since));
$$;
revoke all on function public.app_rr_fresh_photo(jsonb, timestamptz) from public, anon, authenticated;

create or replace function public.app_rr_receipt_steps() returns trigger language plpgsql set search_path = '' as $$
begin
 if tg_op = 'INSERT' then
  if new.status in ('approved','saving','saved') or new.pressed_at is not null then raise exception 'rico_steps: a receipt starts as a draft'; end if;
  return new;
 end if;
 if new.status is distinct from old.status then
  if new.status = 'approved' and (old.status <> 'review' or new.approved_at is null
     or (new.sent_at is not null and new.approved_at < new.sent_at) or not public.app_rr_fresh_photo(new.photos, new.sent_at)) then
   raise exception 'rico_steps: approved only from review, after a fresh photo';
  end if;
  if new.status = 'saving' and old.status <> 'approved' then raise exception 'rico_steps: saving only after approval'; end if;
  if new.status = 'saved' and (old.status not in ('approved','saving') or new.pressed_at is null) then
   raise exception 'rico_steps: saved only after Save was pressed';
  end if;
 end if;
 if new.pressed_at is not null and new.pressed_at is distinct from old.pressed_at then
  if old.pressed_at is not null or new.status not in ('approved','saving') or coalesce(new.approved_by, '') not in ('rozha','yunis') then
   raise exception 'rico_steps: Save is pressed once, after a person approved';
  end if;
 end if;
 return new;
end $$;
drop trigger if exists app_rr_receipt_steps on public.app_rr_receipts;
create trigger app_rr_receipt_steps before insert or update on public.app_rr_receipts for each row execute function public.app_rr_receipt_steps();

create or replace function public.app_rr_transfer_steps() returns trigger language plpgsql set search_path = '' as $$
begin
 if tg_op = 'INSERT' then
  if new.status in ('approved','moving','moved') or new.pressed_at is not null or new.approved_by is not null then raise exception 'rico_steps: a transfer starts as a draft'; end if;
  return new;
 end if;
 -- Approved at sending only with "Move without asking again".
 if new.approved_by is not null and new.status in ('queued','filling') and not new.auto then
  raise exception 'rico_steps: approved before the photo only with Move without asking again';
 end if;
 if new.status is distinct from old.status then
  if new.status = 'approved' and (old.status <> 'review' or new.approved_at is null or not public.app_rr_fresh_photo(new.photos, new.sent_at)) then
   raise exception 'rico_steps: approved only from review, after a fresh photo';
  end if;
  if new.status = 'moving' and not (old.status = 'approved' or (old.status = 'filling' and new.auto and new.approved_by is not null)) then
   raise exception 'rico_steps: moving only after approval';
  end if;
  if new.status = 'moved' and (old.status not in ('approved','moving') or new.pressed_at is null) then
   raise exception 'rico_steps: moved only after Move it was pressed';
  end if;
 end if;
 if new.pressed_at is not null and new.pressed_at is distinct from old.pressed_at then
  if old.pressed_at is not null or new.status not in ('approved','moving') or coalesce(new.approved_by, '') not in ('rozha','yunis') then
   raise exception 'rico_steps: Move it is pressed once, after approval';
  end if;
 end if;
 return new;
end $$;
drop trigger if exists app_rr_transfer_steps on public.app_rr_transfers;
create trigger app_rr_transfer_steps before insert or update on public.app_rr_transfers for each row execute function public.app_rr_transfer_steps();
