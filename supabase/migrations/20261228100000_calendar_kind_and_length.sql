-- Calendar: a workout is with the coach or done alone, has a length, and may have a date without an hour.
-- Existing rows and callers that do not name the new values get them from the membership and the settings.
alter table public.calendar_workouts
  add column kind text,
  add column duration_minutes integer,
  add column has_time boolean not null default true;
alter table public.group_sessions add column duration_minutes integer not null default 60 check (duration_minutes between 15 and 240);

-- With the coach for a personal or a group membership, alone for every other one. A date that no membership covers
-- follows the latest one that began before it, so a series booked past the end of a term keeps its kind.
create function or_private.default_workout_kind(p_relationship_id uuid, p_at timestamptz) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case when m.tier in ('personal','group') then 'coach' else 'self' end
    from public.memberships m, (select timezone('Asia/Jerusalem', p_at)::date as day) d
    where m.relationship_id = p_relationship_id
    order by (m.starts_on <= d.day and m.ends_on > d.day and m.status = 'active') desc,
      (m.starts_on <= d.day and m.ends_on > d.day) desc, (m.starts_on <= d.day) desc, m.starts_on desc, m.id
    limit 1), 'self')
$$;

update public.calendar_workouts c set duration_minutes = 60,
  kind = case when exists (select 1 from public.group_session_participants p where p.calendar_workout_id = c.id)
    then 'coach' else or_private.default_workout_kind(c.relationship_id, c.scheduled_at) end;
alter table public.calendar_workouts
  alter column kind set not null, alter column duration_minutes set not null, alter column duration_minutes set default 60,
  add constraint calendar_workouts_kind check (kind in ('coach','self')),
  add constraint calendar_workouts_duration check (duration_minutes between 15 and 240),
  -- A workout without an hour stands at the last minute of its day, so "today" and "missed" need no exception.
  add constraint calendar_workouts_has_time check (has_time or (kind = 'self' and timezone('Asia/Jerusalem', scheduled_at)::time = time '23:59'));

-- Fills what the previous version of the application does not send. The name puts it before every other trigger.
create function or_private.fill_workout_kind() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.kind := coalesce(new.kind, or_private.default_workout_kind(new.relationship_id, new.scheduled_at));
  -- The last minute of the day means "no hour", also when the trainee or the previous version moves it there or away.
  new.has_time := new.kind = 'coach' or timezone('Asia/Jerusalem', new.scheduled_at)::time <> time '23:59';
  return new;
end;
$$;
create trigger a_workout_kind before insert or update of scheduled_at on public.calendar_workouts
for each row execute function or_private.fill_workout_kind();

-- ---------------------------------------------------------------- closed days
create function or_private.closed_days(p_from date, p_to date) returns setof date
language sql stable security definer set search_path = '' as $$
  select distinct x::date from jsonb_array_elements_text(
    coalesce((or_private.effective_setting('booking', now())).settings -> 'exception_dates', '[]'::jsonb)) x
  where x::date between p_from and p_to order by 1
$$;
-- A closed day binds trainees. The coach may still book a group on it.
create or replace function or_private.enforce_group_session_dates()
returns trigger language plpgsql security definer set search_path = '' as $$ begin return new; end; $$;

-- ---------------------------------------------------------------- what a trainee may change
-- One place decides, for the write itself and for what the trainee's screen offers.
-- First what does not depend on the new time.
create function or_private.move_refusal(w public.calendar_workouts) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  policy jsonb;
  notice integer;
