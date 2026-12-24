-- R10-R12: a program version replaces the one before it, an assignment can end, and a program can be put away.
alter table public.programs add column archived_at timestamptz;
-- Set when a newer version took over. Workouts that have no match in the newer version stay on the
-- calendar with the version they were planned from, and can still be opened.
alter table public.program_assignments add column replaced_by uuid references public.program_assignments(id);
create index program_assignments_replaced_idx on public.program_assignments(replaced_by) where replaced_by is not null;

create function or_private.set_program_archived_v1(p_id uuid, p_archived boolean)
returns public.programs language plpgsql security definer set search_path = '' as $$
declare
  v_program public.programs;
begin
  if not or_private.owns_training_catalog(auth.uid()) then
    raise exception using errcode = 'PT403', message = 'coach_required';
  end if;
  if p_archived is null then
    raise exception using errcode = 'PT422', message = 'invalid_archive_state';
  end if;
  update public.programs set archived_at = case when p_archived then coalesce(archived_at, now()) end
  where id = p_id and coach_id = auth.uid() returning * into v_program;
  if not found then
    raise exception using errcode = 'PT404', message = 'program_not_found';
  end if;
  perform or_private.audit(case when p_archived then 'program_archived' else 'program_restored' end, null, p_id);
  return v_program;
end;
$$;

-- An archived program keeps its trainees, but takes no new version and no new assignment.
create function or_private.reject_archived_program() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'programs' then
    if old.archived_at is not null and new.latest_version <> old.latest_version then
      raise exception using errcode = 'PT409', message = 'program_archived';
    end if;
  elsif exists (select 1 from public.programs where id = new.program_id and archived_at is not null) then
    raise exception using errcode = 'PT409', message = 'program_archived';
  end if;
  return new;
end;
$$;
revoke all on function or_private.reject_archived_program() from public, anon, authenticated, service_role;
create trigger programs_archived before update on public.programs
for each row execute function or_private.reject_archived_program();
create trigger program_assignments_archived before insert on public.program_assignments
for each row execute function or_private.reject_archived_program();

-- What the coach is told afterwards: how many planned workouts follow the new version, and which do not.
create function or_private.assignment_outcome(p_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'moved', (select count(*) from public.calendar_workouts c where c.assignment_id = a.id and c.state = 'planned'),
    'kept', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'key', c.workout_key, 'scheduled_at', c.scheduled_at,
        'name', (select w.value ->> 'name' from public.program_versions v cross join lateral jsonb_array_elements(v.workouts) w(value)
          where v.program_id = o.program_id and v.version = o.program_version and w.value ->> 'key' = c.workout_key)) order by c.scheduled_at, c.id)
      from public.program_assignments o join public.calendar_workouts c on c.assignment_id = o.id
      where o.relationship_id = a.relationship_id and o.program_id = a.program_id and o.replaced_by is not null
        and c.state = 'planned' and c.scheduled_at >= timezone('Asia/Jerusalem', or_private.today()::timestamp)
    ), '[]'::jsonb))
  from public.program_assignments a where a.id = p_id
$$;
revoke all on function or_private.assignment_outcome(uuid) from public, anon, authenticated, service_role;

