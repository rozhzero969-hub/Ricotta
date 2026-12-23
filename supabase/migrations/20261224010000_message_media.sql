-- Photos and voice messages in direct messages (Rozh, 2026-12-24). Like the words, they are kept for good and
-- only the two people in the conversation can open them (the server hands out short-lived links to those two).
alter table public.app_messages add column if not exists media jsonb;
alter table public.app_messages drop constraint if exists app_messages_body_check;
alter table public.app_messages add constraint app_messages_body_check
  check (length(body) <= 1000 and (length(body) >= 1 or media is not null));
alter table public.app_messages drop constraint if exists app_messages_media_check;
alter table public.app_messages add constraint app_messages_media_check
  check (media is null or (jsonb_typeof(media) = 'object' and coalesce(media->>'kind', '') in ('photo','voice')
    and length(coalesce(media->>'path', '')) between 10 and 200 and length(media::text) < 1500));
do $$ begin
 if to_regclass('storage.buckets') is not null then
  insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values('message-media','message-media',false,3300000,array['image/jpeg','audio/mp4','audio/wav']) on conflict(id) do nothing;
 end if;
end $$;
