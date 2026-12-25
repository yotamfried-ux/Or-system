-- A program is built for one trainee. Every workout has an identity of its own, so a new program can take over the
-- dates that were booked from the present one. Functions of the application that is still serving keep their contract.

-- A program the coach chose to keep for other trainees as well. Until now every program was listed; the ones that
-- were built for a single trainee stay hers, and the rest are kept for reuse.
alter table public.programs add column reusable boolean not null default false;
update public.programs p set reusable = true where p.archived_at is null and (
  exists (select 1 from public.template_tags t where t.program_id = p.id)
  or (select count(distinct a.relationship_id) from public.program_assignments a where a.program_id = p.id) <> 1);
-- Set on a trainee's own copy of a program that others share as well: for her it is the same program, updated.
alter table public.programs add column continues uuid references public.programs(id);

-- A workout keeps its identity when it is renamed or gets another letter. A version from before this change has no
-- identity written in it, and it follows from the program and the letter.
create function or_private.workout_identity(p_program_id uuid, p_workout jsonb) returns uuid
language sql immutable set search_path = '' as $$
  select coalesce((p_workout ->> 'id')::uuid, md5(p_program_id::text || ':' || (p_workout ->> 'key'))::uuid)
$$;
revoke all on function or_private.workout_identity(uuid,jsonb) from public, anon, authenticated, service_role;

-- p_archived: exercises that may stay although they are in the archive, because the program already has them.
create function or_private.snapshot_program_recipe(p_workouts jsonb, p_coach_id uuid, p_archived uuid[]) returns jsonb
language plpgsql set search_path = '' as $$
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
        or v_workout - array['id','key','name','classification','groups'] <> '{}'::jsonb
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
    ));
  end loop;
  return v_workouts;
end;
$$;
revoke all on function or_private.snapshot_program_recipe(jsonb,uuid,uuid[]) from public, anon, authenticated, service_role;
create or replace function or_private.snapshot_program_recipe(p_workouts jsonb, p_coach_id uuid) returns jsonb
language sql set search_path = '' as $$ select or_private.snapshot_program_recipe(p_workouts, p_coach_id, '{}'::uuid[]) $$;

-- As before. An exercise that went to the archive does not block an update of a program that has it.
create or replace function or_private.publish_program_v1(p_id uuid, p_name text, p_expected_version integer, p_workouts jsonb)
returns public.program_versions language plpgsql security definer set search_path = '' as $$
declare
  v_result public.programs;
  v_workouts jsonb := p_workouts;
  v_previous jsonb;
begin
  if not or_private.owns_training_catalog(auth.uid()) then
    raise exception using errcode = 'PT403', message = 'coach_required';
  end if;
  if p_expected_version is null or p_expected_version not between 0 and 2147483646 then
    raise exception using errcode = 'PT422', message = 'invalid_program_revision';
  end if;
  perform or_private.consume_rate('program_publish', 30);
  if p_expected_version = 0 then
    insert into public.programs(id, coach_id, name, latest_version)
    values (p_id, auth.uid(), btrim(p_name), 1)
    on conflict (id) do nothing returning * into v_result;
  else
    update public.programs set name = btrim(p_name), latest_version = p_expected_version + 1, updated_at = now()
    where id = p_id and coach_id = auth.uid() and latest_version = p_expected_version
    returning * into v_result;
  end if;
  if not found then
    if not exists (select 1 from public.programs where id = p_id and coach_id = auth.uid()) then
      raise exception using errcode = 'PT404', message = 'program_not_found';
    end if;
    raise exception using errcode = 'PT409', message = 'program_revision_conflict';
  end if;
  -- A page from before the identities sends none. A workout with the same letter as in the version before is the same one.
  if p_expected_version > 0 and jsonb_typeof(p_workouts) = 'array' then
    select workouts into v_previous from public.program_versions where program_id = p_id and version = p_expected_version;
    if jsonb_path_exists(v_previous, '$[*].id') then
      select jsonb_agg(case when jsonb_typeof(w.value) <> 'object' or w.value ? 'id' then w.value else w.value || jsonb_build_object('id', coalesce(
        (select or_private.workout_identity(p_id, o.value) from jsonb_array_elements(v_previous) o(value) where o.value ->> 'key' = w.value ->> 'key'),
        gen_random_uuid())) end order by w.ord)
      into v_workouts from jsonb_array_elements(p_workouts) with ordinality w(value, ord);
    end if;
  end if;
  v_workouts := or_private.snapshot_program_recipe(v_workouts, auth.uid(), array(
    select distinct e.exercise_id from or_private.program_version_exercises e
    where e.program_id in (p_id, v_result.continues)));
  perform or_private.audit('program_published', null, p_id);
  return or_private.insert_program_version(p_id, v_result.latest_version, v_result.name, v_workouts);