-- p_replaces names the active assignments of this program the coach saw and agreed to end. Anything else is refused,
-- so a version is never replaced without her knowing. The same request again returns the same outcome.
create function or_private.replace_program_assignment_v1(p_id uuid, p_relationship_id uuid, p_program_id uuid,
  p_program_version integer, p_replaces uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_current uuid[];
  v_old uuid;
begin
  if not or_private.is_relationship_coach(p_relationship_id) then
    raise exception using errcode = 'PT404', message = 'relationship_not_found';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('program-assignment:' || p_relationship_id::text, 0));
  if exists (select 1 from public.program_assignments where id = p_id and relationship_id = p_relationship_id
      and program_id = p_program_id and program_version = p_program_version) then
    return or_private.assignment_outcome(p_id);
  end if;
  perform 1 from public.program_assignments where relationship_id = p_relationship_id and program_id = p_program_id
    and ended_at is null order by id for update;
  select coalesce(array_agg(id order by id), '{}') into v_current from public.program_assignments
  where relationship_id = p_relationship_id and program_id = p_program_id and ended_at is null;
  if cardinality(v_current) > 0 and not exists (
    select 1 from public.program_assignments where id = any(v_current) and program_version <> p_program_version
  ) then
    raise exception using errcode = 'PT409', message = 'program_already_assigned';
  end if;
  if v_current is distinct from (select coalesce(array_agg(x order by x), '{}') from unnest(p_replaces) x) then
    raise exception using errcode = 'PT409', message = 'assignment_changed';
  end if;
  perform or_private.assign_program_v1(p_id, p_relationship_id, p_program_id, p_program_version);
  update public.program_assignments set ended_at = now(), replaced_by = p_id where id = any(v_current);
  foreach v_old in array v_current loop
    perform or_private.audit('program_assignment_replaced', p_relationship_id, v_old);
  end loop;
  -- Only what has not happened yet moves. Completed, started, missed and cancelled workouts keep their version.
  update public.calendar_workouts c set assignment_id = p_id, revision = c.revision + 1
  from public.program_assignments o
  where o.id = c.assignment_id and o.relationship_id = p_relationship_id and o.program_id = p_program_id
    and o.replaced_by is not null and c.state = 'planned'
    and c.scheduled_at >= timezone('Asia/Jerusalem', or_private.today()::timestamp)
    and exists (select 1 from public.program_versions v cross join lateral jsonb_array_elements(v.workouts) w(value)
      where v.program_id = p_program_id and v.version = p_program_version and w.value ->> 'key' = c.workout_key);
  return or_private.assignment_outcome(p_id);
end;
$$;

-- Ending also cancels what an earlier version left on the calendar, frees the places in group sessions,
-- and leaves a workout that was missed before today as it is.
create or replace function or_private.end_program_assignment_v1(p_id uuid)
returns public.program_assignments language plpgsql security definer set search_path = '' as $$
declare
  v_assignment public.program_assignments;
begin
  update public.program_assignments set ended_at = now()
  where id = p_id and ended_at is null and or_private.is_relationship_coach(relationship_id)
  returning * into v_assignment;
  if not found then
    select * into v_assignment from public.program_assignments
    where id = p_id and or_private.is_relationship_coach(relationship_id);
    if not found then
      raise exception using errcode = 'PT404', message = 'assignment_not_found';
    end if;
    return v_assignment;
  end if;
  with cancelled as (
    update public.calendar_workouts c set state = 'cancelled', revision = c.revision + 1
    from public.program_assignments o
    where o.id = c.assignment_id and c.state = 'planned'
      and c.scheduled_at >= timezone('Asia/Jerusalem', or_private.today()::timestamp)
      and (o.id = p_id or (o.relationship_id = v_assignment.relationship_id
        and o.program_id = v_assignment.program_id and o.replaced_by is not null))
    returning c.id
  )
  update public.group_session_participants p set removed_at = now()
  from cancelled where p.calendar_workout_id = cancelled.id and p.removed_at is null;
  perform or_private.audit('program_assignment_ended', v_assignment.relationship_id, p_id);
  return v_assignment;
end;
$$;

-- As before, except that a workout a newer version left behind can still be opened.
create or replace function or_private.open_workout_v1(p_calendar_workout_id uuid)
returns public.workout_sessions language plpgsql security definer set search_path = '' as $$
declare
  v_calendar public.calendar_workouts;
  v_session public.workout_sessions;
  v_assignment public.program_assignments;
  v_workout jsonb;
  v_recipe record;
