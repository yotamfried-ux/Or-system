-- Fixed weekdays. A workout of a program may say on which days of the week the trainee does it alone ("days", 0 for Sunday).
-- Every such day stands in the calendar as a workout without an hour, twelve weeks ahead, so the trainee's home page, the
-- attendance and the coach's online calendar need nothing of their own. A daily job keeps the twelve weeks full.

-- The day of the program that this workout stands for. It stays when the workout is moved or cancelled, so that the day is not filled again.
alter table public.calendar_workouts add column fixed_day date check (isfinite(fixed_day));
create index calendar_workouts_fixed_idx on public.calendar_workouts(relationship_id, fixed_day) where fixed_day is not null;

create function or_private.valid_days(p_days jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_days) is distinct from 'array' then false when jsonb_array_length(p_days) > 7 then false else
    (select count(*) = count(distinct d) and coalesce(bool_and(jsonb_typeof(d) = 'number' and d #>> '{}' ~ '^[0-6]$'), true) from jsonb_array_elements(p_days) d) end
$$;

-- As before, and with the days.
CREATE OR REPLACE FUNCTION or_private.snapshot_program_recipe(p_workouts jsonb, p_coach_id uuid, p_archived uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_workout jsonb;
  v_group jsonb;
  v_item jsonb;
  v_exercise public.exercises;
  v_workouts jsonb := '[]';
  v_groups jsonb;
  v_items jsonb;
  v_keys text[] := '{}';
  v_ids uuid[] := '{}';
  v_key text;
  v_group_type text;
  v_count integer;
  v_total_sets integer;
begin
  if jsonb_typeof(p_workouts) is distinct from 'array' or pg_column_size(p_workouts) > 262144 then
    raise exception using errcode = 'PT422', message = 'invalid_program_workouts';
  end if;
  if jsonb_array_length(p_workouts) not between 1 and 30 then
    raise exception using errcode = 'PT422', message = 'invalid_program_workout_count';
  end if;
  for v_workout in select value from jsonb_array_elements(p_workouts) loop
    v_key := v_workout ->> 'key';
    if jsonb_typeof(v_workout) is distinct from 'object'
        or v_workout - array['id','key','name','classification','groups','days'] <> '{}'::jsonb
        or jsonb_typeof(v_workout -> 'key') is distinct from 'string'
        or (v_workout ? 'id' and coalesce(v_workout ->> 'id','') !~ '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$')
        or v_key !~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$' or v_key = any(v_keys)
        or jsonb_typeof(v_workout -> 'name') is distinct from 'string'
        or char_length(btrim(v_workout ->> 'name')) not between 1 and 160
        or coalesce(v_workout ->> 'classification','') not in (
          'full_body','push','pull','legs','upper_body','lower_body','cardio','mobility','other'
        )
        or jsonb_typeof(v_workout -> 'groups') is distinct from 'array' then
      raise exception using errcode = 'PT422', message = 'invalid_program_workout';
    end if;
    if v_workout ? 'days' and not or_private.valid_days(v_workout -> 'days') then
      raise exception using errcode = 'PT422', message = 'invalid_program_workout';
    end if;
    if jsonb_array_length(v_workout -> 'groups') not between 1 and 40 then
      raise exception using errcode = 'PT422', message = 'invalid_program_group_count';
    end if;
    if (v_workout ->> 'id')::uuid = any(v_ids) then
      raise exception using errcode = 'PT422', message = 'invalid_program_workout';
    end if;
    v_ids := v_ids || (v_workout ->> 'id')::uuid;
    v_keys := array_append(v_keys, v_key);
    v_groups := '[]';
    v_total_sets := 0;
    for v_group in select value from jsonb_array_elements(v_workout -> 'groups') loop
      v_group_type := v_group ->> 'type';
      if jsonb_typeof(v_group) is distinct from 'object'
          or v_group - array['type','exercises'] <> '{}'::jsonb
          or coalesce(v_group_type,'') not in ('regular','superset','triset','drop_set','giant_set')
          or jsonb_typeof(v_group -> 'exercises') is distinct from 'array' then
        raise exception using errcode = 'PT422', message = 'invalid_program_group';
      end if;
      v_count := jsonb_array_length(v_group -> 'exercises');
      if (v_group_type in ('regular','drop_set') and v_count <> 1)
        or (v_group_type = 'superset' and v_count <> 2)
        or (v_group_type = 'triset' and v_count <> 3)
        or (v_group_type = 'giant_set' and v_count not between 4 and 12) then
        raise exception using errcode = 'PT422', message = 'invalid_program_group_size';
      end if;
      v_items := '[]';
      for v_item in select value from jsonb_array_elements(v_group -> 'exercises') loop
        if jsonb_typeof(v_item) is distinct from 'object'
            or v_item - array['exercise_id','sets','display_name','instructions'] <> '{}'::jsonb
            or jsonb_typeof(v_item -> 'exercise_id') is distinct from 'string'
            or (v_item ->> 'exercise_id') !~ '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$' then
          raise exception using errcode = 'PT422', message = 'invalid_program_exercise';
        end if;
        select * into v_exercise from public.exercises
        where id = (v_item ->> 'exercise_id')::uuid and coach_id = p_coach_id
          and (archived_at is null or id = any(p_archived));
        if not found then
          raise exception using errcode = 'PT404', message = 'exercise_not_found';
        end if;
        perform or_private.validate_set_prescription(v_item -> 'sets');
        v_total_sets := v_total_sets + jsonb_array_length(v_item -> 'sets');
        if v_total_sets > 500 or (v_group_type = 'drop_set' and jsonb_array_length(v_item -> 'sets') < 2) then
          raise exception using errcode = 'PT422', message = 'invalid_program_set_count';
        end if;
        v_items := v_items || jsonb_build_array(jsonb_build_object(
          'exercise_id', v_exercise.id, 'display_name', v_exercise.name, 'instructions', v_exercise.instructions, 'sets', v_item -> 'sets'
        ));
      end loop;
      v_groups := v_groups || jsonb_build_array(jsonb_build_object('type', v_group_type, 'exercises', v_items));
    end loop;
    v_workouts := v_workouts || jsonb_build_array(
      case when v_workout ? 'id' then jsonb_build_object('id', (v_workout ->> 'id')::uuid) else '{}' end || jsonb_build_object(
      'key', v_key, 'name', btrim(v_workout ->> 'name'), 'classification', v_workout ->> 'classification', 'groups', v_groups
    ) || case when jsonb_array_length(coalesce(v_workout -> 'days', '[]')) > 0 then jsonb_build_object('days', v_workout -> 'days') else '{}' end);
  end loop;
  return v_workouts;
end;
$function$;

-- Puts the days of one program in the calendar. Repeating it adds only what is missing.
create function or_private.fill_fixed_days(p_assignment_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  a public.program_assignments;
  v_until date;
  v_count integer;
begin
  select * into a from public.program_assignments where id = p_assignment_id and ended_at is null;
  if not found or not exists (select 1 from public.coach_trainees r where r.id = a.relationship_id and r.active)
    or or_private.restriction_applies(a.relationship_id, 'schedule', now()) then return 0; end if;
  -- Until the coaching that was agreed on ends. A renewal goes on from there.
  select max(m.ends_on) into v_until from public.memberships m where m.relationship_id = a.relationship_id and m.status in ('active','expired');
  -- What stands for a day already, wherever it was moved to, or was booked on it by hand.
  with had as materialized (
    select or_private.workout_identity(o.program_id, ow.value) as workout,
      coalesce(c.fixed_day, timezone('Asia/Jerusalem', c.scheduled_at)::date) as day
    from public.calendar_workouts c join public.program_assignments o on o.id = c.assignment_id
      join public.program_versions ov on ov.program_id = o.program_id and ov.version = o.program_version
      cross join lateral jsonb_array_elements(ov.workouts) ow(value)
    where c.relationship_id = a.relationship_id and ow.value ->> 'key' = c.workout_key
      and (c.fixed_day >= or_private.today() or (c.fixed_day is null and c.kind = 'self' and c.state <> 'cancelled'
        and c.scheduled_at >= timezone('Asia/Jerusalem', or_private.today()::timestamp)))
  )
  insert into public.calendar_workouts(id, relationship_id, assignment_id, workout_key, scheduled_at, time_zone, kind, fixed_day)
  select gen_random_uuid(), a.relationship_id, a.id, w.value ->> 'key', timezone('Asia/Jerusalem', d.day + time '23:59'), 'Asia/Jerusalem', 'self', d.day
  from public.program_versions v cross join lateral jsonb_array_elements(v.workouts) w(value)
    cross join lateral (select or_private.today() + n as day from generate_series(0, 83) n) d
  where v.program_id = a.program_id and v.version = a.program_version and w.value ? 'days'
    and w.value -> 'days' @> to_jsonb(extract(dow from d.day)::integer) and d.day < coalesce(v_until, 'infinity'::date)
    and not exists (select 1 from had where had.day = d.day and had.workout = or_private.workout_identity(a.program_id, w.value))
  order by d.day;
  get diagnostics v_count = row_count;
  if v_count > 0 then perform or_private.announce_program(a.id); end if;
  return v_count;
end;
$$;

-- With the other daily jobs, for everyone who has fixed days.
create function or_private.extend_fixed_days() returns integer
language sql security definer set search_path = '' as $$
  select coalesce(sum(or_private.fill_fixed_days(a.id)), 0)::integer
  from public.program_assignments a join public.coach_trainees r on r.id = a.relationship_id and r.active
    join public.program_versions v on v.program_id = a.program_id and v.version = a.program_version
  where a.ended_at is null and jsonb_path_exists(v.workouts, '$[*].days[*]')
    -- Whoever has the next eleven weeks already can wait.
    and coalesce((select max(c.fixed_day) from public.calendar_workouts c where c.relationship_id = a.relationship_id and c.assignment_id = a.id), or_private.today()) < or_private.today() + 77
$$;

-- A program that begins puts its days in the calendar. One that ends takes back the days that nobody touched. What was moved,
-- cancelled, started, reported on or attached to a message stays.
create function or_private.follow_fixed_days() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform or_private.fill_fixed_days(new.id);
  else
    delete from public.calendar_workouts c where c.assignment_id = new.id and c.fixed_day >= or_private.today() and c.state = 'planned' and c.revision = 0
      and not exists (select 1 from public.workout_sessions s where s.calendar_workout_id = c.id)
      and not exists (select 1 from public.pain_reports p where p.calendar_workout_id = c.id)
      and not exists (select 1 from public.chat_mentions m where m.calendar_workout_id = c.id)
      and not exists (select 1 from public.group_session_participants g where g.calendar_workout_id = c.id)
      and not exists (select 1 from or_private.personal_reservations b where b.workout = c.id);
  end if;
  return null;
end;
$$;
create trigger fixed_days_begin after insert on public.program_assignments for each row when (new.ended_at is null) execute function or_private.follow_fixed_days();
create trigger fixed_days_end after update of ended_at on public.program_assignments for each row when (old.ended_at is null and new.ended_at is not null) execute function or_private.follow_fixed_days();

CREATE OR REPLACE FUNCTION or_private.take_over_workouts(p_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_count integer;
begin
  update public.calendar_workouts c set assignment_id = p_id, workout_key = m.key, revision = c.revision + 1
  from (
    select w.id, n.value ->> 'key' as key
    from public.calendar_workouts w
    join public.program_assignments o on o.id = w.assignment_id
    join public.program_versions ov on ov.program_id = o.program_id and ov.version = o.program_version
    cross join lateral jsonb_array_elements(ov.workouts) old(value)
    join public.program_assignments a on a.id = p_id and a.relationship_id = w.relationship_id
    join public.program_versions nv on nv.program_id = a.program_id and nv.version = a.program_version
    cross join lateral jsonb_array_elements(nv.workouts) n(value)
    where w.assignment_id in (select or_private.assignment_chain(p_id)) and w.assignment_id <> p_id
      and w.state = 'planned' and w.scheduled_at >= timezone('Asia/Jerusalem', or_private.today()::timestamp)
      and old.value ->> 'key' = w.workout_key
      and or_private.workout_identity(o.program_id, old.value) = or_private.workout_identity(a.program_id, n.value)
  ) m where m.id = c.id and c.state = 'planned';
  get diagnostics v_count = row_count;
  -- After what was moved or cancelled by hand found its place: the days of the new program.
  perform or_private.fill_fixed_days(p_id);
  return v_count;
end;
$function$;

-- The fixed days come many at once, and are told by what puts them in.
CREATE OR REPLACE FUNCTION or_private.announce_first_booking()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.fixed_day is null and new.state = 'planned' and not or_private.is_relationship_trainee(new.relationship_id) and not exists (
    select 1 from public.calendar_workouts c join public.program_assignments a on a.id = c.assignment_id join public.programs p on p.id = a.program_id
    where c.relationship_id = new.relationship_id and c.id <> new.id
      and coalesce(p.continues, p.id) = (select coalesce(q.continues, q.id) from public.program_assignments b join public.programs q on q.id = b.program_id where b.id = new.assignment_id)
  ) then
    perform or_private.announce_program(new.assignment_id);
  end if;
  return new;
end;
$function$;

-- Dates that were booked, without the fixed days: those follow the program by themselves.
CREATE OR REPLACE FUNCTION or_private.assignment_outcome(p_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'moved', (select count(*) from public.calendar_workouts c where c.assignment_id = a.id and c.state = 'planned' and c.fixed_day is null),
    'kept', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'key', c.workout_key, 'scheduled_at', c.scheduled_at,
        'name', (select w.value ->> 'name' from public.program_versions v cross join lateral jsonb_array_elements(v.workouts) w(value)
          where v.program_id = o.program_id and v.version = o.program_version and w.value ->> 'key' = c.workout_key)) order by c.scheduled_at, c.id)
      from public.program_assignments o join public.calendar_workouts c on c.assignment_id = o.id
      where o.id in (select or_private.assignment_chain(a.id)) and o.id <> a.id
        and c.state = 'planned' and c.scheduled_at >= timezone('Asia/Jerusalem', or_private.today()::timestamp)
    ), '[]'::jsonb))
  from public.program_assignments a where a.id = p_id
$function$;

CREATE OR REPLACE FUNCTION or_private.remember_workout_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_person public.coach_trainees;
  v_timed boolean;
begin
  if auth.uid() is null then return null; end if;
  -- The fixed days of a program are told once, with the program.
  if tg_op = 'INSERT' and new.fixed_day is not null then return null; end if;
  if tg_op = 'UPDATE' and (new.scheduled_at, new.state, to_jsonb(new)->>'has_time')
      is not distinct from (old.scheduled_at, old.state, to_jsonb(old)->>'has_time') then return null; end if;
  select * into v_person from public.coach_trainees where id = new.relationship_id;
  if auth.uid() is distinct from v_person.coach_id then
    -- The trainee acted on what is in the calendar now, so there is nothing left to tell.
    if auth.uid() = v_person.trainee_id then delete from or_private.workout_changes where workout_id = new.id; end if;
    return null;
  end if;
  if tg_op = 'INSERT' then
    insert into or_private.workout_changes(workout_id, relationship_id) values (new.id, new.relationship_id)
      on conflict (workout_id) do nothing;
    return null;
  end if;
  if old.state not in ('planned','cancelled') or new.state not in ('planned','cancelled') then return null; end if;
  v_timed := (to_jsonb(old)->>'has_time') is distinct from 'false';
  insert into or_private.workout_changes as c (workout_id, relationship_id, was_state, was_at, was_timed)
    values (new.id, new.relationship_id, old.state, old.scheduled_at, v_timed)
    on conflict (workout_id) do update set
      -- Changes made one after another are one change. A record that was left behind (the job was off) starts again.
      was_state = case when c.last_at < now() - interval '1 day' or (c.was_state is null and c.last_at < now() - interval '5 minutes')
        then excluded.was_state else c.was_state end,
      was_at = case when c.last_at < now() - interval '1 day' or (c.was_state is null and c.last_at < now() - interval '5 minutes')
        then excluded.was_at else c.was_at end,
      was_timed = case when c.last_at < now() - interval '1 day' or (c.was_state is null and c.last_at < now() - interval '5 minutes')
        then excluded.was_timed else c.was_timed end,
      last_at = now();
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.run_engagement_jobs()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare j jsonb:=or_private.run_engagement_jobs(now());
begin
  if (j->>'busy')::boolean then return j; end if;
  return j||jsonb_build_object('measurement_notices',or_private.deliver_measurements(now()),'fixed_days',or_private.extend_fixed_days());
end $function$;

revoke all on function or_private.valid_days(jsonb), or_private.fill_fixed_days(uuid), or_private.extend_fixed_days(), or_private.follow_fixed_days()
  from public, anon, authenticated, service_role;
grant execute on function or_private.extend_fixed_days() to service_role;
