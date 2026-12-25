-- What the coach does in her calendar: book, change, cancel, restore, and undo any of these in one step.

-- ---------------------------------------------------------------- overlap and the next free time
create function or_private.calendar_item_name(p_assignment_id uuid, p_workout_key text) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select w ->> 'name' from public.program_assignments a
    join public.program_versions v on v.program_id = a.program_id and v.version = a.program_version
    cross join lateral jsonb_array_elements(v.workouts) w
    where a.id = p_assignment_id and w ->> 'key' = p_workout_key limit 1), 'אימון')
$$;

-- What already stands at this time: something else that needs the coach, or another workout of the same trainee.
create function or_private.time_conflict(p_coach uuid, p_relationship_id uuid, p_kind text, p_at timestamptz, p_minutes integer, p_except uuid[])
returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(x) - 'rank' from (
    select c.relationship_id is not distinct from p_relationship_id as own, c.scheduled_at as at, c.duration_minutes as minutes,
      case when c.relationship_id = p_relationship_id then or_private.calendar_item_name(c.assignment_id, c.workout_key)
        else coalesce(nullif(btrim(f.display_name), ''), 'מתאמנת') end as name,
      case when c.relationship_id = p_relationship_id then 0 else 1 end as rank
    from public.calendar_workouts c join public.coach_trainees t on t.id = c.relationship_id
    join public.profiles f on f.id = t.trainee_id
    where t.coach_id = p_coach and c.state <> 'cancelled' and c.has_time and c.id <> all(p_except)
      and c.scheduled_at < p_at + make_interval(mins => p_minutes) and c.scheduled_at > p_at - interval '4 hours'
      and c.scheduled_at + make_interval(mins => c.duration_minutes) > p_at
      and (c.relationship_id = p_relationship_id or (p_kind = 'coach' and c.kind = 'coach'
        and not exists (select 1 from public.group_session_participants p where p.calendar_workout_id = c.id)))
    union all
    select false, g.scheduled_at, g.duration_minutes, g.label, 1
    from public.group_sessions g
    where p_kind = 'coach' and g.coach_id = p_coach and g.state = 'planned' and g.id <> all(p_except)
      and g.scheduled_at < p_at + make_interval(mins => p_minutes) and g.scheduled_at > p_at - interval '4 hours'
      and g.scheduled_at + make_interval(mins => g.duration_minutes) > p_at
  ) x order by x.rank, x.at limit 1
$$;

create function or_private.next_free_time(p_coach uuid, p_relationship_id uuid, p_kind text, p_at timestamptz, p_minutes integer, p_except uuid[])
returns timestamptz language plpgsql stable security definer set search_path = '' as $$
declare
  rules jsonb := (or_private.effective_setting('booking', now())).settings #> '{modes,personal}';
  day date := timezone('Asia/Jerusalem', p_at)::date;
  at timestamptz := date_trunc('hour', p_at) + ceil(extract(minute from p_at) / 15.0) * interval '15 minutes';
begin
  while timezone('Asia/Jerusalem', at + make_interval(mins => p_minutes))::date = day loop
    if at > now() and (p_kind <> 'coach' or or_private.in_working_hours(rules, at, p_minutes))
      and or_private.time_conflict(p_coach, p_relationship_id, p_kind, at, p_minutes, p_except) is null then
      return at;
    end if;
    at := at + interval '15 minutes';
  end loop;
  return null;
end;
$$;

