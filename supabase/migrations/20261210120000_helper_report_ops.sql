-- Gemini's reports carry an id that stays the same when he sends one again after a lost answer.
-- The id of the last report written is kept on the row, so the same report sent twice is written once
-- (and "about to press Save" sent again is answered "ok" instead of "already pressed").
alter table public.app_rr_receipts add column if not exists last_op text check (last_op is null or char_length(last_op) <= 64);
alter table public.app_rr_transfers add column if not exists last_op text check (last_op is null or char_length(last_op) <= 64);

-- The approval photo comes in ordered pages when the form is long (set, page, pages on each photo).
-- A person can approve only once a whole set of this send is there: a set with a page missing does not
-- count. A photo without a set (one single picture, or an older helper) counts as a whole set of one.
create or replace function public.app_rr_fresh_photo(p_photos jsonb, p_since timestamptz)
returns boolean language sql immutable set search_path = '' as $$
  with b as (
    select p from jsonb_array_elements(coalesce(p_photos, '[]'::jsonb)) p
    where p ->> 'kind' = 'before' and (p_since is null or (p ->> 'at')::timestamptz >= p_since))
  select exists (select 1 from b where p ->> 'set' is null)
      or exists (select 1 from b where p ->> 'set' is not null group by p ->> 'set'
                 having min((p ->> 'pages')::int) = max((p ->> 'pages')::int)
                    and count(distinct (p ->> 'page')::int) = max((p ->> 'pages')::int)
                    and min((p ->> 'page')::int) >= 1 and max((p ->> 'page')::int) <= max((p ->> 'pages')::int));
$$;
revoke all on function public.app_rr_fresh_photo(jsonb, timestamptz) from public, anon, authenticated;
