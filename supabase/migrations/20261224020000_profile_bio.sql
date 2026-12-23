-- Profiles: a few words about yourself, written by you and seen by the team (2026-12-24).
alter table public.app_accounts add column if not exists bio text;
alter table public.app_accounts drop constraint if exists app_accounts_bio_valid;
alter table public.app_accounts add constraint app_accounts_bio_valid
  check (bio is null or char_length(bio) between 1 and 160);