end;
$$;

-- An assignment and everything it took over from.
create function or_private.assignment_chain(p_id uuid) returns setof uuid
language sql stable set search_path = '' as $$
  with recursive chain(id) as (
    select p_id union select a.id from public.program_assignments a join chain c on a.replaced_by = c.id
  ) select id from chain
$$;
revoke all on function or_private.assignment_chain(uuid) from public, anon, authenticated, service_role;

-- Only what has not happened yet moves, to the workout with the same identity. Completed, started, missed and
-- cancelled workouts keep the version they were done from, and a workout without a match stays where it is.
create function or_private.take_over_workouts(p_id uuid) returns integer
language plpgsql set search_path = '' as $$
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
  return v_count;
end;
$$;
revoke all on function or_private.take_over_workouts(uuid) from public, anon, authenticated, service_role;

create or replace function or_private.assignment_outcome(p_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'moved', (select count(*) from public.calendar_workouts c where c.assignment_id = a.id and c.state = 'planned'),
    'kept', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'key', c.workout_key, 'scheduled_at', c.scheduled_at,
        'name', (select w.value ->> 'name' from public.program_versions v cross join lateral jsonb_array_elements(v.workouts) w(value)
          where v.program_id = o.program_id and v.version = o.program_version and w.value ->> 'key' = c.workout_key)) order by c.scheduled_at, c.id)
      from public.program_assignments o join public.calendar_workouts c on c.assignment_id = o.id
      where o.id in (select or_private.assignment_chain(a.id)) and o.id <> a.id
        and c.state = 'planned' and c.scheduled_at >= timezone('Asia/Jerusalem', or_private.today()::timestamp)
    ), '[]'::jsonb))
  from public.program_assignments a where a.id = p_id
$$;

create or replace function or_private.replace_program_assignment_v1(p_id uuid, p_relationship_id uuid, p_program_id uuid,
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
  perform or_private.take_over_workouts(p_id);
  return or_private.assignment_outcome(p_id);
end;
$$;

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
      and o.id in (select or_private.assignment_chain(p_id))
    returning c.id
  )
  update public.group_session_participants p set removed_at = now()
  from cancelled where p.calendar_workout_id = cancelled.id and p.removed_at is null;
  perform or_private.audit('program_assignment_ended', v_assignment.relationship_id, p_id);
  return v_assignment;
end;
$$;

-- What the coach is building for one trainee, kept on the server so that it opens on every device. It may be
-- unfinished: the rules of a program apply only when it is sent.
create table or_private.program_drafts (
  relationship_id uuid primary key references public.coach_trainees(id) on delete cascade,
  name text not null default '' check (char_length(name) <= 160),
  source text not null check (source in ('current','new','copy')),
  source_program uuid references public.programs(id),
  source_version integer,
  workouts jsonb not null check (jsonb_typeof(workouts) = 'array' and jsonb_array_length(workouts) between 1 and 30 and octet_length(workouts::text) <= 524288),
  deload boolean not null default false,
  revision integer not null default 1 check (revision > 0),
  editor uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (source_program, source_version) references public.program_versions(program_id, version),
  check ((source = 'new') = (source_program is null) and (source_program is null) = (source_version is null))
);
create index program_drafts_source_idx on or_private.program_drafts(source_program, source_version);
alter table or_private.program_drafts enable row level security;
revoke all on or_private.program_drafts from public, anon, authenticated, service_role;

