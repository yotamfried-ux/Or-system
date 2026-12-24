-- R13: workouts booked together, once a week, can be moved or cancelled together.
alter table public.calendar_workouts add column series_id uuid;
create index calendar_workouts_series_idx on public.calendar_workouts(series_id, scheduled_at) where series_id is not null;

-- Weekly bookings made before this column derive each later id from the first one (scheduleWorkout), so they are recognised.
with derived as (
  select b.id as first, (substr(h,1,8)||'-'||substr(h,9,4)||'-4'||substr(h,14,3)||'-8'||substr(h,18,3)||'-'||substr(h,21,12))::uuid as id
  from public.calendar_workouts b cross join generate_series(1,11) n
  cross join lateral (select encode(sha256(convert_to(b.id::text||':'||n,'UTF8')),'hex') as h) d
)
update public.calendar_workouts c set series_id = d.first from derived d where d.id = c.id;
update public.calendar_workouts c set series_id = c.id
where exists (select 1 from public.calendar_workouts n where n.series_id = c.id);

create function or_private.schedule_series_v1(p_ids uuid[], p_assignment_id uuid, p_workout_key text,
  p_scheduled_at timestamptz[], p_time_zone text)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_count integer := coalesce(cardinality(p_ids), 0);
begin
  if v_count not between 1 and 12 or v_count is distinct from cardinality(p_scheduled_at) then
    raise exception using errcode = 'PT422', message = 'invalid_workout_schedule';
  end if;
  for i in 1 .. v_count loop
    perform or_private.schedule_workout_v1(p_ids[i], p_assignment_id, p_workout_key, p_scheduled_at[i], p_time_zone);
  end loop;
  if v_count > 1 then
    update public.calendar_workouts set series_id = p_ids[1]
    where id = any(p_ids) and assignment_id = p_assignment_id and series_id is null;
  end if;
  return v_count;
end;
$$;

-- The planned workouts a decision covers: this one and the later ones, or everything still ahead.
create function or_private.lock_workout_series(p_id uuid, p_expected_revision bigint, p_scope text)
returns setof public.calendar_workouts language plpgsql set search_path = '' as $$
declare
  v_workout public.calendar_workouts;
begin
  if p_scope is null or p_scope not in ('following','all') then
    raise exception using errcode = 'PT422', message = 'invalid_scope';
  end if;
  perform or_private.reject_individual_group_calendar_command(p_id, true);
  select * into v_workout from public.calendar_workouts
  where id = p_id and or_private.is_relationship_coach(relationship_id);
  if not found then
    raise exception using errcode = 'PT404', message = 'calendar_workout_not_found';
  end if;
  perform 1 from public.calendar_workouts where id = p_id or series_id = v_workout.series_id order by id for update;
  select * into strict v_workout from public.calendar_workouts where id = p_id;
  if v_workout.revision is distinct from p_expected_revision or v_workout.state <> 'planned' then
    raise exception using errcode = 'PT409', message = 'calendar_revision_or_state_conflict';
  end if;
  return query select c.* from public.calendar_workouts c
    where c.id = p_id or (c.series_id = v_workout.series_id and c.relationship_id = v_workout.relationship_id
      and c.state = 'planned' and c.scheduled_at >= case when p_scope = 'all' then now() else v_workout.scheduled_at end)
    order by c.scheduled_at, c.id;
end;
$$;
revoke all on function or_private.lock_workout_series(uuid,bigint,text) from public, anon, authenticated, service_role;

-- The chosen workout moves to the date and hour given. The others move by the same number of days, to the same hour.
create function or_private.move_series_v1(p_id uuid, p_expected_revision bigint, p_date date, p_time time, p_scope text)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_workout public.calendar_workouts;
  v_days integer;
  v_local timestamp;
  v_count integer := 0;
begin
  if p_date is null or p_time is null or not isfinite(p_date) then
    raise exception using errcode = 'PT422', message = 'invalid_workout_schedule';
  end if;
  select p_date - timezone(time_zone, scheduled_at)::date into v_days from public.calendar_workouts
  where id = p_id and or_private.is_relationship_coach(relationship_id);
  for v_workout in select * from or_private.lock_workout_series(p_id, p_expected_revision, p_scope) loop
    v_local := timezone(v_workout.time_zone, v_workout.scheduled_at)::date + v_days + p_time;
    -- An hour that the change to summer time skips must not silently become another one.
    if timezone(v_workout.time_zone, timezone(v_workout.time_zone, v_local)) <> v_local then
      raise exception using errcode = 'PT422', message = 'nonexistent_local_time';
    end if;
    perform or_private.move_workout_v1(v_workout.id, v_workout.revision, timezone(v_workout.time_zone, v_local));
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

create function or_private.cancel_series_v1(p_id uuid, p_expected_revision bigint, p_scope text)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_workout public.calendar_workouts;
  v_count integer := 0;
begin
  for v_workout in select * from or_private.lock_workout_series(p_id, p_expected_revision, p_scope) loop
    perform or_private.cancel_workout_v1(v_workout.id, v_workout.revision);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

create function public.schedule_series_v1(p_ids uuid[], p_assignment_id uuid, p_workout_key text,
  p_scheduled_at timestamptz[], p_time_zone text)
returns integer language sql set search_path = '' as $$
  select or_private.schedule_series_v1(p_ids, p_assignment_id, p_workout_key, p_scheduled_at, p_time_zone)
$$;
create function public.move_series_v1(p_id uuid, p_expected_revision bigint, p_date date, p_time time, p_scope text)
returns integer language sql set search_path = '' as $$
  select or_private.move_series_v1(p_id, p_expected_revision, p_date, p_time, p_scope)
$$;
create function public.cancel_series_v1(p_id uuid, p_expected_revision bigint, p_scope text)
returns integer language sql set search_path = '' as $$
  select or_private.cancel_series_v1(p_id, p_expected_revision, p_scope)
$$;
revoke all on function public.schedule_series_v1(uuid[],uuid,text,timestamptz[],text), or_private.schedule_series_v1(uuid[],uuid,text,timestamptz[],text),
  public.move_series_v1(uuid,bigint,date,time,text), or_private.move_series_v1(uuid,bigint,date,time,text),
  public.cancel_series_v1(uuid,bigint,text), or_private.cancel_series_v1(uuid,bigint,text) from public, anon, authenticated, service_role;
grant execute on function public.schedule_series_v1(uuid[],uuid,text,timestamptz[],text), or_private.schedule_series_v1(uuid[],uuid,text,timestamptz[],text),
  public.move_series_v1(uuid,bigint,date,time,text), or_private.move_series_v1(uuid,bigint,date,time,text),
  public.cancel_series_v1(uuid,bigint,text), or_private.cancel_series_v1(uuid,bigint,text) to authenticated;