begin
  select * into v_calendar from public.calendar_workouts
  where id = p_calendar_workout_id and or_private.is_relationship_trainee(relationship_id);
  if not found then
    raise exception using errcode = 'PT404', message = 'calendar_workout_not_found';
  end if;
  -- Take the assignment lock before the calendar lock, matching assignment termination.
  select * into strict v_assignment from public.program_assignments where id = v_calendar.assignment_id for share;
  select * into v_calendar from public.calendar_workouts
  where id = p_calendar_workout_id and or_private.is_relationship_trainee(relationship_id) for update;
  if not found then
    raise exception using errcode = 'PT404', message = 'calendar_workout_not_found';
  end if;
  select * into v_session from public.workout_sessions where calendar_workout_id = p_calendar_workout_id;
  if found then
    return v_session;
  end if;
  -- A newer version may have taken this workout over while we waited for the lock.
  if v_calendar.assignment_id <> v_assignment.id then
    select * into strict v_assignment from public.program_assignments where id = v_calendar.assignment_id for share;
  end if;
  if v_calendar.state <> 'planned' then
    raise exception using errcode = 'PT409', message = 'calendar_workout_not_planned';
  end if;
  if v_assignment.ended_at is not null and v_assignment.replaced_by is null then
    raise exception using errcode = 'PT409', message = 'assignment_ended';
  end if;
  select w.value into v_workout
  from public.program_versions v cross join lateral jsonb_array_elements(v.workouts) w(value)
  where v.program_id = v_assignment.program_id and v.version = v_assignment.program_version
    and w.value ->> 'key' = v_calendar.workout_key;
  if not found then
    raise exception using errcode = 'PT409', message = 'program_workout_not_found';
  end if;
  insert into public.workout_sessions(relationship_id, calendar_workout_id, started_at)
  values (v_calendar.relationship_id, v_calendar.id, clock_timestamp()) returning * into v_session;
  for v_recipe in
    select g.ord::integer as group_order, i.ord::integer as exercise_order, g.value ->> 'type' as group_type,
      i.value ->> 'exercise_id' as exercise_id, i.value ->> 'display_name' as display_name,
      i.value ->> 'instructions' as instructions, i.value -> 'sets' as sets
    from jsonb_array_elements(v_workout -> 'groups') with ordinality g(value, ord)
    cross join lateral jsonb_array_elements(g.value -> 'exercises') with ordinality i(value, ord)
    order by g.ord, i.ord
  loop
    perform or_private.materialize_workout_item(v_session.id, gen_random_uuid(), v_recipe.group_order,
      v_recipe.exercise_order, v_recipe.group_type, 'prescribed', v_recipe.exercise_id::uuid,
      v_recipe.display_name, v_recipe.instructions, v_recipe.sets);
  end loop;
  update public.calendar_workouts set state = 'in_progress', revision = revision + 1 where id = v_calendar.id;
  return v_session;
end;
$$;

create function public.set_program_archived_v1(p_id uuid, p_archived boolean)
returns public.programs language sql set search_path = '' as $$
  select or_private.set_program_archived_v1(p_id, p_archived)
$$;
create function public.replace_program_assignment_v1(p_id uuid, p_relationship_id uuid, p_program_id uuid,
  p_program_version integer, p_replaces uuid[])
returns jsonb language sql set search_path = '' as $$
  select or_private.replace_program_assignment_v1(p_id, p_relationship_id, p_program_id, p_program_version, p_replaces)
$$;
revoke all on function public.set_program_archived_v1(uuid,boolean), or_private.set_program_archived_v1(uuid,boolean),
  public.replace_program_assignment_v1(uuid,uuid,uuid,integer,uuid[]),
  or_private.replace_program_assignment_v1(uuid,uuid,uuid,integer,uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.set_program_archived_v1(uuid,boolean), or_private.set_program_archived_v1(uuid,boolean),
  public.replace_program_assignment_v1(uuid,uuid,uuid,integer,uuid[]),
  or_private.replace_program_assignment_v1(uuid,uuid,uuid,integer,uuid[]) to authenticated;