-- The first of these times that is taken, with the next one that is free on the same day.
create function or_private.first_conflict(p_coach uuid, p_relationship_id uuid, p_kind text, p_at timestamptz[], p_minutes integer, p_except uuid[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  at timestamptz;
  taken jsonb;
begin
  foreach at in array p_at loop
    taken := or_private.time_conflict(p_coach, p_relationship_id, p_kind, at, p_minutes, p_except);
    if taken is not null then
      return jsonb_build_object('busy', taken || jsonb_build_object('wanted', at,
        'next', or_private.next_free_time(p_coach, p_relationship_id, p_kind, at, p_minutes, p_except)));
    end if;
  end loop;
  return null;
end;
$$;

-- ---------------------------------------------------------------- undo
-- How a row looked before a change. The revision is the one the row has after it, so an undo that comes after
-- another change is refused.
create function or_private.workout_before(w public.calendar_workouts) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('id', w.id, 'revision', w.revision + 1, 'state', w.state, 'at', w.scheduled_at,
    'kind', w.kind, 'minutes', w.duration_minutes, 'has_time', w.has_time)
$$;
create function or_private.group_before(g public.group_sessions) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('id', g.id, 'group', true, 'revision', g.revision + 1, 'state', g.state, 'at', g.scheduled_at,
    'minutes', g.duration_minutes)
$$;

create function or_private.check_workout_shape(p_kind text, p_minutes integer, p_has_time boolean) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_kind is null or p_kind not in ('coach','self') or p_minutes is null or p_minutes not between 15 and 240 or p_has_time is null then
    raise exception using errcode = 'PT422', message = 'invalid_workout_schedule';
  end if;
  if p_kind = 'coach' and not p_has_time then
    raise exception using errcode = 'PT422', message = 'workout_time_required';
  end if;
end;
$$;

create function or_private.calendar_book(p_ids uuid[], p_assignment_id uuid, p_workout_key text, p_at timestamptz[],
  p_kind text, p_minutes integer, p_has_time boolean, p_force boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  relationship uuid;
  taken jsonb;
begin
  perform or_private.check_workout_shape(p_kind, p_minutes, p_has_time);
  if coalesce(cardinality(p_ids), 0) not between 1 and 12 or cardinality(p_ids) is distinct from cardinality(p_at) then
    raise exception using errcode = 'PT422', message = 'invalid_workout_schedule';
  end if;
  select a.relationship_id into relationship from public.program_assignments a
  where a.id = p_assignment_id and or_private.is_relationship_coach(a.relationship_id);
  if not found then raise exception using errcode = 'PT404', message = 'assignment_not_found'; end if;
  -- The same request again: what it booked stands, whatever happened to it since.
  if not exists (select 1 from public.calendar_workouts c where c.id = p_ids[1] and c.assignment_id = p_assignment_id) then
    perform or_private.consume_rate('calendar_book', 60);
    perform or_private.lock_coach_time(auth.uid());
    if p_has_time and p_force is not true then
      taken := or_private.first_conflict(auth.uid(), relationship, p_kind, p_at, p_minutes, p_ids);
      if taken is not null then return taken; end if;
    end if;
    for i in 1 .. cardinality(p_ids) loop
      perform or_private.schedule_workout_v1(p_ids[i], p_assignment_id, p_workout_key, p_at[i], 'Asia/Jerusalem');
    end loop;
    -- One write for all of it, still at revision 0: nobody has seen the rows yet.
    update public.calendar_workouts set kind = p_kind, duration_minutes = p_minutes, has_time = p_has_time,
      series_id = case when cardinality(p_ids) > 1 then p_ids[1] end
    where id = any(p_ids);
  end if;
  return jsonb_build_object('undo', (select jsonb_agg(jsonb_build_object('id', c.id, 'revision', c.revision, 'state', 'cancelled') order by c.scheduled_at)
    from public.calendar_workouts c where c.id = any(p_ids) and c.state = 'planned' and c.revision = 0));
end;
$$;

-- One workout, this and the following ones, or all that are still ahead.
create function or_private.lock_calendar_scope(p_id uuid, p_revision bigint, p_scope text) returns setof public.calendar_workouts
language plpgsql set search_path = '' as $$
begin
  if p_scope is distinct from 'one' then
    return query select * from or_private.lock_workout_series(p_id, p_revision, p_scope);
    return;
  end if;
  perform or_private.reject_individual_group_calendar_command(p_id, true);
  return query select * from public.calendar_workouts c
    where c.id = p_id and or_private.is_relationship_coach(c.relationship_id) and c.revision = p_revision and c.state = 'planned' for update;
  if not found then
    if not exists (select 1 from public.calendar_workouts c where c.id = p_id and or_private.is_relationship_coach(c.relationship_id)) then
      raise exception using errcode = 'PT404', message = 'calendar_workout_not_found';
    end if;
    raise exception using errcode = 'PT409', message = 'calendar_revision_or_state_conflict';
  end if;
end;
$$;

-- The chosen workout gets this date; the others move by the same number of days. Hour, length and kind are the same for all.
create function or_private.calendar_change(p_id uuid, p_revision bigint, p_scope text, p_date date, p_time time,
  p_kind text, p_minutes integer, p_force boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  w public.calendar_workouts;
  days integer;
  local_at timestamp;
  ids uuid[] := '{}';
  times timestamptz[] := '{}';
  before jsonb := '[]';
  taken jsonb;
  relationship uuid;
  timed boolean := p_time is not null;
begin
  perform or_private.check_workout_shape(p_kind, p_minutes, timed);
  if p_date is null or not isfinite(p_date) then
    raise exception using errcode = 'PT422', message = 'invalid_workout_schedule';
  end if;
  for w in select * from or_private.lock_calendar_scope(p_id, p_revision, p_scope) loop
    if days is null then
      select p_date - timezone('Asia/Jerusalem', c.scheduled_at)::date into days from public.calendar_workouts c where c.id = p_id;
    end if;
    relationship := w.relationship_id;
    local_at := timezone('Asia/Jerusalem', w.scheduled_at)::date + days + coalesce(p_time, time '23:59');
    -- An hour that the change to summer time skips must not silently become another one.
    if timezone('Asia/Jerusalem', timezone('Asia/Jerusalem', local_at)) <> local_at then
      raise exception using errcode = 'PT422', message = 'nonexistent_local_time';
    end if;
    -- Changing only the length or the kind leaves a workout of earlier today where it is.
    if timezone('Asia/Jerusalem', local_at) < now() and timezone('Asia/Jerusalem', local_at) <> w.scheduled_at then
      raise exception using errcode = 'PT422', message = 'invalid_workout_schedule';
    end if;
    ids := ids || w.id;
    times := times || timezone('Asia/Jerusalem', local_at);
    before := before || or_private.workout_before(w);
  end loop;
  perform or_private.consume_rate('calendar_change', 60);
  perform or_private.lock_coach_time(auth.uid());
  if timed and p_force is not true then
    taken := or_private.first_conflict(auth.uid(), relationship, p_kind, times, p_minutes, ids);
    if taken is not null then return taken; end if;
  end if;
  update public.calendar_workouts c set scheduled_at = x.at, has_time = timed, kind = p_kind,
    duration_minutes = p_minutes, revision = c.revision + 1
  from unnest(ids, times) x(id, at) where c.id = x.id;
  perform or_private.audit('workout_rescheduled', relationship, p_id);
  return jsonb_build_object('undo', before);
end;
$$;

create function or_private.calendar_cancel(p_id uuid, p_revision bigint, p_scope text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  w public.calendar_workouts;
  before jsonb := '[]';
begin
  for w in select * from or_private.lock_calendar_scope(p_id, p_revision, p_scope) loop
    before := before || or_private.workout_before(w);
    perform or_private.cancel_workout_v1(w.id, w.revision);
  end loop;
  return jsonb_build_object('undo', before);
end;
$$;

-- A workout comes back only while its program goes on, and not after a late cancellation used up a session for it.
create function or_private.restore_refusal(w public.calendar_workouts) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from or_private.late_changes l where l.workout = w.id and l.moved_to is null) then 'late_cancel_recorded'
    when exists (select 1 from public.program_assignments a where a.id = w.assignment_id and a.ended_at is not null) then 'assignment_ended' end
$$;

create function or_private.calendar_restore(p_id uuid, p_revision bigint, p_force boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  w public.calendar_workouts;
  g public.group_sessions;
  taken jsonb;
begin
  select * into w from public.calendar_workouts c where c.id = p_id and or_private.is_relationship_coach(c.relationship_id) for update;
  if not found then raise exception using errcode = 'PT404', message = 'calendar_workout_not_found'; end if;
  if w.state <> 'cancelled' or w.revision is distinct from p_revision then
    raise exception using errcode = 'PT409', message = 'calendar_revision_or_state_conflict';
  end if;
  if w.scheduled_at < now() then raise exception using errcode = 'PT409', message = 'cancelled_date_passed'; end if;
  perform or_private.refuse_booking(or_private.restore_refusal(w));
  -- Someone taken out of a group goes back through the group itself.
  if exists (select 1 from public.group_session_participants p where p.calendar_workout_id = w.id) then
    raise exception using errcode = 'PT409', message = 'group_calendar_requires_group_command';
  end if;
  perform or_private.lock_coach_time(auth.uid());
  if w.has_time and p_force is not true then
    taken := or_private.first_conflict(auth.uid(), w.relationship_id, w.kind, array[w.scheduled_at], w.duration_minutes, array[w.id]);
    if taken is not null then return taken; end if;
  end if;
  update public.calendar_workouts set state = 'planned', revision = revision + 1 where id = w.id;
  perform or_private.audit('workout_restored', w.relationship_id, w.id);
  return jsonb_build_object('undo', jsonb_build_array(or_private.workout_before(w)));
end;
$$;

-- ---------------------------------------------------------------- groups
create function or_private.calendar_book_group(p_id uuid, p_label text, p_at timestamptz, p_minutes integer, p_force boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  taken jsonb;
begin
  perform or_private.check_workout_shape('coach', p_minutes, true);
  if not or_private.is_coach() then raise exception using errcode = 'PT403', message = 'coach_required'; end if;
  if not exists (select 1 from public.group_sessions g where g.id = p_id and g.coach_id = auth.uid()) then
    perform or_private.lock_coach_time(auth.uid());
    if p_force is not true and p_at is not null and isfinite(p_at) then
      taken := or_private.first_conflict(auth.uid(), null, 'coach', array[p_at], p_minutes, array[p_id]);
      if taken is not null then return taken; end if;
    end if;
    perform or_private.create_group_session_v1(p_id, p_label, p_at, 'Asia/Jerusalem');
    update public.group_sessions set duration_minutes = p_minutes where id = p_id;
  end if;
  return jsonb_build_object('undo', (select jsonb_agg(jsonb_build_object('id', g.id, 'group', true, 'revision', g.revision, 'state', 'cancelled'))
    from public.group_sessions g where g.id = p_id and g.state = 'planned' and g.revision = 0));
end;
$$;

create function or_private.group_members_before(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(or_private.workout_before(c) order by c.id), '[]'::jsonb)
  from public.group_session_participants p join public.calendar_workouts c on c.id = p.calendar_workout_id
  where p.group_session_id = p_id and p.removed_at is null and c.state = 'planned'
$$;

create function or_private.calendar_change_group(p_id uuid, p_revision bigint, p_at timestamptz, p_minutes integer, p_force boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  g public.group_sessions;
  before jsonb;
  taken jsonb;
begin
  perform or_private.check_workout_shape('coach', p_minutes, true);
  g := or_private.lock_coach_group_session(p_id);
  if g.state <> 'planned' then raise exception using errcode = 'PT409', message = 'group_session_not_planned'; end if;
  if g.revision is distinct from p_revision then raise exception using errcode = 'PT409', message = 'group_revision_conflict'; end if;
  if p_at is null or not isfinite(p_at) or (p_at < now() and p_at <> g.scheduled_at) then
    raise exception using errcode = 'PT422', message = 'invalid_workout_schedule';
  end if;
  perform or_private.lock_group_calendar_before_start(g.id);
  before := jsonb_build_array(or_private.group_before(g)) || or_private.group_members_before(g.id);
  if p_at <> g.scheduled_at and exists (
    select 1 from public.group_session_participants p join public.calendar_workouts c on c.id = p.calendar_workout_id
    where p.group_session_id = g.id and p.removed_at is null and c.state = 'planned'
      and not or_private.group_membership_covers(p.relationship_id, p_at)) then
    raise exception using errcode = 'PT409', message = 'group_membership_required';
  end if;
  perform or_private.consume_rate('calendar_change', 60);
  perform or_private.lock_coach_time(auth.uid());
  if p_force is not true then
    taken := or_private.first_conflict(auth.uid(), null, 'coach', array[p_at], p_minutes, array[g.id]);
    if taken is not null then return taken; end if;
  end if;
  update public.calendar_workouts c set scheduled_at = p_at, duration_minutes = p_minutes, revision = c.revision + 1
  from public.group_session_participants p
  where p.group_session_id = g.id and p.removed_at is null and c.id = p.calendar_workout_id and c.state = 'planned';
  update public.group_sessions set scheduled_at = p_at, duration_minutes = p_minutes, revision = revision + 1 where id = g.id;
  perform or_private.audit('group_session_rescheduled', null, g.id);
  return jsonb_build_object('undo', before);
end;
$$;

create function or_private.calendar_cancel_group(p_id uuid, p_revision bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  g public.group_sessions;
  before jsonb;
begin
  g := or_private.lock_coach_group_session(p_id);
  if g.state <> 'planned' then raise exception using errcode = 'PT409', message = 'group_session_not_planned'; end if;
  perform or_private.lock_group_calendar_before_start(g.id);
  before := jsonb_build_array(or_private.group_before(g)) || or_private.group_members_before(g.id);
  perform or_private.cancel_group_session_v1(p_id, p_revision);
  return jsonb_build_object('undo', before);
end;
$$;

create function or_private.calendar_leave_group(p_id uuid, p_workout_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  before jsonb;
begin
  perform or_private.lock_coach_group_session(p_id);
  select or_private.workout_before(c) || jsonb_build_object('rejoin', p_id) into before
  from public.group_session_participants p join public.calendar_workouts c on c.id = p.calendar_workout_id
  where p.group_session_id = p_id and p.calendar_workout_id = p_workout_id and p.removed_at is null and c.state = 'planned';
  perform or_private.remove_group_session_participant_v1(p_id, p_workout_id);
  return jsonb_build_object('undo', case when before is null then '[]'::jsonb else jsonb_build_array(before) end);
end;
$$;

-- A participant's own row always has the length of the group and is with the coach.
create function or_private.follow_group_shape() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.calendar_workouts c set kind = 'coach', has_time = true, duration_minutes = g.duration_minutes
  from public.group_sessions g where g.id = new.group_session_id and c.id = new.calendar_workout_id
    and (c.kind, c.has_time, c.duration_minutes) is distinct from ('coach', true, g.duration_minutes);
  return new;
end;
$$;
create trigger group_participant_shape after insert on public.group_session_participants
for each row execute function or_private.follow_group_shape();

-- Puts back what one step changed, all of it or nothing. It only accepts rows that nobody touched since.
create function or_private.calendar_undo(p_rows jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  x jsonb;
  w public.calendar_workouts;
  g public.group_sessions;
  n integer := 0;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 60 then
    raise exception using errcode = 'PT422', message = 'invalid_undo';
  end if;
  perform or_private.consume_rate('calendar_undo', 60);
  -- Groups before people, and everything in one order, as in every other command here.
  for x in select v from jsonb_array_elements(p_rows) v order by (v ? 'group') desc, v ->> 'id' loop
    if coalesce(x ->> 'state', '') not in ('planned','cancelled') then
      raise exception using errcode = 'PT422', message = 'invalid_undo';
    end if;
    if x ? 'group' then
      g := or_private.lock_coach_group_session((x ->> 'id')::uuid);
      if g.revision is distinct from (x ->> 'revision')::bigint then
        raise exception using errcode = 'PT409', message = 'undo_changed_since';
      end if;
      -- A group booked by mistake may already have people in it; they leave with it.
      if x ->> 'state' = 'cancelled' then
        perform or_private.cancel_group_session_v1(g.id, g.revision);
      else
        update public.group_sessions set state = x ->> 'state', scheduled_at = coalesce((x ->> 'at')::timestamptz, scheduled_at),
          duration_minutes = coalesce((x ->> 'minutes')::integer, duration_minutes), revision = revision + 1 where id = g.id;
      end if;
    else
      select * into w from public.calendar_workouts c
      where c.id = (x ->> 'id')::uuid and or_private.is_relationship_coach(c.relationship_id) for update;
      if not found then raise exception using errcode = 'PT404', message = 'calendar_workout_not_found'; end if;
      if w.revision is distinct from (x ->> 'revision')::bigint or w.state not in ('planned','cancelled') then
        raise exception using errcode = 'PT409', message = 'undo_changed_since';
      end if;
      if w.state = 'cancelled' and x ->> 'state' = 'planned' then
        perform or_private.refuse_booking(or_private.restore_refusal(w));
      end if;
      if x ? 'rejoin' then
        g := or_private.lock_coach_group_session((x ->> 'rejoin')::uuid);
        if g.state <> 'planned' then raise exception using errcode = 'PT409', message = 'group_session_not_planned'; end if;
        update public.group_session_participants set removed_at = null
        where calendar_workout_id = w.id and group_session_id = g.id;
        if not found then raise exception using errcode = 'PT422', message = 'invalid_undo'; end if;
      end if;
      update public.calendar_workouts set state = x ->> 'state', scheduled_at = coalesce((x ->> 'at')::timestamptz, scheduled_at),
        kind = coalesce(x ->> 'kind', kind), duration_minutes = coalesce((x ->> 'minutes')::integer, duration_minutes),
        has_time = coalesce((x ->> 'has_time')::boolean, has_time), revision = revision + 1 where id = w.id;
    end if;
    n := n + 1;
  end loop;
  -- A participant stands where the group stands.
  if exists (select 1 from public.group_session_participants p join public.group_sessions s on s.id = p.group_session_id
      join public.calendar_workouts c on c.id = p.calendar_workout_id
      where p.removed_at is null and c.state <> 'cancelled'
        and (s.scheduled_at, s.state) is distinct from (c.scheduled_at, 'planned')
        and (c.id::text in (select v ->> 'id' from jsonb_array_elements(p_rows) v) or s.id::text in (select v ->> 'id' from jsonb_array_elements(p_rows) v))) then
    raise exception using errcode = 'PT409', message = 'undo_changed_since';
  end if;
  return n;
exception
  when invalid_text_representation or datetime_field_overflow or invalid_datetime_format or check_violation or not_null_violation then
    raise exception using errcode = 'PT422', message = 'invalid_undo';
  when unique_violation then
    raise exception using errcode = 'PT409', message = 'undo_changed_since';
end;
$$;

-- What the panel of one workout may offer, with the reason when it may not.
create function or_private.calendar_restorable(p_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(or_private.restore_refusal(c), case when c.scheduled_at < now() then 'cancelled_date_passed'
    when exists (select 1 from public.group_session_participants p where p.calendar_workout_id = c.id) then 'group_calendar_requires_group_command' end)
  from public.calendar_workouts c where c.id = p_id and or_private.is_relationship_coach(c.relationship_id)
$$;

revoke all on function or_private.calendar_item_name(uuid,text), or_private.time_conflict(uuid,uuid,text,timestamptz,integer,uuid[]),
  or_private.next_free_time(uuid,uuid,text,timestamptz,integer,uuid[]),
  or_private.first_conflict(uuid,uuid,text,timestamptz[],integer,uuid[]), or_private.workout_before(public.calendar_workouts),
  or_private.group_before(public.group_sessions), or_private.check_workout_shape(text,integer,boolean),
  or_private.lock_calendar_scope(uuid,bigint,text), or_private.restore_refusal(public.calendar_workouts),
  or_private.group_members_before(uuid), or_private.follow_group_shape(),
  or_private.calendar_book(uuid[],uuid,text,timestamptz[],text,integer,boolean,boolean),
  or_private.calendar_change(uuid,bigint,text,date,time,text,integer,boolean), or_private.calendar_cancel(uuid,bigint,text),
  or_private.calendar_restore(uuid,bigint,boolean), or_private.calendar_book_group(uuid,text,timestamptz,integer,boolean),
  or_private.calendar_change_group(uuid,bigint,timestamptz,integer,boolean), or_private.calendar_cancel_group(uuid,bigint),
  or_private.calendar_leave_group(uuid,uuid), or_private.calendar_undo(jsonb), or_private.calendar_restorable(uuid)
  from public, anon, authenticated, service_role;
grant execute on function
  or_private.calendar_book(uuid[],uuid,text,timestamptz[],text,integer,boolean,boolean),
  or_private.calendar_change(uuid,bigint,text,date,time,text,integer,boolean), or_private.calendar_cancel(uuid,bigint,text),
  or_private.calendar_restore(uuid,bigint,boolean), or_private.calendar_book_group(uuid,text,timestamptz,integer,boolean),
  or_private.calendar_change_group(uuid,bigint,timestamptz,integer,boolean), or_private.calendar_cancel_group(uuid,bigint),
  or_private.calendar_leave_group(uuid,uuid), or_private.calendar_undo(jsonb), or_private.calendar_restorable(uuid) to authenticated;

-- ---------------------------------------------------------------- the usual length of a workout, in the booking settings
CREATE OR REPLACE FUNCTION or_private.validate_settings(p_category text, p_settings jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare
  mode text;
  m jsonb;
  k text;
  d text;
  lo numeric;
  hi numeric;
  day text;
  ranges jsonb;
  r jsonb;
begin
  if p_settings is null or jsonb_typeof(p_settings) <> 'object' then
    raise exception using errcode = '22023', message = 'invalid_settings';
  end if;
  if p_category = 'profile' then
    if exists (select 1 from jsonb_object_keys(p_settings) x where x <> all(array['business_name','contact_email','contact_phone','locale','time_zone']))
      or coalesce(char_length(btrim(p_settings->>'business_name')),0) not between 1 and 120
      or (p_settings ? 'contact_email' and (p_settings->>'contact_email') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')
      or (p_settings ? 'contact_phone' and (p_settings->>'contact_phone') !~ '^[+0-9() .-]{5,35}$')
      or coalesce(p_settings->>'locale','he-IL') <> 'he-IL'
      or coalesce(p_settings->>'time_zone','Asia/Jerusalem') <> 'Asia/Jerusalem' then
      raise exception using errcode = '22023', message = 'invalid_settings';
    end if;
    return p_settings || '{"locale":"he-IL","time_zone":"Asia/Jerusalem"}'::jsonb;
  elsif p_category = 'notifications' then
    if exists (select 1 from jsonb_object_keys(p_settings) x where x <> all(array['quiet_hours','reminder_lead_minutes']))
      or (p_settings ? 'quiet_hours' and (
        jsonb_typeof(p_settings->'quiet_hours') <> 'object'
        or exists (select 1 from jsonb_object_keys(p_settings->'quiet_hours') x where x <> all(array['start','end']))
        or coalesce(p_settings->'quiet_hours'->>'start','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or coalesce(p_settings->'quiet_hours'->>'end','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'))
      or (p_settings ? 'reminder_lead_minutes' and (jsonb_typeof(p_settings->'reminder_lead_minutes') <> 'number'
        or (p_settings->>'reminder_lead_minutes')::numeric not between 0 and 10080
        or (p_settings->>'reminder_lead_minutes')::numeric % 1 <> 0)) then
      raise exception using errcode = '22023', message = 'invalid_settings';
    end if;
    return p_settings;
  elsif p_category = 'booking' then
    if exists (select 1 from jsonb_object_keys(p_settings) x where x <> all(array['modes','exception_dates','approval_required','no_show','session_minutes']))
      or jsonb_typeof(coalesce(p_settings->'modes','{}'::jsonb)) <> 'object'
      or (p_settings ? 'approval_required' and jsonb_typeof(p_settings->'approval_required') <> 'boolean')
      or (p_settings ? 'session_minutes' and (jsonb_typeof(p_settings->'session_minutes') <> 'number'
        or (p_settings->>'session_minutes')::numeric not between 15 and 240 or (p_settings->>'session_minutes')::numeric % 1 <> 0))
      or (p_settings ? 'no_show' and (jsonb_typeof(p_settings->'no_show') <> 'object'
        or exists (select 1 from jsonb_object_keys(p_settings->'no_show') x where x <> 'auto_restrict_after')
        or jsonb_typeof(p_settings->'no_show'->'auto_restrict_after') <> 'number'
        or (p_settings->'no_show'->>'auto_restrict_after')::numeric not between 1 and 20)) then
      raise exception using errcode = '22023', message = 'invalid_settings';
    end if;
    for mode, m in select * from jsonb_each(coalesce(p_settings->'modes','{}'::jsonb)) loop
      if mode not in ('personal','group','online') or jsonb_typeof(m) <> 'object' then
        raise exception using errcode = '22023', message = 'invalid_settings';
      end if;
      for k in select jsonb_object_keys(m) loop
        if k = 'availability' then
          if jsonb_typeof(m->k) <> 'object' then raise exception using errcode = '22023', message = 'invalid_settings'; end if;
          for day, ranges in select * from jsonb_each(m->k) loop
            if day !~ '^[0-6]$' or jsonb_typeof(ranges) <> 'array' or jsonb_array_length(ranges) > 6 then
              raise exception using errcode = '22023', message = 'invalid_settings';
            end if;
            for r in select * from jsonb_array_elements(ranges) loop
              if jsonb_typeof(r) <> 'array' or jsonb_array_length(r) <> 2
                or coalesce(r->>0,'') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(r->>1,'') !~ '^([01][0-9]|2[0-4]):[0-5][0-9]$'
                or (r->>0) >= (r->>1) then
                raise exception using errcode = '22023', message = 'invalid_settings';
              end if;
            end loop;
          end loop;
          continue;
        end if;
        lo := 0;
        hi := 43200;
        if k in ('horizon_days','capacity') then lo := 1; end if;
        if k = 'horizon_days' then hi := 730; end if;
        if k = 'capacity' then hi := 40; end if;
        if k = 'min_interval_minutes' then hi := 10080; end if;
        if k not in ('min_lead_minutes','reschedule_notice_minutes','cancel_notice_minutes','horizon_days','capacity','min_interval_minutes')
          or jsonb_typeof(m->k) <> 'number' or (m->>k)::numeric % 1 <> 0
          or (m->>k)::numeric < lo or (m->>k)::numeric > hi
          or (k = 'capacity' and mode <> 'group') then
          raise exception using errcode = '22023', message = 'invalid_settings';
        end if;
      end loop;
    end loop;
    if p_settings ? 'exception_dates' then
      if jsonb_typeof(p_settings->'exception_dates') <> 'array' or jsonb_array_length(p_settings->'exception_dates') > 366 then
        raise exception using errcode = '22023', message = 'invalid_settings';
      end if;
      for d in select jsonb_array_elements_text(p_settings->'exception_dates') loop
        if d !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception using errcode = '22023', message = 'invalid_settings'; end if;
        perform d::date;
      end loop;
    end if;
    return p_settings;
  end if;
  raise exception using errcode = '22023', message = 'invalid_settings';
exception
  when invalid_datetime_format or datetime_field_overflow or invalid_text_representation then
    raise exception using errcode = '22023', message = 'invalid_settings';
end;
$function$;
