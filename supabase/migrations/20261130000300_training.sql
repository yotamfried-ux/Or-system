-- R10–R17, R27, N05: catalog, immutable program recipes, calendar, workout sync.
create table public.exercises (
  id uuid primary key,
  coach_id uuid not null references public.profiles(id),
  name text not null check (char_length(btrim(name)) between 1 and 160),
  category text not null check (char_length(btrim(category)) between 1 and 80),
  equipment text[] not null default '{}' check (cardinality(equipment) <= 30),
  instructions text not null default '' check (char_length(instructions) <= 4000),
  notes text not null default '' check (char_length(notes) <= 2000),
  archived_at timestamptz,
  updated_at timestamptz not null default now()
);
create index exercises_coach_idx on public.exercises(coach_id);

create table public.exercise_alternatives (
  exercise_id uuid not null references public.exercises(id),
  alternative_id uuid not null references public.exercises(id),
  primary key (exercise_id, alternative_id),
  check (exercise_id <> alternative_id)
);
create index exercise_alternatives_target_idx on public.exercise_alternatives(alternative_id);

create table public.exercise_videos (
  id uuid primary key,
  exercise_id uuid not null references public.exercises(id),
  url text not null check (char_length(url) <= 2048 and url ~ '^https://[^[:space:]/?#@:]+(/[^[:space:]]*)?$'),
  origin text not null check (origin in ('coach', 'licensed', 'ai')),
  persona text not null default '' check (char_length(persona) <= 120),
  added_at timestamptz not null default now(),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  withdrawn_at timestamptz,
  check ((reviewed_at is null) = (reviewed_by is null))
);
create index exercise_videos_exercise_idx on public.exercise_videos(exercise_id);

