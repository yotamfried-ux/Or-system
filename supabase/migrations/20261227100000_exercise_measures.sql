-- A set can be prescribed in seconds instead of repetitions, or as a range of repetitions, and three exercises can be
-- done in a row. Everything that exists stays as it is: a set without the new fields is a plain number of repetitions.
alter table public.workout_sets add column prescribed_reps_max integer;
alter table public.workout_sets add column prescribed_seconds integer;
alter table public.workout_sets add column seconds integer;
alter table public.workout_sets alter column prescribed_reps drop not null;
-- The new rules accept every existing row, so the old ones can give way to them.
alter table public.workout_sets
  add constraint workout_sets_measure check (num_nonnulls(prescribed_reps, prescribed_seconds) = 1
    and (prescribed_seconds is null or prescribed_seconds between 1 and 3600)
    and (prescribed_reps_max is null or (prescribed_reps is not null and prescribed_reps_max > prescribed_reps and prescribed_reps_max <= 1000))) not valid,
  add constraint workout_sets_result check ((seconds is null or (prescribed_seconds is not null and seconds between 0 and 7200))
    and (reps is null or prescribed_reps is not null) and (not completed or num_nonnulls(reps, seconds) = 1)) not valid;
alter table public.workout_sets validate constraint workout_sets_measure;
alter table public.workout_sets validate constraint workout_sets_result;
alter table public.workout_sets drop constraint workout_sets_check;
alter table public.workout_items add constraint workout_items_group check (group_type in ('regular','superset','triset','drop_set','giant_set')) not valid;
alter table public.workout_items validate constraint workout_items_group;
alter table public.workout_items drop constraint workout_items_group_type_check;