create function or_private.read_program_draft(p_relationship_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(d) from or_private.program_drafts d
  where d.relationship_id = p_relationship_id and or_private.is_relationship_coach(d.relationship_id)
$$;

-- For the list of trainees.
create function or_private.program_draft_list() returns table(relationship_id uuid, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select d.relationship_id, d.updated_at from or_private.program_drafts d join public.coach_trainees r on r.id = d.relationship_id
  where r.coach_id = auth.uid() and or_private.is_relationship_coach(r.id)
$$;

-- p_editor is the open page. A page may always continue its own work, so an answer that was lost does not look like a
-- change by somebody else. A page that did not see the last change of another page is refused.
create function or_private.save_program_draft(p_relationship_id uuid, p_expected integer, p_editor uuid, p_name text,
  p_workouts jsonb, p_deload boolean, p_source text, p_source_program uuid, p_source_version integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_draft or_private.program_drafts;
begin
  if not or_private.is_relationship_coach(p_relationship_id) then
    raise exception using errcode = 'PT404', message = 'relationship_not_found';
  end if;
  if p_source_program is not null and not exists (select 1 from public.programs where id = p_source_program and coach_id = auth.uid()) then
    raise exception using errcode = 'PT404', message = 'program_not_found';
  end if;
  perform or_private.consume_rate('program_draft', 600);
  if p_expected = 0 then
    insert into or_private.program_drafts(relationship_id, name, source, source_program, source_version, workouts, deload, editor)
    values (p_relationship_id, coalesce(p_name, ''), p_source, p_source_program, p_source_version, p_workouts, coalesce(p_deload, false), p_editor)
    on conflict (relationship_id) do nothing returning * into v_draft;
    if found then
      return v_draft.revision;
    end if;
  end if;
  update or_private.program_drafts d set name = coalesce(p_name, ''), workouts = p_workouts, deload = coalesce(p_deload, false),
    revision = d.revision + 1, editor = p_editor, updated_at = clock_timestamp()
  where d.relationship_id = p_relationship_id and (d.revision = p_expected or d.editor = p_editor)
  returning * into v_draft;
  if not found then
    if exists (select 1 from or_private.program_drafts where relationship_id = p_relationship_id) then
      raise exception using errcode = 'PT409', message = 'program_draft_changed';
    end if;
    raise exception using errcode = 'PT409', message = 'program_draft_gone';
  end if;
  return v_draft.revision;
end;
$$;

create function or_private.discard_program_draft(p_relationship_id uuid, p_expected integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not or_private.is_relationship_coach(p_relationship_id) then
    raise exception using errcode = 'PT404', message = 'relationship_not_found';
  end if;
  delete from or_private.program_drafts where relationship_id = p_relationship_id and revision = p_expected;
  if not found and exists (select 1 from or_private.program_drafts where relationship_id = p_relationship_id) then
    raise exception using errcode = 'PT409', message = 'program_draft_changed';
  end if;
end;
$$;

-- One notice for the trainee that a program is ready, however many dates are booked and however often it is updated.
create function or_private.announce_program(p_assignment_id uuid) returns void
language sql set search_path = '' as $$
  select or_private.notify(r.trainee_id, r.id, 'program_ready', coalesce(p.continues, p.id)::text, 'normal')
  from public.program_assignments a join public.programs p on p.id = a.program_id
  join public.coach_trainees r on r.id = a.relationship_id where a.id = p_assignment_id
$$;
revoke all on function or_private.announce_program(uuid) from public, anon, authenticated, service_role;

create function or_private.announce_first_booking() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.state = 'planned' and not or_private.is_relationship_trainee(new.relationship_id) and not exists (
    select 1 from public.calendar_workouts c join public.program_assignments a on a.id = c.assignment_id join public.programs p on p.id = a.program_id
    where c.relationship_id = new.relationship_id and c.id <> new.id
      and coalesce(p.continues, p.id) = (select coalesce(q.continues, q.id) from public.program_assignments b join public.programs q on q.id = b.program_id where b.id = new.assignment_id)
  ) then
    perform or_private.announce_program(new.assignment_id);
  end if;
  return new;
end;
$$;
revoke all on function or_private.announce_first_booking() from public, anon, authenticated, service_role;
create trigger announce_program_booked after insert on public.calendar_workouts
for each row execute function or_private.announce_first_booking();

-- Sends the draft: it becomes a program, replaces what the trainee has now and takes over the dates that were booked.
-- p_replaces names the assignments the coach saw and agreed to replace. The same request again returns the same outcome.
create function or_private.send_program_draft(p_request uuid, p_relationship_id uuid, p_expected integer,
  p_name text, p_workouts jsonb, p_reusable boolean, p_replaces uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_draft or_private.program_drafts;
  v_current uuid[];
  v_old uuid;
  v_base public.programs;
  v_program uuid;
  v_expected integer := 0;
  v_continues uuid;
  v_version public.program_versions;
  v_moved integer;
begin
  if not or_private.is_relationship_coach(p_relationship_id) then
    raise exception using errcode = 'PT404', message = 'relationship_not_found';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('program-assignment:' || p_relationship_id::text, 0));
  if exists (select 1 from public.program_assignments where id = p_request and relationship_id = p_relationship_id) then
    return or_private.assignment_outcome(p_request) || (select jsonb_build_object('program_id', program_id, 'version', program_version)
      from public.program_assignments where id = p_request);
  end if;
  select * into v_draft from or_private.program_drafts where relationship_id = p_relationship_id for update;
  if not found then
    raise exception using errcode = 'PT409', message = 'program_draft_gone';
  end if;
  if v_draft.revision is distinct from p_expected then
    raise exception using errcode = 'PT409', message = 'program_draft_changed';
  end if;
  perform 1 from public.program_assignments where relationship_id = p_relationship_id and ended_at is null order by id for update;
  select coalesce(array_agg(id order by id), '{}') into v_current from public.program_assignments
  where relationship_id = p_relationship_id and ended_at is null;
  if v_current is distinct from (select coalesce(array_agg(x order by x), '{}') from unnest(p_replaces) x) then
    raise exception using errcode = 'PT409', message = 'assignment_changed';
  end if;
  select * into v_base from public.programs where id = v_draft.source_program and coach_id = auth.uid() for update;
  if v_draft.source = 'current' then
    -- Only a program that is hers alone gets a new version. One that others have, or that is kept for reuse, does not change.
    if v_base.archived_at is null and not v_base.reusable and not exists (select 1 from public.program_assignments
        where program_id = v_base.id and relationship_id <> p_relationship_id) then
      v_program := v_base.id;
      v_expected := v_base.latest_version;
    else
      v_continues := coalesce(v_base.continues, v_base.id);
    end if;
  end if;
  if v_program is null then
    v_program := gen_random_uuid();
    insert into public.programs(id, coach_id, name, latest_version, continues) values (v_program, auth.uid(), btrim(p_name), 1, v_continues);
    v_version := or_private.insert_program_version(v_program, 1, p_name, or_private.snapshot_program_recipe(p_workouts, auth.uid(), array(
      select distinct e.exercise_id from or_private.program_version_exercises e where e.program_id = v_base.id)));
    perform or_private.audit('program_published', null, v_program);
  else
    v_version := or_private.publish_program_v1(v_program, p_name, v_expected, p_workouts);
  end if;
  if v_draft.deload then
    perform or_private.approve_deload(v_program, v_version.version);
  end if;
  if p_reusable then
    update public.programs set reusable = true where id = v_program;
  end if;
  perform or_private.assign_program_v1(p_request, p_relationship_id, v_program, v_version.version);
  update public.program_assignments set ended_at = now(), replaced_by = p_request where id = any(v_current);
  foreach v_old in array v_current loop
    perform or_private.audit('program_assignment_replaced', p_relationship_id, v_old);
  end loop;
  v_moved := or_private.take_over_workouts(p_request);
  -- A program she did not have, with dates already: this is the moment she can start it.
  if v_moved > 0 and v_draft.source <> 'current' then
    perform or_private.announce_program(p_request);
  end if;
  delete from or_private.program_drafts where relationship_id = p_relationship_id;
  return or_private.assignment_outcome(p_request) || jsonb_build_object('program_id', v_program, 'version', v_version.version);
end;
$$;

create function or_private.set_program_reusable(p_id uuid, p_reusable boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.programs set reusable = coalesce(p_reusable, false) where id = p_id and coach_id = auth.uid() and or_private.owns_training_catalog(auth.uid());
  if not found then
    raise exception using errcode = 'PT404', message = 'program_not_found';
  end if;
  perform or_private.audit(case when p_reusable then 'program_kept_for_reuse' else 'program_reuse_ended' end, null, p_id);
end;
$$;
revoke all on function or_private.read_program_draft(uuid), or_private.program_draft_list(),
  or_private.save_program_draft(uuid,integer,uuid,text,jsonb,boolean,text,uuid,integer), or_private.discard_program_draft(uuid,integer),
  or_private.send_program_draft(uuid,uuid,integer,text,jsonb,boolean,uuid[]), or_private.set_program_reusable(uuid,boolean)
  from public, anon, authenticated, service_role;
grant execute on function or_private.read_program_draft(uuid), or_private.program_draft_list(),
  or_private.save_program_draft(uuid,integer,uuid,text,jsonb,boolean,text,uuid,integer), or_private.discard_program_draft(uuid,integer),
  or_private.send_program_draft(uuid,uuid,integer,text,jsonb,boolean,uuid[]), or_private.set_program_reusable(uuid,boolean) to authenticated;
