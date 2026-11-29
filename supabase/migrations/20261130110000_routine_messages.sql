-- 2026-11-30: Rico writes each reminder's message once, when it is saved, in English, Kurdish and Arabic
-- (like a note from him, not the words typed), and sends that one when it comes. Null: the plain words.
alter table public.app_rico_routines add column if not exists message jsonb
  check (message is null or (jsonb_typeof(message) = 'object' and octet_length(message::text) <= 3000));