create or replace function or_private.validate_set_prescription(p_sets jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  v_set jsonb;
begin
  if jsonb_typeof(p_sets) is distinct from 'array' then
    raise exception using errcode = 'PT422', message = 'invalid_prescription_sets';
  end if;
  if jsonb_array_length(p_sets) not between 1 and 50 then
    raise exception using errcode = 'PT422', message = 'invalid_prescription_set_count';
  end if;
  for v_set in select value from jsonb_array_elements(p_sets) loop
    if jsonb_typeof(v_set) is distinct from 'object'
        or v_set - array['reps','reps_max','seconds','rest_seconds','rpe','rir','notes'] <> '{}'::jsonb
        or (v_set ? 'reps') = (v_set ? 'seconds')
        or (v_set ? 'reps' and (jsonb_typeof(v_set -> 'reps') is distinct from 'number'
          or (v_set ->> 'reps') !~ '^[0-9]{1,4}$' or (v_set ->> 'reps')::numeric not between 1 and 1000))
        or (v_set ? 'reps_max' and (not v_set ? 'reps' or jsonb_typeof(v_set -> 'reps_max') is distinct from 'number'
          or (v_set ->> 'reps_max') !~ '^[0-9]{1,4}$' or (v_set ->> 'reps_max')::numeric > 1000
          or (v_set ->> 'reps_max')::numeric <= (v_set ->> 'reps')::numeric))
        or (v_set ? 'seconds' and (jsonb_typeof(v_set -> 'seconds') is distinct from 'number'
          or (v_set ->> 'seconds') !~ '^[0-9]{1,4}$' or (v_set ->> 'seconds')::numeric not between 1 and 3600))
        or jsonb_typeof(v_set -> 'rest_seconds') is distinct from 'number'
        or (v_set ->> 'rest_seconds') !~ '^[0-9]{1,4}$'
        or (v_set ->> 'rest_seconds')::numeric not between 0 and 3600
        or (v_set ? 'rpe' and (jsonb_typeof(v_set -> 'rpe') is distinct from 'number'
          or (v_set ->> 'rpe')::numeric not between 1 and 10))
        or (v_set ? 'rir' and (jsonb_typeof(v_set -> 'rir') is distinct from 'number'
          or (v_set ->> 'rir') !~ '^[0-9]{1,2}$' or (v_set ->> 'rir')::numeric not between 0 and 20))
        or (v_set ? 'notes' and (jsonb_typeof(v_set -> 'notes') is distinct from 'string'
          or char_length(v_set ->> 'notes') > 2000)) then
      raise exception using errcode = 'PT422', message = 'invalid_prescribed_set';
    end if;
  end loop;
end;
$$;

create or replace function or_private.materialize_workout_item(
  p_session_id uuid, p_item_id uuid, p_group_order integer, p_exercise_order integer, p_group_type text,
  p_kind text, p_exercise_id uuid, p_display_name text, p_instructions text, p_sets jsonb
) returns void language plpgsql set search_path = '' as $$
begin
  insert into public.workout_items(id, session_id, group_order, exercise_order, group_type, kind,
    prescribed_exercise_id, prescribed_display_name, prescribed_instructions, exercise_id, display_name, instructions)
  values (p_item_id, p_session_id, p_group_order, p_exercise_order, p_group_type, p_kind,
    p_exercise_id, p_display_name, p_instructions, p_exercise_id, p_display_name, p_instructions);
  insert into public.workout_sets(session_id, item_id, ordinal, prescribed_reps, prescribed_reps_max, prescribed_seconds, rest_seconds, rpe, rir, notes)
  select p_session_id, p_item_id, s.ord, (s.value ->> 'reps')::integer, (s.value ->> 'reps_max')::integer,
    (s.value ->> 'seconds')::integer, (s.value ->> 'rest_seconds')::integer,
    (s.value ->> 'rpe')::numeric, (s.value ->> 'rir')::integer, s.value ->> 'notes'
  from jsonb_array_elements(p_sets) with ordinality s(value, ord);
end;
$$;

-- All sets in the most recent finished session with actual results for an exercise, in repetitions or in seconds.
create function or_private.previous_exercise_sets_v2(p_relationship_id uuid, p_exercise_id uuid, p_before timestamptz)
returns table (past_session_id uuid, past_at timestamptz, item_order integer, exercise_order integer,
  set_ordinal integer, weight_kg numeric, reps integer, seconds integer)
language sql stable set search_path = '' as $$
  with previous as (
    select s.id, s.finished_at
    from public.workout_sessions s
    where s.relationship_id = p_relationship_id and s.finished_at < p_before
      and exists (
        select 1 from public.workout_items i join public.workout_sets p
          on p.session_id = i.session_id and p.item_id = i.id
        where i.session_id = s.id and i.exercise_id = p_exercise_id and p.completed
      )
    order by s.finished_at desc, s.id desc limit 1
  )
  select s.id, s.finished_at, i.group_order, i.exercise_order, p.ordinal, p.weight_kg, p.reps, p.seconds
  from previous s
  join public.workout_items i on i.session_id = s.id and i.exercise_id = p_exercise_id
  join public.workout_sets p on p.session_id = i.session_id and p.item_id = i.id
  where p.completed
  order by i.group_order, i.exercise_order, p.ordinal
$$;
revoke all on function or_private.previous_exercise_sets_v2(uuid,uuid,timestamptz) from public, anon, authenticated;

-- The earlier version answers a page that knows repetitions only.
create or replace function or_private.previous_exercise_sets(p_relationship_id uuid, p_exercise_id uuid, p_before timestamptz)
returns table (past_session_id uuid, past_at timestamptz, item_order integer, exercise_order integer,
  set_ordinal integer, weight_kg numeric, reps integer)
language sql stable set search_path = '' as $$
  with previous as (
    select s.id, s.finished_at
    from public.workout_sessions s
    where s.relationship_id = p_relationship_id and s.finished_at < p_before
      and exists (
        select 1 from public.workout_items i join public.workout_sets p
          on p.session_id = i.session_id and p.item_id = i.id
        where i.session_id = s.id and i.exercise_id = p_exercise_id and p.completed and p.reps is not null
      )
    order by s.finished_at desc, s.id desc limit 1
  )
  select s.id, s.finished_at, i.group_order, i.exercise_order, p.ordinal, p.weight_kg, p.reps
  from previous s
  join public.workout_items i on i.session_id = s.id and i.exercise_id = p_exercise_id
  join public.workout_sets p on p.session_id = i.session_id and p.item_id = i.id
  where p.completed and p.reps is not null
  order by i.group_order, i.exercise_order, p.ordinal
$$;

create function or_private.prior_exercise_performance_v2(p_session_id uuid, p_item_id uuid)
returns table (past_session_id uuid, past_at timestamptz, item_order integer, exercise_order integer,
  set_ordinal integer, weight_kg numeric, reps integer, seconds integer)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_session public.workout_sessions;
  v_exercise_id uuid;
begin
  select * into v_session from public.workout_sessions where id = p_session_id and or_private.can_access(relationship_id);
  if not found then
    raise exception using errcode = 'PT404', message = 'workout_session_not_found';
  end if;
  select exercise_id into v_exercise_id from public.workout_items where session_id = p_session_id and id = p_item_id;
  if not found then
    raise exception using errcode = 'PT404', message = 'workout_item_not_found';
  end if;
  return query select * from or_private.previous_exercise_sets_v2(v_session.relationship_id, v_exercise_id, v_session.started_at);
end;
$$;
create function public.prior_exercise_performance_v2(p_session_id uuid, p_item_id uuid)
returns table (past_session_id uuid, past_at timestamptz, item_order integer, exercise_order integer,
  set_ordinal integer, weight_kg numeric, reps integer, seconds integer)
language sql stable set search_path = '' as $$
  select * from or_private.prior_exercise_performance_v2(p_session_id, p_item_id)
$$;
revoke all on function public.prior_exercise_performance_v2(uuid,uuid), or_private.prior_exercise_performance_v2(uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function public.prior_exercise_performance_v2(uuid,uuid), or_private.prior_exercise_performance_v2(uuid,uuid) to authenticated;

create or replace function or_private.workout_progress_v1(p_relationship_id uuid, p_exercise_id uuid, p_from timestamptz, p_until timestamptz)
returns table(session_id uuid, finished_at timestamptz, state text, completed_sets bigint, reps bigint,
  max_weight_kg numeric, external_load_kg numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not or_private.relationship_can_mention_exercise(p_relationship_id, p_exercise_id) then
    raise exception using errcode = 'PT404', message = 'exercise_not_found';
  end if;
  if p_from is null or p_until is null or not isfinite(p_from) or not isfinite(p_until) or p_from >= p_until then
    raise exception using errcode = 'PT422', message = 'invalid_progress_range';
  end if;
  return query
    select s.id, s.finished_at, s.state, count(*), coalesce(sum(p.reps), 0)::bigint, max(p.weight_kg), sum(p.weight_kg * p.reps)
    from public.workout_sessions s
    join public.workout_items i on i.session_id = s.id and i.exercise_id = p_exercise_id
    join public.workout_sets p on p.session_id = i.session_id and p.item_id = i.id and p.completed
    where s.relationship_id = p_relationship_id and s.finished_at >= p_from and s.finished_at < p_until
    group by s.id order by s.finished_at, s.id;
end;
$$;

create or replace function or_private.log_workout_set(p_session public.workout_sessions, p_command jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_item public.workout_items;
  v_set public.workout_sets;
  v_prior record;
  v_ordinal integer;
  v_weight numeric;
  v_reps integer;
  v_seconds integer;
  v_completed boolean;
begin
  if p_command - array['type','item_id','ordinal','completed','weight_kg','reps','seconds'] <> '{}'::jsonb
    or jsonb_typeof(p_command -> 'ordinal') is distinct from 'number'
    or (p_command ->> 'ordinal') !~ '^[0-9]{1,2}$'
    or (p_command ? 'completed' and jsonb_typeof(p_command -> 'completed') is distinct from 'boolean')
    or (p_command ? 'weight_kg' and jsonb_typeof(p_command -> 'weight_kg') not in ('number','null'))
    or (p_command ? 'reps' and (
      jsonb_typeof(p_command -> 'reps') not in ('number','null')
      or (jsonb_typeof(p_command -> 'reps') = 'number' and (p_command ->> 'reps') !~ '^[0-9]{1,4}$')
    ))
    or (p_command ? 'seconds' and (
      jsonb_typeof(p_command -> 'seconds') not in ('number','null')
      or (jsonb_typeof(p_command -> 'seconds') = 'number' and (p_command ->> 'seconds') !~ '^[0-9]{1,4}$')
    ))
    or not (p_command ?| array['completed','weight_kg','reps','seconds']) then
    raise exception using errcode = 'PT422', message = 'invalid_workout_set_command';
  end if;
  v_ordinal := (p_command ->> 'ordinal')::integer;
  select * into v_item from public.workout_items
  where session_id = p_session.id and id = or_private.training_command_uuid(p_command -> 'item_id');
  if not found then
    raise exception using errcode = 'PT404', message = 'workout_item_not_found';
  end if;
  select * into v_set from public.workout_sets
  where session_id = p_session.id and item_id = v_item.id and ordinal = v_ordinal;
  if not found then
    raise exception using errcode = 'PT404', message = 'workout_set_not_found';
  end if;
  v_completed := coalesce((p_command ->> 'completed')::boolean, v_set.completed);
  v_weight := v_set.weight_kg;
  v_reps := v_set.reps;
  v_seconds := v_set.seconds;
  if v_completed and not v_set.completed and (v_weight is null or coalesce(v_reps, v_seconds) is null) then
    select * into v_prior from or_private.previous_exercise_sets_v2(p_session.relationship_id, v_item.exercise_id, p_session.started_at)
    where set_ordinal = v_ordinal order by item_order, exercise_order limit 1;
    if not v_set.weight_entered then
      v_weight := v_prior.weight_kg;
    end if;
    if v_set.prescribed_seconds is null then
      v_reps := coalesce(v_reps, v_prior.reps, v_set.prescribed_reps);
    else
      v_seconds := coalesce(v_seconds, v_prior.seconds, v_set.prescribed_seconds);
    end if;
  end if;
  if p_command ? 'weight_kg' then
    v_weight := (p_command ->> 'weight_kg')::numeric;
  end if;
  -- A page that knows repetitions only sends an empty count with a timed set. It must not clear the time.
  if p_command ? 'reps' and (v_set.prescribed_seconds is null or jsonb_typeof(p_command -> 'reps') = 'number') then
    v_reps := (p_command ->> 'reps')::integer;
  end if;
  if p_command ? 'seconds' and v_set.prescribed_seconds is not null then
    v_seconds := (p_command ->> 'seconds')::integer;
  end if;
  if v_weight not between 0 and 2000 or v_reps not between 0 and 1000 or v_seconds not between 0 and 7200
    or (v_reps is not null and v_set.prescribed_seconds is not null)
    or (v_set.prescribed_seconds is null and jsonb_typeof(p_command -> 'seconds') = 'number')
    or (v_completed and coalesce(v_reps, v_seconds) is null) then
    raise exception using errcode = 'PT422', message = 'invalid_workout_set_result';
  end if;
  update public.workout_sets set weight_kg = v_weight, weight_entered = weight_entered or p_command ? 'weight_kg' or v_completed,
    reps = v_reps, seconds = v_seconds, completed = v_completed, updated_at = clock_timestamp()
  where session_id = p_session.id and item_id = v_item.id and ordinal = v_ordinal;
  return v_item.id;
end;
$$;

create or replace function or_private.swap_workout_exercise(p_session_id uuid, p_command jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_item public.workout_items;
  v_exercise public.exercises;
  v_exercise_id uuid;
begin
  if p_command - array['type','item_id','exercise_id'] <> '{}'::jsonb then
    raise exception using errcode = 'PT422', message = 'invalid_workout_swap_command';
  end if;
  v_exercise_id := or_private.training_command_uuid(p_command -> 'exercise_id');
  select * into v_item from public.workout_items
  where session_id = p_session_id and id = or_private.training_command_uuid(p_command -> 'item_id') and kind = 'prescribed';
  if not found then
    raise exception using errcode = 'PT404', message = 'workout_item_not_found';
  end if;
  if v_item.exercise_id = v_exercise_id then
    return v_item.id;
  end if;
  if exists (select 1 from public.workout_sets where session_id = p_session_id and item_id = v_item.id
    and (completed or weight_entered or reps is not null or seconds is not null)) then
    raise exception using errcode = 'PT409', message = 'cannot_swap_logged_exercise';
  end if;
  select e.* into v_exercise from public.exercises e
  where e.id = v_exercise_id and (
    e.id = v_item.prescribed_exercise_id
    or (e.archived_at is null and exists (
      select 1 from public.exercise_alternatives a
      where a.exercise_id = v_item.prescribed_exercise_id and a.alternative_id = e.id
    ))
  );
  if not found then
    raise exception using errcode = 'PT404', message = 'exercise_alternative_not_found';
  end if;
  update public.workout_items set exercise_id = v_exercise.id,
    display_name = case when v_exercise.id = v_item.prescribed_exercise_id then v_item.prescribed_display_name else v_exercise.name end,
    instructions = case when v_exercise.id = v_item.prescribed_exercise_id then v_item.prescribed_instructions else v_exercise.instructions end
  where session_id = p_session_id and id = v_item.id;
  return v_item.id;
end;
$$;