begin
  if w.state <> 'planned' then return 'calendar_workout_not_planned'; end if;
  if exists (select 1 from public.group_session_participants p where p.calendar_workout_id = w.id and p.removed_at is null) then
    return 'group_moves_with_coach';
  end if;
  if or_private.restriction_applies(w.relationship_id, 'move', now()) then return 'booking_restricted'; end if;
  if w.kind = 'self' then return null; end if;
  -- A workout keeps the rules it was booked under. Closed days are the exception and hold for everyone at once.
  select v.settings into policy from public.business_setting_versions v where v.id = w.booking_policy_version_id;
  if coalesce((policy ->> 'approval_required')::boolean, false) then return 'approval_required'; end if;
  if exists (select 1 from or_private.personal_reservations r where r.workout = w.id) then return null; end if;
  notice := (policy #>> '{modes,personal,reschedule_notice_minutes}')::integer;
  if w.scheduled_at < now() + make_interval(mins => notice) then return 'reschedule_window_closed'; end if;
  if w.scheduled_at < now() + interval '24 hours' and exists (
    select 1 from public.memberships m where m.relationship_id = w.relationship_id and m.tier = 'personal' and m.status = 'active'
      and timezone('Asia/Jerusalem', w.scheduled_at)::date >= m.starts_on and timezone('Asia/Jerusalem', w.scheduled_at)::date < m.ends_on
  ) then return 'reschedule_notice_required'; end if;
  return null;
end;
$$;

create function or_private.cancel_refusal(w public.calendar_workouts) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  notice integer;
begin
  if w.state <> 'planned' then return 'calendar_workout_not_planned'; end if;
  if exists (select 1 from public.group_session_participants p where p.calendar_workout_id = w.id and p.removed_at is null) then
    return 'group_moves_with_coach';
  end if;
  if w.kind = 'self' or exists (select 1 from or_private.personal_reservations r where r.workout = w.id) then return null; end if;
  select (v.settings #>> '{modes,personal,cancel_notice_minutes}')::integer into notice
  from public.business_setting_versions v where v.id = w.booking_policy_version_id;
  if w.scheduled_at < now() + make_interval(mins => notice) then return 'cancel_window_closed'; end if;
  return null;
end;
$$;

-- Whether a workout of this length fits in the working hours of the day. Without working hours every hour fits.
create function or_private.in_working_hours(p_rules jsonb, p_at timestamptz, p_minutes integer) returns boolean
language sql immutable set search_path = '' as $$
  select p_rules is null or not (p_rules ? 'availability') or exists (
    select 1 from (select timezone('Asia/Jerusalem', p_at) as l) t,
      jsonb_array_elements(coalesce(p_rules -> 'availability' -> extract(dow from t.l)::integer::text, '[]'::jsonb)) r
    where extract(hour from t.l) * 60 + extract(minute from t.l) >= left(r ->> 0, 2)::integer * 60 + right(r ->> 0, 2)::integer
      and extract(hour from t.l) * 60 + extract(minute from t.l) + p_minutes <= left(r ->> 1, 2)::integer * 60 + right(r ->> 1, 2)::integer)
$$;

-- Then the new time itself.
create function or_private.slot_refusal(w public.calendar_workouts, p_at timestamptz) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  rules jsonb;
  local_at timestamp := timezone('Asia/Jerusalem', p_at);
  day date := local_at::date;
  coach uuid;
begin
  if p_at < now() then return 'invalid_workout_schedule'; end if;
  if w.kind = 'self' then return null; end if;
  if exists (select 1 from or_private.closed_days(day, day)) then return 'booking_date_unavailable'; end if;
  select v.settings #> '{modes,personal}' into rules from public.business_setting_versions v where v.id = w.booking_policy_version_id;
  if p_at < now() + make_interval(mins => (rules ->> 'min_lead_minutes')::integer) then return 'booking_lead_time'; end if;
  if day > or_private.today() + (rules ->> 'horizon_days')::integer then return 'booking_horizon'; end if;
  -- The whole workout has to fit in the working hours, not only its beginning.
  if not or_private.in_working_hours(rules, p_at, w.duration_minutes) then return 'outside_availability'; end if;
  if exists (select 1 from public.calendar_workouts c
    where c.relationship_id = w.relationship_id and c.id <> w.id and c.state = 'planned' and c.kind = 'coach'
      and c.scheduled_at > p_at - make_interval(mins => (rules ->> 'min_interval_minutes')::integer)
      and c.scheduled_at < p_at + make_interval(mins => (rules ->> 'min_interval_minutes')::integer)) then
    return 'booking_interval';
  end if;
  select t.coach_id into coach from public.coach_trainees t where t.id = w.relationship_id;
  if exists (select 1 from public.calendar_workouts c join public.coach_trainees t on t.id = c.relationship_id
      where t.coach_id = coach and c.id <> w.id and c.kind = 'coach' and c.state <> 'cancelled'
        and c.scheduled_at < p_at + make_interval(mins => w.duration_minutes)
        and c.scheduled_at > p_at - interval '4 hours'
        and c.scheduled_at + make_interval(mins => c.duration_minutes) > p_at
        and not exists (select 1 from public.group_session_participants p where p.calendar_workout_id = c.id))
    or exists (select 1 from public.group_sessions g where g.coach_id = coach and g.state = 'planned'
        and g.scheduled_at < p_at + make_interval(mins => w.duration_minutes)
        and g.scheduled_at > p_at - interval '4 hours'
        and g.scheduled_at + make_interval(mins => g.duration_minutes) > p_at) then
    return 'coach_time_taken';
  end if;
  return null;
end;
$$;

create function or_private.refuse_booking(p_reason text) returns void
language plpgsql set search_path = '' as $$
begin
  if p_reason is not null then
    raise exception using message = p_reason, errcode = case p_reason
      when 'invalid_workout_schedule' then 'PT422' when 'reschedule_notice_required' then '22023'
      when 'service_entitlement_required' then 'PT403' else 'PT409' end;
  end if;
end;
$$;

-- Bookings that take the coach's time wait for each other, so two people never move into the same hour.
create function or_private.lock_coach_time(p_coach uuid) returns void
language sql set search_path = '' as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('coach-time:' || p_coach::text, 0))
$$;

create or replace function or_private.enforce_booking_policy()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  relationship public.coach_trainees;
begin
  if tg_op = 'UPDATE' then
    new.booking_policy_version_id := old.booking_policy_version_id;
  end if;
  if tg_op = 'INSERT' or new.scheduled_at is distinct from old.scheduled_at then
    select * into relationship from public.coach_trainees where id = new.relationship_id for share;
    if new.kind = 'coach' then perform or_private.lock_coach_time(relationship.coach_id); end if;
  end if;
  if tg_op = 'INSERT' then
    new.booking_policy_version_id := (or_private.effective_setting('booking', now())).id;
    if or_private.restriction_applies(new.relationship_id, 'schedule', now()) then
      raise exception using errcode = 'PT409', message = 'booking_restricted';
    end if;
    return new;
  end if;
  -- Everything below binds the trainee. The coach decides about her own calendar.
  if new.scheduled_at is distinct from old.scheduled_at then
    if relationship.trainee_id = auth.uid() then
      perform or_private.refuse_booking(coalesce(or_private.move_refusal(old), or_private.slot_refusal(old, new.scheduled_at)));
    end if;
  elsif new.state = 'cancelled' and old.state = 'planned' and exists (
      select 1 from public.coach_trainees r where r.id = new.relationship_id and r.trainee_id = auth.uid()) then
    perform or_private.refuse_booking(or_private.cancel_refusal(old));
  end if;
  return new;
end;
$$;
drop trigger calendar_workouts_booking_windows on public.calendar_workouts;
drop function or_private.enforce_booking_windows();

-- ---------------------------------------------------------------- the signed 48 hours
-- Only a workout with the coach can use up a session of the package.
create or replace function or_private.snapshot_reservation()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.state='planned' and new.kind='coach' then
    insert into or_private.personal_reservations(workout,membership,policy)
      select new.id,m.id,m.policy_id from public.memberships m
      where m.relationship_id=new.relationship_id and m.status='active' and m.tier='personal'
        and m.starts_on<=timezone('Asia/Jerusalem',new.scheduled_at)::date
        and m.ends_on>timezone('Asia/Jerusalem',new.scheduled_at)::date
        and or_private.signed_v2(m)
      on conflict (workout) do nothing;
  end if;
  return new;
end;
$$;
create trigger booking_terms_kind after update of kind on public.calendar_workouts
for each row when (new.kind='coach' and old.kind='self') execute function or_private.snapshot_reservation();

create or replace function or_private.guard_personal_change()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.state='planned' and old.kind='coach' and (new.state='cancelled' or new.scheduled_at<>old.scheduled_at)
    and old.scheduled_at<=now()+interval '48 hours'
    and exists(select from or_private.personal_reservations where workout=old.id)
    and or_private.is_relationship_trainee(old.relationship_id)
    and not exists(select from or_private.late_changes c where c.workout=old.id and c.revision=old.revision
      and c.scheduled_at=old.scheduled_at
      and c.moved_to is not distinct from case when new.state<>'cancelled' then new.scheduled_at end)
  then raise exception using errcode='PT409',message='late_credit_confirmation_required'; end if;
  return new;
end;
$$;

create or replace function or_private.use_membership_session(p_relationship_id uuid,p_workout_id uuid)
returns void
language plpgsql set search_path = ''
as $$
declare
  enrollment public.memberships;
  was_covered boolean;
begin
  if exists (select 1 from public.calendar_workouts c where c.id = p_workout_id and c.kind = 'self') then return; end if;
  select * into enrollment from public.memberships m
  where m.relationship_id = p_relationship_id and m.status = 'active'
    and m.tier in ('personal','group') and m.remaining_sessions is not null
    and m.starts_on <= or_private.today() and m.ends_on > or_private.today()
  for update;
  if not found or exists (
    select 1 from public.membership_events e where e.relationship_id = p_relationship_id and e.kind = 'session_used'
      and e.request_id = p_workout_id
  ) then
    return;
  end if;
  was_covered := enrollment.remaining_sessions > 0 and not exists (
    select 1 from public.membership_freezes f where f.membership_id = enrollment.id
      and f.cancelled_at is null and f.starts_on <= or_private.today() and f.ends_on > or_private.today()
  );
  if was_covered then
    update public.memberships set remaining_sessions = remaining_sessions - 1, revision = revision + 1 where id = enrollment.id;
  end if;
  insert into public.membership_events(membership_id,relationship_id,request_id,kind,data)
  values (enrollment.id,p_relationship_id,p_workout_id,'session_used',jsonb_build_object('covered',was_covered));
end;
$$;

-- As before without the notice check: the trigger above holds it, for trainees only.
create or replace function or_private.move_workout_v1(p_id uuid, p_expected_revision bigint, p_scheduled_at timestamptz)
returns public.calendar_workouts language plpgsql security definer set search_path = '' as $$
declare
  v_calendar public.calendar_workouts;
begin
  select * into v_calendar from public.calendar_workouts
  where id = p_id and or_private.can_access(relationship_id) for update;
  if not found then
    raise exception using errcode = 'PT404', message = 'calendar_workout_not_found';
  end if;
  if v_calendar.state <> 'planned' then
    raise exception using errcode = 'PT409', message = 'calendar_workout_not_planned';
  end if;
  if v_calendar.revision > 0 and p_expected_revision = v_calendar.revision - 1
      and p_scheduled_at = v_calendar.scheduled_at then
    return v_calendar;
  end if;
  if v_calendar.revision is distinct from p_expected_revision then
    raise exception using errcode = 'PT409', message = 'calendar_revision_conflict';
  end if;
  if p_scheduled_at is null or not isfinite(p_scheduled_at) or p_scheduled_at < now() then
    raise exception using errcode = 'PT422', message = 'invalid_workout_schedule';
  end if;
  if p_scheduled_at = v_calendar.scheduled_at then
    return v_calendar;
  end if;
  perform or_private.consume_rate('workout_move', 60);
  update public.calendar_workouts set scheduled_at = p_scheduled_at, revision = revision + 1
  where id = p_id returning * into v_calendar;
  perform or_private.audit('workout_rescheduled', v_calendar.relationship_id, p_id);
  return v_calendar;
end;
$$;

create or replace function or_private.trainee_change_booking(workout uuid,expected bigint,replacement timestamptz,accept_credit boolean)
returns void language plpgsql security definer set search_path='' as $$
declare
  w public.calendar_workouts;
  snapshot or_private.personal_reservations;
  receipt_id uuid;
  known_time text;
  membership public.memberships;
begin
  select * into w from public.calendar_workouts c where c.id=workout
    and or_private.is_relationship_trainee(c.relationship_id) for update;
  if not found or exists(select from public.group_session_participants where calendar_workout_id=w.id and removed_at is null)
    then raise exception using errcode='PT404',message='calendar_workout_not_found'; end if;
  if w.revision=expected+1 and ((w.state='cancelled' and replacement is null)
    or (w.state='planned' and w.scheduled_at=replacement)) then return; end if;
  if w.revision is distinct from expected or w.state<>'planned' then
    raise exception using errcode='PT409',message='calendar_revision_conflict';
  end if;
  if replacement=w.scheduled_at then return; end if;
  if not or_private.service_entitled(w.relationship_id) then perform or_private.refuse_booking('service_entitlement_required'); end if;
  -- A change that cannot be made is refused before anyone is asked to give up a session for it.
  perform or_private.refuse_booking(case when replacement is null then or_private.cancel_refusal(w)
    else coalesce(or_private.move_refusal(w),or_private.slot_refusal(w,replacement)) end);
  select * into snapshot from or_private.personal_reservations b where b.workout=w.id;
  if found and w.kind='coach' and w.scheduled_at<=now()+interval '48 hours' then
    if accept_credit is not true then
      raise exception using errcode='PT409',message='late_credit_confirmation_required';
    end if;
    perform 1 from public.coach_trainees where id=w.relationship_id and active for share;
    if not found then raise insufficient_privilege; end if;
    select * into membership from public.memberships m where m.id=snapshot.membership
      and m.relationship_id=w.relationship_id and m.status='active' and m.remaining_sessions>0 for update;
    if not found then raise exception using errcode='PT409',message='session_balance_unavailable'; end if;
    insert into or_private.late_changes(workout,revision,scheduled_at,moved_to)
      values(w.id,w.revision,w.scheduled_at,replacement) returning receipt into receipt_id;
    update public.memberships set remaining_sessions=remaining_sessions-1,revision=revision+1 where id=membership.id;
    insert into public.membership_events(membership_id,relationship_id,request_id,kind,data)
    values(membership.id,w.relationship_id,receipt_id,'session_used',jsonb_build_object(
      'covered',true,'reason','late_change','workout',w.id,'revision',w.revision,'policy',snapshot.policy));
  end if;
  if replacement is null then
    perform or_private.trainee_cancel_workout(w.id,w.revision);
  else
    perform or_private.move_workout_v1(w.id,w.revision,replacement);
  end if;
  -- One open alert for a workout: a second change keeps the time the coach last knew, and a return to it cancels the alert.
  select split_part(n.dedupe_key,':',4) into known_time from public.notifications n
    where n.relationship_id=w.relationship_id and n.read_at is null and n.kind in ('booking_moved','booking_cancelled')
      and split_part(n.dedupe_key,':',2)=w.id::text order by n.created_at desc,n.id limit 1;
  known_time:=coalesce(known_time,extract(epoch from w.scheduled_at)::bigint::text);
  update public.notifications n set read_at=clock_timestamp()
    where n.relationship_id=w.relationship_id and n.read_at is null and n.kind in ('booking_moved','booking_cancelled')
      and split_part(n.dedupe_key,':',2)=w.id::text;
  if replacement is null or known_time<>extract(epoch from replacement)::bigint::text then
    perform or_private.notify(r.coach_id,r.id,case when replacement is null then 'booking_cancelled' else 'booking_moved' end,
      concat_ws(':','booking',w.id,w.revision+1,known_time,extract(epoch from replacement)::bigint),'attention')
      from public.coach_trainees r where r.id=w.relationship_id;
  end if;
end;
$$;

-- What the trainee's calendar shows for one workout and one day. It asks the same functions that decide about the write.
create function or_private.trainee_booking_options(p_id uuid, p_day date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  w public.calendar_workouts;
  policy jsonb;
  held uuid;
  late boolean;
  fixed text;
  minute integer;
  local_at timestamp;
  at timestamptz;
  reason text;
  reasons text[] := '{}';
  times text[] := '{}';
begin
  select * into w from public.calendar_workouts c where c.id = p_id and or_private.is_relationship_trainee(c.relationship_id);
  if not found then raise exception using errcode = 'PT404', message = 'calendar_workout_not_found'; end if;
  select r.membership into held from or_private.personal_reservations r where r.workout = w.id;
  late := held is not null and w.kind = 'coach' and w.scheduled_at <= now() + interval '48 hours';
  fixed := case when not or_private.service_entitled(w.relationship_id) then 'service_entitlement_required' end;
  select v.settings into policy from public.business_setting_versions v where v.id = w.booking_policy_version_id;
  if p_day is not null and isfinite(p_day) and w.kind = 'coach' and coalesce(fixed, or_private.move_refusal(w)) is null then
    for minute in select generate_series(0, 1425, 15) loop
      local_at := p_day + make_interval(mins => minute);
      at := timezone('Asia/Jerusalem', local_at);
      continue when timezone('Asia/Jerusalem', at) <> local_at;
      reason := or_private.slot_refusal(w, at);
      if reason is null then times := times || to_char(local_at, 'HH24:MI'); else reasons := reasons || reason; end if;
    end loop;
  end if;
  return jsonb_build_object(
    'kind', w.kind, 'has_time', w.has_time, 'minutes', w.duration_minutes, 'revision', w.revision,
    'move', coalesce(fixed, or_private.move_refusal(w)), 'cancel', coalesce(fixed, or_private.cancel_refusal(w)),
    'signed', held is not null and w.kind = 'coach', 'late', late,
    'balance', not late or exists (select 1 from public.memberships m where m.id = held and m.status = 'active' and m.remaining_sessions > 0),
    'rules', case when w.kind = 'coach' then coalesce(policy #> '{modes,personal}', '{}'::jsonb) - 'capacity' else '{}'::jsonb end,
    'times', to_jsonb(times),
    -- One reason for a day without a free hour: the one that says most about it.
    'day', case when cardinality(times) = 0 then (select r from unnest(array['booking_date_unavailable','booking_horizon','coach_time_taken',
      'booking_interval','booking_lead_time','outside_availability','invalid_workout_schedule']) with ordinality x(r, n) where r = any(reasons) order by n limit 1) end);
end;
$$;

revoke all on function or_private.default_workout_kind(uuid,timestamptz), or_private.fill_workout_kind(), or_private.closed_days(date,date),
  or_private.move_refusal(public.calendar_workouts), or_private.cancel_refusal(public.calendar_workouts),
  or_private.slot_refusal(public.calendar_workouts,timestamptz), or_private.refuse_booking(text), or_private.in_working_hours(jsonb,timestamptz,integer), or_private.lock_coach_time(uuid),
  or_private.trainee_booking_options(uuid,date) from public, anon, authenticated, service_role;
grant execute on function or_private.trainee_booking_options(uuid,date) to authenticated;