create table public.programs (
  id uuid primary key,
  coach_id uuid not null references public.profiles(id),
  name text not null check (char_length(btrim(name)) between 1 and 160),
  latest_version integer not null check (latest_version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index programs_coach_idx on public.programs(coach_id);

create table public.program_versions (
  program_id uuid not null references public.programs(id),
  version integer not null check (version > 0),
  name text not null check (char_length(btrim(name)) between 1 and 160),
  workouts jsonb not null check (jsonb_typeof(workouts) = 'array'),
  published_at timestamptz not null default now(),
  primary key (program_id, version)
);
alter table public.programs add constraint programs_latest_version_fk
  foreign key (id, latest_version) references public.program_versions(program_id, version)
  deferrable initially deferred;

create table or_private.program_version_exercises (
  program_id uuid not null,
  version integer not null,
  exercise_id uuid not null references public.exercises(id),
  primary key (program_id, version, exercise_id),
  foreign key (program_id, version) references public.program_versions(program_id, version)
);
create index program_version_exercises_target_idx on or_private.program_version_exercises(exercise_id);
alter table or_private.program_version_exercises enable row level security;
revoke all on or_private.program_version_exercises from public, anon, authenticated;

create table public.program_assignments (
  id uuid primary key,
  relationship_id uuid not null references public.coach_trainees(id),
  program_id uuid not null,
  program_version integer not null,
  assigned_at timestamptz not null default now(),
  ended_at timestamptz,
  unique (id, relationship_id),
  foreign key (program_id, program_version) references public.program_versions(program_id, version)
);
create index program_assignments_relationship_idx on public.program_assignments(relationship_id, assigned_at desc);
create index program_assignments_program_idx on public.program_assignments(program_id, program_version);

create table public.trainee_bonuses (
  relationship_id uuid not null references public.coach_trainees(id),
  exercise_id uuid not null references public.exercises(id),
  prescription jsonb not null check (jsonb_typeof(prescription) = 'array'),
  activated_at timestamptz not null default now(),
  primary key (relationship_id, exercise_id)
);
create index trainee_bonuses_exercise_idx on public.trainee_bonuses(exercise_id);

create table public.calendar_workouts (
  id uuid primary key,
  relationship_id uuid not null references public.coach_trainees(id),
  assignment_id uuid not null,
  workout_key text not null,
  scheduled_at timestamptz not null check (isfinite(scheduled_at)),
  time_zone text not null,
  state text not null default 'planned' check (state in ('planned','in_progress','partial','completed','cancelled')),
  revision bigint not null default 0 check (revision >= 0),
  unique (id, relationship_id),
  foreign key (assignment_id, relationship_id) references public.program_assignments(id, relationship_id)
);
create index calendar_workouts_relationship_idx on public.calendar_workouts(relationship_id, scheduled_at);
create index calendar_workouts_assignment_idx on public.calendar_workouts(assignment_id);

create table public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  relationship_id uuid not null references public.coach_trainees(id),
  calendar_workout_id uuid not null unique,
  state text not null default 'active' check (state in ('active','partial','completed')),
  revision bigint not null default 0 check (revision >= 0),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  foreign key (calendar_workout_id, relationship_id) references public.calendar_workouts(id, relationship_id),
  check ((state = 'active') = (finished_at is null))
);
create index workout_sessions_relationship_idx on public.workout_sessions(relationship_id, finished_at desc nulls last);

create table public.workout_items (
  id uuid not null,
  session_id uuid not null references public.workout_sessions(id),
  group_order integer not null check (group_order > 0),
  exercise_order integer not null check (exercise_order > 0),
  group_type text not null check (group_type in ('regular','superset','drop_set','giant_set')),
  kind text not null check (kind in ('prescribed','bonus')),
  prescribed_exercise_id uuid not null references public.exercises(id),
  prescribed_display_name text not null,
  prescribed_instructions text not null,
  exercise_id uuid not null references public.exercises(id),
  display_name text not null,
  instructions text not null,
  primary key (session_id, id),
  unique (session_id, group_order, exercise_order)
);
create index workout_items_exercise_idx on public.workout_items(exercise_id);
create index workout_items_prescribed_exercise_idx on public.workout_items(prescribed_exercise_id);
create unique index workout_items_bonus_once_idx on public.workout_items(session_id, exercise_id) where kind = 'bonus';

create table public.workout_sets (
  session_id uuid not null,
  item_id uuid not null,
  ordinal integer not null check (ordinal > 0),
  prescribed_reps integer not null check (prescribed_reps between 1 and 1000),
  rest_seconds integer not null check (rest_seconds between 0 and 3600),
  rpe numeric check (rpe between 1 and 10),
  rir integer check (rir between 0 and 20),
  notes text check (char_length(notes) <= 2000),
  weight_kg numeric check (weight_kg between 0 and 2000),
  weight_entered boolean not null default false,
  reps integer check (reps between 0 and 1000),
  completed boolean not null default false,
  updated_at timestamptz,
  primary key (session_id, item_id, ordinal),
  foreign key (session_id, item_id) references public.workout_items(session_id, id),
  check (not completed or reps is not null)
);

create table or_private.workout_receipts (
  session_id uuid not null references public.workout_sessions(id),
  operation_id uuid not null,
  base_revision bigint not null,
  command jsonb not null,
  receipt jsonb not null,
  primary key (session_id, operation_id)
);
alter table or_private.workout_receipts enable row level security;
revoke all on or_private.workout_receipts from public, anon, authenticated;

create function or_private.reject_program_version_mutation() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = 'PT409', message = 'published_program_is_immutable';
end;
$$;
revoke all on function or_private.reject_program_version_mutation() from public, anon, authenticated;
create trigger program_versions_immutable before update or delete on public.program_versions
for each row execute function or_private.reject_program_version_mutation();

-- Security-definer predicates query private relationship records under a checked live session.
create function or_private.owns_training_catalog(p_coach_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(p_coach_id = auth.uid() and or_private.is_coach() and or_private.has_live_session(), false)
$$;
create function or_private.relationship_can_mention_exercise(p_relationship_id uuid, p_exercise_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select or_private.can_access(p_relationship_id) and exists (
    select 1 from public.coach_trainees r
    join public.exercises e on e.coach_id = r.coach_id
    where r.id = p_relationship_id and e.id = p_exercise_id
      and (
        exists (
          select 1 from public.program_assignments a
          join or_private.program_version_exercises v on (v.program_id, v.version) = (a.program_id, a.program_version)
          where a.relationship_id = r.id and (
            v.exercise_id = e.id or (e.archived_at is null and exists (
              select 1 from public.exercise_alternatives alt
              where alt.exercise_id = v.exercise_id and alt.alternative_id = e.id
            ))
          )
        ) or exists (
          select 1 from public.trainee_bonuses b
          where b.relationship_id = r.id and b.exercise_id = e.id and e.archived_at is null
        ) or exists (
          select 1 from public.workout_sessions s join public.workout_items i on i.session_id = s.id
          where s.relationship_id = r.id and i.exercise_id = e.id
        )
      )
  )
$$;
create function or_private.can_read_exercise(p_exercise_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select or_private.has_live_session() and exists (
    select 1 from public.exercises e where e.id = p_exercise_id and (
      or_private.owns_training_catalog(e.coach_id) or exists (
        select 1 from public.coach_trainees r where r.coach_id = e.coach_id and r.trainee_id = auth.uid()
          and r.active and or_private.relationship_can_mention_exercise(r.id, e.id)
      )
    )
  )
$$;
create function or_private.can_read_program_version(p_program_id uuid, p_version integer) returns boolean
language sql stable security definer set search_path = '' as $$
  select or_private.has_live_session() and exists (
    select 1 from public.programs p where p.id = p_program_id and (
      or_private.owns_training_catalog(p.coach_id) or exists (
        select 1 from public.program_assignments a
        where a.program_id = p.id and a.program_version = p_version and or_private.is_relationship_trainee(a.relationship_id)
      )
    )
  )
$$;
create function or_private.can_read_training_video(p_exercise_id uuid, p_reviewed_at timestamptz, p_withdrawn_at timestamptz)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.exercises e where e.id = p_exercise_id and (
      or_private.owns_training_catalog(e.coach_id)
      or (p_reviewed_at is not null and p_withdrawn_at is null and or_private.can_read_exercise(e.id))
    )
  )
$$;
create function or_private.can_read_workout_session(p_session_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workout_sessions s
    where s.id = p_session_id and or_private.can_access(s.relationship_id)
  )
$$;

revoke all on function or_private.owns_training_catalog(uuid),
  or_private.relationship_can_mention_exercise(uuid,uuid), or_private.can_read_exercise(uuid),
  or_private.can_read_program_version(uuid,integer), or_private.can_read_training_video(uuid,timestamptz,timestamptz),
  or_private.can_read_workout_session(uuid) from public, anon, authenticated;
grant execute on function or_private.owns_training_catalog(uuid),
  or_private.relationship_can_mention_exercise(uuid,uuid), or_private.can_read_exercise(uuid),
  or_private.can_read_program_version(uuid,integer), or_private.can_read_training_video(uuid,timestamptz,timestamptz),
  or_private.can_read_workout_session(uuid) to authenticated;

alter table public.exercises enable row level security;
alter table public.exercise_alternatives enable row level security;
alter table public.exercise_videos enable row level security;
alter table public.programs enable row level security;
alter table public.program_versions enable row level security;
alter table public.program_assignments enable row level security;
alter table public.trainee_bonuses enable row level security;
alter table public.calendar_workouts enable row level security;
alter table public.workout_sessions enable row level security;
alter table public.workout_items enable row level security;
alter table public.workout_sets enable row level security;

revoke all on public.exercises, public.exercise_alternatives, public.exercise_videos, public.programs,
  public.program_versions, public.program_assignments, public.trainee_bonuses, public.calendar_workouts,
  public.workout_sessions, public.workout_items, public.workout_sets from public, anon, authenticated;
grant select on public.exercises, public.exercise_alternatives, public.exercise_videos, public.programs,
  public.program_versions, public.program_assignments, public.trainee_bonuses, public.calendar_workouts,
  public.workout_sessions, public.workout_items, public.workout_sets to authenticated;

create policy exercise_read on public.exercises for select to authenticated
using (or_private.can_read_exercise(id));
create policy alternatives_read on public.exercise_alternatives for select to authenticated
using (or_private.can_read_exercise(exercise_id) and or_private.can_read_exercise(alternative_id));
create policy video_read on public.exercise_videos for select to authenticated
using (or_private.can_read_training_video(exercise_id, reviewed_at, withdrawn_at));
create policy programs_read on public.programs for select to authenticated
using (or_private.owns_training_catalog(coach_id));
create policy program_versions_read on public.program_versions for select to authenticated
using (or_private.can_read_program_version(program_id, version));
create policy program_assignments_read on public.program_assignments for select to authenticated
using (or_private.can_access(relationship_id));
create policy trainee_bonuses_read on public.trainee_bonuses for select to authenticated
using (or_private.can_access(relationship_id) and or_private.can_read_exercise(exercise_id));
create policy calendar_read on public.calendar_workouts for select to authenticated
using (or_private.can_access(relationship_id));
create policy workout_sessions_read on public.workout_sessions for select to authenticated
using (or_private.can_access(relationship_id));
create policy workout_items_read on public.workout_items for select to authenticated
using (or_private.can_read_workout_session(session_id));
create policy workout_sets_read on public.workout_sets for select to authenticated
using (or_private.can_read_workout_session(session_id));

create function or_private.save_exercise_v1(p_id uuid, p_name text, p_category text, p_equipment text[], p_instructions text, p_notes text)
returns public.exercises language plpgsql security definer set search_path = '' as $$
declare
  v_exercise public.exercises;
begin
  if not or_private.owns_training_catalog(auth.uid()) then
    raise exception using errcode = 'PT403', message = 'coach_required';
  end if;
  if p_id is null or p_equipment is null or cardinality(p_equipment) > 30
      or exists (select 1 from unnest(p_equipment) e where e is null or char_length(btrim(e)) not between 1 and 100) then
    raise exception using errcode = 'PT422', message = 'invalid_exercise_equipment_or_id';
  end if;
  insert into public.exercises(id, coach_id, name, category, equipment, instructions, notes)
  values (p_id, auth.uid(), btrim(p_name), btrim(p_category), p_equipment, p_instructions, p_notes)
  on conflict (id) do update set name = excluded.name, category = excluded.category,
    equipment = excluded.equipment, instructions = excluded.instructions, notes = excluded.notes, updated_at = now()
  where public.exercises.coach_id = auth.uid()
  returning * into v_exercise;
  if not found then
    raise exception using errcode = 'PT404', message = 'exercise_not_found';
  end if;
  return v_exercise;
end;
$$;

create function or_private.set_exercise_archived_v1(p_id uuid, p_archived boolean)
returns public.exercises language plpgsql security definer set search_path = '' as $$
declare
  v_exercise public.exercises;
begin
  if not or_private.owns_training_catalog(auth.uid()) then
    raise exception using errcode = 'PT403', message = 'coach_required';
  end if;
  if p_archived is null then
    raise exception using errcode = 'PT422', message = 'invalid_archive_state';
  end if;
  update public.exercises set archived_at = case when p_archived then coalesce(archived_at, now()) end,
    updated_at = now()
  where id = p_id and coach_id = auth.uid()
  returning * into v_exercise;
  if not found then
    raise exception using errcode = 'PT404', message = 'exercise_not_found';
  end if;
  return v_exercise;
end;
$$;

create function or_private.set_exercise_alternative_v1(p_exercise_id uuid, p_alternative_id uuid, p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not or_private.owns_training_catalog(auth.uid()) then
    raise exception using errcode = 'PT403', message = 'coach_required';
  end if;
  if p_enabled is null or p_exercise_id is not distinct from p_alternative_id then
    raise exception using errcode = 'PT422', message = 'invalid_alternative';
  end if;
  if not exists (select 1 from public.exercises where id = p_exercise_id and coach_id = auth.uid())
    or not exists (select 1 from public.exercises where id = p_alternative_id and coach_id = auth.uid()
      and (archived_at is null or not p_enabled)) then
    raise exception using errcode = 'PT404', message = 'exercise_not_found';
  end if;
  if p_enabled then
    insert into public.exercise_alternatives(exercise_id, alternative_id)
      values (p_exercise_id, p_alternative_id) on conflict do nothing;
  else
    delete from public.exercise_alternatives where exercise_id = p_exercise_id and alternative_id = p_alternative_id;
  end if;
end;
$$;

create function or_private.add_exercise_video_v1(p_exercise_id uuid, p_id uuid, p_url text, p_origin text, p_persona text)
returns public.exercise_videos language plpgsql security definer set search_path = '' as $$
declare
  v_video public.exercise_videos;
begin
  if not or_private.owns_training_catalog(auth.uid()) or not exists (
    select 1 from public.exercises where id = p_exercise_id and coach_id = auth.uid()
  ) then
    raise exception using errcode = 'PT404', message = 'exercise_not_found';
  end if;
  insert into public.exercise_videos(id, exercise_id, url, origin, persona)
  values (p_id, p_exercise_id, p_url, p_origin, p_persona)
  on conflict (id) do nothing returning * into v_video;
  if not found then
    select * into v_video from public.exercise_videos where id = p_id and exercise_id = p_exercise_id
      and url = p_url and origin = p_origin and persona = p_persona;
    if not found then
      raise exception using errcode = 'PT409', message = 'video_id_conflict';
    end if;
  end if;
  return v_video;
end;
$$;

create function or_private.approve_exercise_video_v1(p_id uuid, p_approved boolean)
returns public.exercise_videos language plpgsql security definer set search_path = '' as $$
declare
  v_video public.exercise_videos;
begin
  if not or_private.owns_training_catalog(auth.uid()) then
    raise exception using errcode = 'PT403', message = 'coach_required';
  end if;
  if p_approved is null then
    raise exception using errcode = 'PT422', message = 'invalid_video_review';
  end if;
  update public.exercise_videos v set
    reviewed_at = case when p_approved then coalesce(v.reviewed_at, now()) else v.reviewed_at end,
    reviewed_by = case when p_approved then auth.uid() else v.reviewed_by end,
    withdrawn_at = case when p_approved then null else coalesce(v.withdrawn_at, now()) end
  from public.exercises e
  where v.id = p_id and v.exercise_id = e.id and e.coach_id = auth.uid()
  returning v.* into v_video;
  if not found then
    raise exception using errcode = 'PT404', message = 'video_not_found';
  end if;
  perform or_private.audit(case when p_approved then 'exercise_video_approved' else 'exercise_video_withdrawn' end, null, v_video.id);
  return v_video;
end;
$$;

-- Fixed structural limits bound request work, preserve typed exercise prescriptions,
-- and keep rest data available without assuming a timer UI.
create function or_private.validate_set_prescription(p_sets jsonb) returns void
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
        or v_set - array['reps','rest_seconds','rpe','rir','notes'] <> '{}'::jsonb
        or jsonb_typeof(v_set -> 'reps') is distinct from 'number'
        or (v_set ->> 'reps') !~ '^[0-9]{1,4}$'
        or (v_set ->> 'reps')::numeric not between 1 and 1000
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
revoke all on function or_private.validate_set_prescription(jsonb) from public, anon, authenticated;

create function or_private.set_trainee_bonus_v1(p_relationship_id uuid, p_exercise_id uuid, p_prescription jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not or_private.is_relationship_coach(p_relationship_id) then
    raise exception using errcode = 'PT404', message = 'relationship_not_found';
  end if;
  if p_prescription is null then
    delete from public.trainee_bonuses where relationship_id = p_relationship_id and exercise_id = p_exercise_id;
    return;
  end if;
  if pg_column_size(p_prescription) > 65536 then
    raise exception using errcode = 'PT422', message = 'invalid_prescription_size';
  end if;
  if not exists (select 1 from public.exercises where id = p_exercise_id and coach_id = auth.uid() and archived_at is null) then
    raise exception using errcode = 'PT404', message = 'exercise_not_found';
  end if;
  perform or_private.validate_set_prescription(p_prescription);
  insert into public.trainee_bonuses(relationship_id, exercise_id, prescription)
  values (p_relationship_id, p_exercise_id, p_prescription)
  on conflict (relationship_id, exercise_id) do update set prescription = excluded.prescription;
end;
$$;

create function or_private.snapshot_program_recipe(p_workouts jsonb, p_coach_id uuid) returns jsonb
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
        or v_workout - array['key','name','classification','groups'] <> '{}'::jsonb
        or jsonb_typeof(v_workout -> 'key') is distinct from 'string'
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
    v_keys := array_append(v_keys, v_key);
    v_groups := '[]';
    v_total_sets := 0;
    for v_group in select value from jsonb_array_elements(v_workout -> 'groups') loop
      v_group_type := v_group ->> 'type';
      if jsonb_typeof(v_group) is distinct from 'object'
          or v_group - array['type','exercises'] <> '{}'::jsonb
          or coalesce(v_group_type,'') not in ('regular','superset','drop_set','giant_set')
          or jsonb_typeof(v_group -> 'exercises') is distinct from 'array' then
        raise exception using errcode = 'PT422', message = 'invalid_program_group';
      end if;
      v_count := jsonb_array_length(v_group -> 'exercises');
      if (v_group_type in ('regular','drop_set') and v_count <> 1)
        or (v_group_type = 'superset' and v_count <> 2)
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
        where id = (v_item ->> 'exercise_id')::uuid and coach_id = p_coach_id and archived_at is null;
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
    v_workouts := v_workouts || jsonb_build_array(jsonb_build_object(
      'key', v_key, 'name', btrim(v_workout ->> 'name'), 'classification', v_workout ->> 'classification', 'groups', v_groups
    ));
  end loop;
  return v_workouts;
end;
$$;
revoke all on function or_private.snapshot_program_recipe(jsonb,uuid) from public, anon, authenticated;

create function or_private.insert_program_version(p_id uuid, p_version integer, p_name text, p_workouts jsonb)
returns public.program_versions language plpgsql set search_path = '' as $$
declare
  v_result public.program_versions;
begin
  insert into public.program_versions(program_id, version, name, workouts)
  values (p_id, p_version, btrim(p_name), p_workouts)
  returning * into v_result;
  insert into or_private.program_version_exercises(program_id, version, exercise_id)
  select distinct p_id, p_version, (item.value ->> 'exercise_id')::uuid
  from jsonb_array_elements(p_workouts) w(value)
  cross join lateral jsonb_array_elements(w.value -> 'groups') g(value)
  cross join lateral jsonb_array_elements(g.value -> 'exercises') item(value);
  return v_result;
end;
$$;
revoke all on function or_private.insert_program_version(uuid,integer,text,jsonb) from public, anon, authenticated;

create function or_private.publish_program_v1(p_id uuid, p_name text, p_expected_version integer, p_workouts jsonb)
returns public.program_versions language plpgsql security definer set search_path = '' as $$
declare
  v_result public.programs;
  v_workouts jsonb;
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
  v_workouts := or_private.snapshot_program_recipe(p_workouts, auth.uid());
  perform or_private.audit('program_published', null, p_id);
  return or_private.insert_program_version(p_id, v_result.latest_version, v_result.name, v_workouts);
end;
$$;

create function or_private.clone_program_v1(p_source_id uuid, p_source_version integer, p_id uuid, p_name text)
returns public.program_versions language plpgsql security definer set search_path = '' as $$
declare
  v_source jsonb;
begin
  if not or_private.owns_training_catalog(auth.uid()) then
    raise exception using errcode = 'PT403', message = 'coach_required';
  end if;
  select v.workouts into v_source from public.program_versions v join public.programs p on p.id = v.program_id
  where p.id = p_source_id and p.coach_id = auth.uid() and v.version = p_source_version;
  if not found then
    raise exception using errcode = 'PT404', message = 'program_not_found';
  end if;
  insert into public.programs(id, coach_id, name, latest_version)
  values (p_id, auth.uid(), btrim(p_name), 1) on conflict (id) do nothing;
  if not found then
    raise exception using errcode = 'PT409', message = 'program_id_conflict';
  end if;
  return or_private.insert_program_version(p_id, 1, p_name, v_source);
end;
$$;

create function or_private.assign_program_v1(p_id uuid, p_relationship_id uuid, p_program_id uuid, p_program_version integer)
returns public.program_assignments language plpgsql security definer set search_path = '' as $$
declare
  v_assignment public.program_assignments;
begin
  if not or_private.is_relationship_coach(p_relationship_id) then
    raise exception using errcode = 'PT404', message = 'relationship_not_found';
  end if;
  if not exists (
    select 1 from public.program_versions v join public.programs p on p.id = v.program_id
    where p.id = p_program_id and p.coach_id = auth.uid() and v.version = p_program_version
  ) then
    raise exception using errcode = 'PT404', message = 'program_not_found';
  end if;
  insert into public.program_assignments(id, relationship_id, program_id, program_version)
  values (p_id, p_relationship_id, p_program_id, p_program_version)
  on conflict (id) do nothing returning * into v_assignment;
  if not found then
    select * into v_assignment from public.program_assignments
    where id = p_id and relationship_id = p_relationship_id and program_id = p_program_id and program_version = p_program_version;
    if not found then
      raise exception using errcode = 'PT409', message = 'assignment_id_conflict';
    end if;
  end if;
  perform or_private.audit('program_assigned', p_relationship_id, p_id);
  return v_assignment;
end;
$$;

create function or_private.end_program_assignment_v1(p_id uuid)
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
  update public.calendar_workouts set state = 'cancelled', revision = revision + 1
  where assignment_id = p_id and state = 'planned';
  perform or_private.audit('program_assignment_ended', v_assignment.relationship_id, p_id);
  return v_assignment;
end;
$$;

create function or_private.schedule_workout_v1(p_id uuid, p_assignment_id uuid, p_workout_key text,
  p_scheduled_at timestamptz, p_time_zone text)
returns public.calendar_workouts language plpgsql security definer set search_path = '' as $$
declare
  v_assignment public.program_assignments;
  v_calendar public.calendar_workouts;
begin
  select * into v_assignment from public.program_assignments
  where id = p_assignment_id and or_private.is_relationship_coach(relationship_id)
  for share;
  if not found then
    raise exception using errcode = 'PT404', message = 'assignment_not_found';
  end if;
  select * into v_calendar from public.calendar_workouts
  where id = p_id and assignment_id = p_assignment_id and workout_key = p_workout_key
    and scheduled_at = p_scheduled_at and time_zone = p_time_zone;
  if found then
    return v_calendar;
  end if;
  if v_assignment.ended_at is not null then
    raise exception using errcode = 'PT409', message = 'assignment_ended';
  end if;
  if p_scheduled_at is null or not isfinite(p_scheduled_at) or p_scheduled_at < now()
    or not exists (select 1 from pg_catalog.pg_timezone_names where name = p_time_zone) then
    raise exception using errcode = 'PT422', message = 'invalid_workout_schedule';
  end if;
  if not exists (
    select 1 from public.program_versions v cross join lateral jsonb_array_elements(v.workouts) w(value)
    where v.program_id = v_assignment.program_id and v.version = v_assignment.program_version
      and w.value ->> 'key' = p_workout_key
  ) then
    raise exception using errcode = 'PT404', message = 'program_workout_not_found';
  end if;
  insert into public.calendar_workouts(id, relationship_id, assignment_id, workout_key, scheduled_at, time_zone)
  values (p_id, v_assignment.relationship_id, p_assignment_id, p_workout_key, p_scheduled_at, p_time_zone)
  on conflict (id) do nothing returning * into v_calendar;
  if not found then
    select * into v_calendar from public.calendar_workouts
    where id = p_id and assignment_id = p_assignment_id and workout_key = p_workout_key
      and scheduled_at = p_scheduled_at and time_zone = p_time_zone;
    if not found then
      raise exception using errcode = 'PT409', message = 'calendar_id_conflict';
    end if;
  end if;
  return v_calendar;
end;
$$;

create function or_private.move_workout_v1(p_id uuid, p_expected_revision bigint, p_scheduled_at timestamptz)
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
  perform or_private.require_reschedule_notice(v_calendar.relationship_id, v_calendar.scheduled_at);
  update public.calendar_workouts set scheduled_at = p_scheduled_at, revision = revision + 1
  where id = p_id returning * into v_calendar;
  perform or_private.audit('workout_rescheduled', v_calendar.relationship_id, p_id);
  return v_calendar;
end;
$$;

create function or_private.cancel_workout_v1(p_id uuid, p_expected_revision bigint)
returns public.calendar_workouts language plpgsql security definer set search_path = '' as $$
declare
  v_calendar public.calendar_workouts;
begin
  select * into v_calendar from public.calendar_workouts
  where id = p_id and or_private.is_relationship_coach(relationship_id) for update;
  if not found then
    raise exception using errcode = 'PT404', message = 'calendar_workout_not_found';
  end if;
  if v_calendar.state = 'cancelled' then
    return v_calendar;
  end if;
  if v_calendar.revision is distinct from p_expected_revision or v_calendar.state <> 'planned' then
    raise exception using errcode = 'PT409', message = 'calendar_revision_or_state_conflict';
  end if;
  update public.calendar_workouts set state = 'cancelled', revision = revision + 1
  where id = p_id returning * into v_calendar;
  return v_calendar;
end;
$$;

create function or_private.materialize_workout_item(
  p_session_id uuid, p_item_id uuid, p_group_order integer, p_exercise_order integer, p_group_type text,
  p_kind text, p_exercise_id uuid, p_display_name text, p_instructions text, p_sets jsonb
) returns void language plpgsql set search_path = '' as $$
begin
  insert into public.workout_items(id, session_id, group_order, exercise_order, group_type, kind,
    prescribed_exercise_id, prescribed_display_name, prescribed_instructions, exercise_id, display_name, instructions)
  values (p_item_id, p_session_id, p_group_order, p_exercise_order, p_group_type, p_kind,
    p_exercise_id, p_display_name, p_instructions, p_exercise_id, p_display_name, p_instructions);
  insert into public.workout_sets(session_id, item_id, ordinal, prescribed_reps, rest_seconds, rpe, rir, notes)
  select p_session_id, p_item_id, s.ord, (s.value ->> 'reps')::integer, (s.value ->> 'rest_seconds')::integer,
    (s.value ->> 'rpe')::numeric, (s.value ->> 'rir')::integer, s.value ->> 'notes'
  from jsonb_array_elements(p_sets) with ordinality s(value, ord);
end;
$$;
revoke all on function or_private.materialize_workout_item(uuid,uuid,integer,integer,text,text,uuid,text,text,jsonb)
  from public, anon, authenticated;

create function or_private.open_workout_v1(p_calendar_workout_id uuid)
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
  if v_calendar.state <> 'planned' then
    raise exception using errcode = 'PT409', message = 'calendar_workout_not_planned';
  end if;
  if v_assignment.ended_at is not null then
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

-- All sets in the most recent finished session with actual results for an exercise.
create function or_private.previous_exercise_sets(p_relationship_id uuid, p_exercise_id uuid, p_before timestamptz)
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
        where i.session_id = s.id and i.exercise_id = p_exercise_id and p.completed
      )
    order by s.finished_at desc, s.id desc limit 1
  )
  select s.id, s.finished_at, i.group_order, i.exercise_order, p.ordinal, p.weight_kg, p.reps
  from previous s
  join public.workout_items i on i.session_id = s.id and i.exercise_id = p_exercise_id
  join public.workout_sets p on p.session_id = i.session_id and p.item_id = i.id
  where p.completed
  order by i.group_order, i.exercise_order, p.ordinal
$$;
revoke all on function or_private.previous_exercise_sets(uuid,uuid,timestamptz) from public, anon, authenticated;

create function or_private.prior_exercise_performance_v1(p_session_id uuid, p_item_id uuid)
returns table (past_session_id uuid, past_at timestamptz, item_order integer, exercise_order integer,
  set_ordinal integer, weight_kg numeric, reps integer)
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
  return query select * from or_private.previous_exercise_sets(v_session.relationship_id, v_exercise_id, v_session.started_at);
end;
$$;

create function or_private.workout_progress_v1(p_relationship_id uuid, p_exercise_id uuid, p_from timestamptz, p_until timestamptz)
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
    select s.id, s.finished_at, s.state, count(*), sum(p.reps), max(p.weight_kg), sum(p.weight_kg * p.reps)
    from public.workout_sessions s
    join public.workout_items i on i.session_id = s.id and i.exercise_id = p_exercise_id
    join public.workout_sets p on p.session_id = i.session_id and p.item_id = i.id and p.completed
    where s.relationship_id = p_relationship_id and s.finished_at >= p_from and s.finished_at < p_until
    group by s.id order by s.finished_at, s.id;
end;
$$;

create function or_private.training_command_uuid(p_value jsonb) returns uuid
language plpgsql immutable set search_path = '' as $$
declare
  v_value text := p_value #>> '{}';
begin
  if jsonb_typeof(p_value) is distinct from 'string'
    or v_value !~ '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$' then
    raise exception using errcode = 'PT422', message = 'invalid_workout_command_id';
  end if;
  return v_value::uuid;
end;
$$;
revoke all on function or_private.training_command_uuid(jsonb) from public, anon, authenticated;

create function or_private.log_workout_set(p_session public.workout_sessions, p_command jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_item public.workout_items;
  v_set public.workout_sets;
  v_prior record;
  v_ordinal integer;
  v_weight numeric;
  v_reps integer;
  v_completed boolean;
begin
  if p_command - array['type','item_id','ordinal','completed','weight_kg','reps'] <> '{}'::jsonb
    or jsonb_typeof(p_command -> 'ordinal') is distinct from 'number'
    or (p_command ->> 'ordinal') !~ '^[0-9]{1,2}$'
    or (p_command ? 'completed' and jsonb_typeof(p_command -> 'completed') is distinct from 'boolean')
    or (p_command ? 'weight_kg' and jsonb_typeof(p_command -> 'weight_kg') not in ('number','null'))
    or (p_command ? 'reps' and (
      jsonb_typeof(p_command -> 'reps') not in ('number','null')
      or (jsonb_typeof(p_command -> 'reps') = 'number' and (p_command ->> 'reps') !~ '^[0-9]{1,4}$')
    ))
    or not (p_command ?| array['completed','weight_kg','reps']) then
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
  if v_completed and not v_set.completed and (v_weight is null or v_reps is null) then
    select * into v_prior from or_private.previous_exercise_sets(p_session.relationship_id, v_item.exercise_id, p_session.started_at)
    where set_ordinal = v_ordinal order by item_order, exercise_order limit 1;
    if not v_set.weight_entered then
      v_weight := v_prior.weight_kg;
    end if;
    v_reps := coalesce(v_reps, v_prior.reps, v_set.prescribed_reps);
  end if;
  if p_command ? 'weight_kg' then
    v_weight := (p_command ->> 'weight_kg')::numeric;
  end if;
  if p_command ? 'reps' then
    v_reps := (p_command ->> 'reps')::integer;
  end if;
  if v_weight not between 0 and 2000 or v_reps not between 0 and 1000 or (v_completed and v_reps is null) then
    raise exception using errcode = 'PT422', message = 'invalid_workout_set_result';
  end if;
  update public.workout_sets set weight_kg = v_weight, weight_entered = weight_entered or p_command ? 'weight_kg' or v_completed,
    reps = v_reps, completed = v_completed, updated_at = clock_timestamp()
  where session_id = p_session.id and item_id = v_item.id and ordinal = v_ordinal;
  return v_item.id;
end;
$$;
revoke all on function or_private.log_workout_set(public.workout_sessions,jsonb) from public, anon, authenticated;

create function or_private.swap_workout_exercise(p_session_id uuid, p_command jsonb) returns uuid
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
    and (completed or weight_entered or reps is not null)) then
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
revoke all on function or_private.swap_workout_exercise(uuid,jsonb) from public, anon, authenticated;

create function or_private.add_workout_bonus(p_session public.workout_sessions, p_command jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_bonus record;
  v_item_id uuid;
  v_exercise_id uuid;
  v_group_order integer;
  v_bonus_count bigint;
begin
  if p_command - array['type','item_id','exercise_id'] <> '{}'::jsonb then
    raise exception using errcode = 'PT422', message = 'invalid_workout_bonus_command';
  end if;
  v_item_id := or_private.training_command_uuid(p_command -> 'item_id');
  v_exercise_id := or_private.training_command_uuid(p_command -> 'exercise_id');
  select e.id, e.name, e.instructions, b.prescription into v_bonus
  from public.trainee_bonuses b join public.exercises e on e.id = b.exercise_id
  where b.relationship_id = p_session.relationship_id and e.id = v_exercise_id and e.archived_at is null;
  if not found then
    raise exception using errcode = 'PT404', message = 'workout_bonus_not_found';
  end if;
  if exists (select 1 from public.workout_items where session_id = p_session.id
      and (id = v_item_id or (kind = 'bonus' and exercise_id = v_exercise_id))) then
    raise exception using errcode = 'PT409', message = 'workout_bonus_already_added';
  end if;
  select coalesce(max(group_order), 0) + 1, count(*) filter (where kind = 'bonus')
    into v_group_order, v_bonus_count
  from public.workout_items where session_id = p_session.id;
  if v_bonus_count >= 20 then
    raise exception using errcode = 'PT422', message = 'workout_bonus_limit';
  end if;
  perform or_private.materialize_workout_item(p_session.id, v_item_id, v_group_order, 1, 'regular',
    'bonus', v_bonus.id, v_bonus.name, v_bonus.instructions, v_bonus.prescription);
  return v_item_id;
end;
$$;
revoke all on function or_private.add_workout_bonus(public.workout_sessions,jsonb) from public, anon, authenticated;

create function or_private.finish_workout(p_session public.workout_sessions, p_command jsonb) returns text
language plpgsql set search_path = '' as $$
declare
  v_state text := p_command ->> 'outcome';
  v_coach_id uuid;
begin
  if p_command - array['type','outcome'] <> '{}'::jsonb or coalesce(v_state,'') not in ('partial','completed') then
    raise exception using errcode = 'PT422', message = 'invalid_workout_outcome';
  end if;
  if v_state = 'completed' and exists (
    select 1 from public.workout_items i join public.workout_sets s on s.session_id = i.session_id and s.item_id = i.id
    where i.session_id = p_session.id and i.kind = 'prescribed' and not s.completed
  ) then
    raise exception using errcode = 'PT409', message = 'prescribed_sets_incomplete';
  end if;
  update public.calendar_workouts set state = v_state, revision = revision + 1
  where id = p_session.calendar_workout_id;
  if v_state = 'completed' then
    perform or_private.use_membership_session(p_session.relationship_id, p_session.calendar_workout_id);
  end if;
  select coach_id into strict v_coach_id from public.coach_trainees where id = p_session.relationship_id;
  perform or_private.notify(v_coach_id, p_session.relationship_id,
    case when v_state = 'completed' then 'workout_completed' else 'workout_partial' end, p_session.id::text, 'normal');
  return v_state;
end;
$$;
revoke all on function or_private.finish_workout(public.workout_sessions,jsonb) from public, anon, authenticated;

-- Each offline mutation runs in its own transaction. Retries replay an immutable receipt.
-- An out-of-order operation fails with PT409 so unacknowledged changes can be reconciled.
create function or_private.sync_workout_v1(p_session_id uuid, p_operation_id uuid, p_base_revision bigint, p_command jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_session public.workout_sessions;
  v_existing or_private.workout_receipts;
  v_receipt jsonb;
  v_item_id uuid;
  v_state text;
begin
  if p_operation_id is null or p_base_revision is null or p_base_revision < 0
      or jsonb_typeof(p_command) is distinct from 'object' or pg_column_size(p_command) > 8192 then
    raise exception using errcode = 'PT422', message = 'invalid_workout_command';
  end if;
  select * into v_session from public.workout_sessions
  where id = p_session_id and or_private.is_relationship_trainee(relationship_id)
  for update;
  if not found then
    raise exception using errcode = 'PT404', message = 'workout_session_not_found';
  end if;
  select * into v_existing from or_private.workout_receipts where session_id = p_session_id and operation_id = p_operation_id;
  if found then
    if v_existing.base_revision <> p_base_revision or v_existing.command <> p_command then
      raise exception using errcode = 'PT409', message = 'idempotency_conflict';
    end if;
    return v_existing.receipt;
  end if;
  if v_session.revision <> p_base_revision then
    raise exception using errcode = 'PT409', message = 'workout_revision_conflict';
  end if;
  if v_session.state <> 'active' then
    raise exception using errcode = 'PT409', message = 'workout_already_finished';
  end if;
  if v_session.revision >= 10000 and p_command ->> 'type' is distinct from 'finish' then
    raise exception using errcode = 'PT422', message = 'workout_operation_limit';
  end if;

  perform or_private.consume_rate('workout_sync', 300);
  v_state := v_session.state;
  case p_command ->> 'type'
    when 'set' then v_item_id := or_private.log_workout_set(v_session, p_command);
    when 'swap' then v_item_id := or_private.swap_workout_exercise(p_session_id, p_command);
    when 'bonus' then v_item_id := or_private.add_workout_bonus(v_session, p_command);
    when 'finish' then v_state := or_private.finish_workout(v_session, p_command);
    else raise exception using errcode = 'PT422', message = 'invalid_workout_command_type';
  end case;
  update public.workout_sessions
  set revision = revision + 1, state = v_state,
    finished_at = case when v_state <> 'active' then clock_timestamp() end
  where id = p_session_id returning * into v_session;
  v_receipt := jsonb_strip_nulls(jsonb_build_object('operation_id', p_operation_id, 'session_id', p_session_id,
    'revision', v_session.revision, 'state', v_session.state, 'item_id', v_item_id));
  insert into or_private.workout_receipts(session_id, operation_id, base_revision, command, receipt)
  values (p_session_id, p_operation_id, p_base_revision, p_command, v_receipt);
  return v_receipt;
end;
$$;

-- Data API entry points run as invoker. Privileged implementations stay out of exposed schemas.

create function public.save_exercise_v1(p_id uuid, p_name text, p_category text, p_equipment text[], p_instructions text, p_notes text)
returns public.exercises language sql set search_path = '' as $$
  select or_private.save_exercise_v1(p_id, p_name, p_category, p_equipment, p_instructions, p_notes)
$$;
revoke all on function public.save_exercise_v1(uuid,text,text,text[],text,text), or_private.save_exercise_v1(uuid,text,text,text[],text,text)
  from public, anon, authenticated;
grant execute on function public.save_exercise_v1(uuid,text,text,text[],text,text), or_private.save_exercise_v1(uuid,text,text,text[],text,text)
  to authenticated;

create function public.set_exercise_archived_v1(p_id uuid, p_archived boolean)
returns public.exercises language sql set search_path = '' as $$
  select or_private.set_exercise_archived_v1(p_id, p_archived)
$$;
revoke all on function public.set_exercise_archived_v1(uuid,boolean), or_private.set_exercise_archived_v1(uuid,boolean)
  from public, anon, authenticated;
grant execute on function public.set_exercise_archived_v1(uuid,boolean), or_private.set_exercise_archived_v1(uuid,boolean)
  to authenticated;

create function public.set_exercise_alternative_v1(p_exercise_id uuid, p_alternative_id uuid, p_enabled boolean)
returns void language sql set search_path = '' as $$
  select or_private.set_exercise_alternative_v1(p_exercise_id, p_alternative_id, p_enabled)
$$;
revoke all on function public.set_exercise_alternative_v1(uuid,uuid,boolean), or_private.set_exercise_alternative_v1(uuid,uuid,boolean)
  from public, anon, authenticated;
grant execute on function public.set_exercise_alternative_v1(uuid,uuid,boolean), or_private.set_exercise_alternative_v1(uuid,uuid,boolean)
  to authenticated;

create function public.add_exercise_video_v1(p_exercise_id uuid, p_id uuid, p_url text, p_origin text, p_persona text)
returns public.exercise_videos language sql set search_path = '' as $$
  select or_private.add_exercise_video_v1(p_exercise_id, p_id, p_url, p_origin, p_persona)
$$;
revoke all on function public.add_exercise_video_v1(uuid,uuid,text,text,text), or_private.add_exercise_video_v1(uuid,uuid,text,text,text)
  from public, anon, authenticated;
grant execute on function public.add_exercise_video_v1(uuid,uuid,text,text,text), or_private.add_exercise_video_v1(uuid,uuid,text,text,text)
  to authenticated;

create function public.approve_exercise_video_v1(p_id uuid, p_approved boolean)
returns public.exercise_videos language sql set search_path = '' as $$
  select or_private.approve_exercise_video_v1(p_id, p_approved)
$$;
revoke all on function public.approve_exercise_video_v1(uuid,boolean), or_private.approve_exercise_video_v1(uuid,boolean)
  from public, anon, authenticated;
grant execute on function public.approve_exercise_video_v1(uuid,boolean), or_private.approve_exercise_video_v1(uuid,boolean)
  to authenticated;

create function public.set_trainee_bonus_v1(p_relationship_id uuid, p_exercise_id uuid, p_prescription jsonb)
returns void language sql set search_path = '' as $$
  select or_private.set_trainee_bonus_v1(p_relationship_id, p_exercise_id, p_prescription)
$$;
revoke all on function public.set_trainee_bonus_v1(uuid,uuid,jsonb), or_private.set_trainee_bonus_v1(uuid,uuid,jsonb)
  from public, anon, authenticated;
grant execute on function public.set_trainee_bonus_v1(uuid,uuid,jsonb), or_private.set_trainee_bonus_v1(uuid,uuid,jsonb)
  to authenticated;

create function public.publish_program_v1(p_id uuid, p_name text, p_expected_version integer, p_workouts jsonb)
returns public.program_versions language sql set search_path = '' as $$
  select or_private.publish_program_v1(p_id, p_name, p_expected_version, p_workouts)
$$;
revoke all on function public.publish_program_v1(uuid,text,integer,jsonb), or_private.publish_program_v1(uuid,text,integer,jsonb)
  from public, anon, authenticated;
grant execute on function public.publish_program_v1(uuid,text,integer,jsonb), or_private.publish_program_v1(uuid,text,integer,jsonb)
  to authenticated;

create function public.clone_program_v1(p_source_id uuid, p_source_version integer, p_id uuid, p_name text)
returns public.program_versions language sql set search_path = '' as $$
  select or_private.clone_program_v1(p_source_id, p_source_version, p_id, p_name)
$$;
revoke all on function public.clone_program_v1(uuid,integer,uuid,text), or_private.clone_program_v1(uuid,integer,uuid,text)
  from public, anon, authenticated;
grant execute on function public.clone_program_v1(uuid,integer,uuid,text), or_private.clone_program_v1(uuid,integer,uuid,text)
  to authenticated;

create function public.assign_program_v1(p_id uuid, p_relationship_id uuid, p_program_id uuid, p_program_version integer)
returns public.program_assignments language sql set search_path = '' as $$
  select or_private.assign_program_v1(p_id, p_relationship_id, p_program_id, p_program_version)
$$;
revoke all on function public.assign_program_v1(uuid,uuid,uuid,integer), or_private.assign_program_v1(uuid,uuid,uuid,integer)
  from public, anon, authenticated;
grant execute on function public.assign_program_v1(uuid,uuid,uuid,integer), or_private.assign_program_v1(uuid,uuid,uuid,integer)
  to authenticated;

create function public.end_program_assignment_v1(p_id uuid)
returns public.program_assignments language sql set search_path = '' as $$
  select or_private.end_program_assignment_v1(p_id)
$$;
revoke all on function public.end_program_assignment_v1(uuid), or_private.end_program_assignment_v1(uuid)
  from public, anon, authenticated;
grant execute on function public.end_program_assignment_v1(uuid), or_private.end_program_assignment_v1(uuid)
  to authenticated;

create function public.schedule_workout_v1(p_id uuid, p_assignment_id uuid, p_workout_key text, p_scheduled_at timestamptz, p_time_zone text)
returns public.calendar_workouts language sql set search_path = '' as $$
  select or_private.schedule_workout_v1(p_id, p_assignment_id, p_workout_key, p_scheduled_at, p_time_zone)
$$;
revoke all on function public.schedule_workout_v1(uuid,uuid,text,timestamptz,text), or_private.schedule_workout_v1(uuid,uuid,text,timestamptz,text)
  from public, anon, authenticated;
grant execute on function public.schedule_workout_v1(uuid,uuid,text,timestamptz,text), or_private.schedule_workout_v1(uuid,uuid,text,timestamptz,text)
  to authenticated;

create function public.move_workout_v1(p_id uuid, p_expected_revision bigint, p_scheduled_at timestamptz)
returns public.calendar_workouts language sql set search_path = '' as $$
  select or_private.move_workout_v1(p_id, p_expected_revision, p_scheduled_at)
$$;
revoke all on function public.move_workout_v1(uuid,bigint,timestamptz), or_private.move_workout_v1(uuid,bigint,timestamptz)
  from public, anon, authenticated;
grant execute on function public.move_workout_v1(uuid,bigint,timestamptz), or_private.move_workout_v1(uuid,bigint,timestamptz)
  to authenticated;

create function public.cancel_workout_v1(p_id uuid, p_expected_revision bigint)
returns public.calendar_workouts language sql set search_path = '' as $$
  select or_private.cancel_workout_v1(p_id, p_expected_revision)
$$;
revoke all on function public.cancel_workout_v1(uuid,bigint), or_private.cancel_workout_v1(uuid,bigint)
  from public, anon, authenticated;
grant execute on function public.cancel_workout_v1(uuid,bigint), or_private.cancel_workout_v1(uuid,bigint)
  to authenticated;

create function public.open_workout_v1(p_calendar_workout_id uuid)
returns public.workout_sessions language sql set search_path = '' as $$
  select or_private.open_workout_v1(p_calendar_workout_id)
$$;
revoke all on function public.open_workout_v1(uuid), or_private.open_workout_v1(uuid)
  from public, anon, authenticated;
grant execute on function public.open_workout_v1(uuid), or_private.open_workout_v1(uuid)
  to authenticated;

create function public.prior_exercise_performance_v1(p_session_id uuid, p_item_id uuid)
returns table (past_session_id uuid, past_at timestamptz, item_order integer, exercise_order integer,
  set_ordinal integer, weight_kg numeric, reps integer) language sql stable set search_path = '' as $$
  select * from or_private.prior_exercise_performance_v1(p_session_id, p_item_id)
$$;
revoke all on function public.prior_exercise_performance_v1(uuid,uuid), or_private.prior_exercise_performance_v1(uuid,uuid)
  from public, anon, authenticated;
grant execute on function public.prior_exercise_performance_v1(uuid,uuid), or_private.prior_exercise_performance_v1(uuid,uuid)
  to authenticated;

create function public.workout_progress_v1(p_relationship_id uuid, p_exercise_id uuid, p_from timestamptz, p_until timestamptz)
returns table (session_id uuid, finished_at timestamptz, state text, completed_sets bigint, reps bigint,
  max_weight_kg numeric, external_load_kg numeric) language sql stable set search_path = '' as $$
  select * from or_private.workout_progress_v1(p_relationship_id, p_exercise_id, p_from, p_until)
$$;
revoke all on function public.workout_progress_v1(uuid,uuid,timestamptz,timestamptz), or_private.workout_progress_v1(uuid,uuid,timestamptz,timestamptz)
  from public, anon, authenticated;
grant execute on function public.workout_progress_v1(uuid,uuid,timestamptz,timestamptz), or_private.workout_progress_v1(uuid,uuid,timestamptz,timestamptz)
  to authenticated;

create function public.sync_workout_v1(p_session_id uuid, p_operation_id uuid, p_base_revision bigint, p_command jsonb)
returns jsonb language sql set search_path = '' as $$
  select or_private.sync_workout_v1(p_session_id, p_operation_id, p_base_revision, p_command)
$$;
revoke all on function public.sync_workout_v1(uuid,uuid,bigint,jsonb), or_private.sync_workout_v1(uuid,uuid,bigint,jsonb)
  from public, anon, authenticated;
grant execute on function public.sync_workout_v1(uuid,uuid,bigint,jsonb), or_private.sync_workout_v1(uuid,uuid,bigint,jsonb)
  to authenticated;
