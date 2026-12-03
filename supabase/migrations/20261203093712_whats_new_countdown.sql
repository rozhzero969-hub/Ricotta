-- One shared What's New countdown. Orders sessions are checked by the Edge API, not PostgREST.
create table public.app_whats_new_countdown (
  singleton boolean primary key default true check (singleton),
  ends_at timestamptz,
  duration_ms bigint,
  version uuid,
  check ((ends_at is null and duration_ms is null and version is null) or
         (ends_at is not null and duration_ms is not null and version is not null
          and duration_ms between 1 and 31622400000))
);
insert into public.app_whats_new_countdown (singleton) values (true);
alter table public.app_whats_new_countdown enable row level security;
revoke all on public.app_whats_new_countdown from public, anon, authenticated;
grant select, update on public.app_whats_new_countdown to service_role;

create function public.app_internal_whats_new_countdown(
  p_actor text, p_action text, p_expected_version uuid, p_ends_at timestamptz
) returns jsonb
language plpgsql security invoker
set search_path = ''
as $$
declare
  countdown public.app_whats_new_countdown%rowtype;
  now_at timestamptz;
  next_duration bigint;
  next_end timestamptz;
  next_version uuid;
  manage boolean := p_actor = 'rozha';
begin
  if p_actor is null or p_actor not in ('rozha', 'yunis', 'ahmad') then
    return jsonb_build_object('error', 'forbidden');
  end if;
  if p_action = 'read' then
    select * into strict countdown from public.app_whats_new_countdown where singleton;
  elsif not manage then
    return jsonb_build_object('error', 'forbidden');
  elsif p_action is null or p_action not in ('set', 'reset', 'remove') then
    return jsonb_build_object('error', 'invalid_countdown');
  else
    -- Serialize writes to the singleton so a stale admin device can't overwrite a newer change.
    select * into strict countdown from public.app_whats_new_countdown where singleton for update;
    if countdown.version is distinct from p_expected_version then
      return jsonb_build_object('error', 'countdown_changed');
    end if;
    now_at := date_trunc('milliseconds', clock_timestamp());
    if p_action = 'set' then
      if p_ends_at is null or not isfinite(p_ends_at) or p_ends_at <= now_at
        or p_ends_at > now_at + interval '8784 hours' then
        return jsonb_build_object('error', 'invalid_countdown');
      end if;
      next_duration := floor(extract(epoch from (p_ends_at - now_at)) * 1000);
      if next_duration < 1 then
        return jsonb_build_object('error', 'invalid_countdown');
      end if;
      next_end := p_ends_at;
      next_version := gen_random_uuid();
    else
      if countdown.version is null then
        return jsonb_build_object('error', 'countdown_changed');
      end if;
      if p_action = 'reset' then
        next_duration := countdown.duration_ms;
        next_end := now_at + next_duration * interval '1 millisecond';
        next_version := gen_random_uuid();
      end if;
    end if;
    update public.app_whats_new_countdown
      set ends_at = next_end, duration_ms = next_duration, version = next_version
      where singleton returning * into strict countdown;
  end if;
  if now_at is null then now_at := date_trunc('milliseconds', clock_timestamp()); end if;
  return jsonb_build_object(
    'canManage', manage, 'serverNow', now_at,
    'countdown', case when countdown.version is not null and (manage or countdown.ends_at > now_at)
      then jsonb_build_object('endsAt', countdown.ends_at, 'durationMs', countdown.duration_ms, 'version', countdown.version)
      else null end
  );
end;
$$;
revoke all on function public.app_internal_whats_new_countdown(text, text, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.app_internal_whats_new_countdown(text, text, uuid, timestamptz) to service_role;
