-- R27, R30: a shared group slot with one private calendar entry per participant.
create table public.group_sessions (
  id uuid primary key,
  coach_id uuid not null references public.profiles(id),
  label text not null check (char_length(btrim(label)) between 1 and 160),
  scheduled_at timestamptz not null check (isfinite(scheduled_at)),
  time_zone text not null,
  state text not null default 'planned' check (state in ('planned','cancelled')),
  revision bigint not null default 0 check (revision >= 0),
  created_at timestamptz not null default now()
);
create index group_sessions_coach_schedule_idx on public.group_sessions(coach_id, scheduled_at);

create table public.group_session_participants (
  group_session_id uuid not null references public.group_sessions(id),
  relationship_id uuid not null references public.coach_trainees(id),
  calendar_workout_id uuid primary key,
  request_id uuid not null,
  enrolled_at timestamptz not null default now(),
  removed_at timestamptz,
  unique (group_session_id, request_id),
  foreign key (calendar_workout_id, relationship_id) references public.calendar_workouts(id, relationship_id)
);
create unique index group_session_participants_live_idx
  on public.group_session_participants(group_session_id, relationship_id) where removed_at is null;
create index group_session_participants_relationship_idx
  on public.group_session_participants(relationship_id, group_session_id);

alter table public.group_sessions enable row level security;
alter table public.group_session_participants enable row level security;
revoke all on public.group_sessions, public.group_session_participants from public, anon, authenticated;
grant select on public.group_sessions, public.group_session_participants to authenticated;

create function or_private.can_read_group_session(p_group_session_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select or_private.has_live_session() and exists (
    select 1 from public.group_sessions g where g.id = p_group_session_id and (
      or_private.owns_training_catalog(g.coach_id) or exists (
        select 1 from public.group_session_participants p
        where p.group_session_id = g.id and p.removed_at is null and or_private.is_relationship_trainee(p.relationship_id)
      )
    )
  )
$$;

create function or_private.owns_group_session(p_group_session_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select or_private.is_coach() and exists (
    select 1 from public.group_sessions g where g.id = p_group_session_id and g.coach_id = auth.uid()
  )
$$;
revoke all on function or_private.can_read_group_session(uuid), or_private.owns_group_session(uuid) from public, anon, authenticated;
grant execute on function or_private.can_read_group_session(uuid), or_private.owns_group_session(uuid) to authenticated;

create policy group_session_read on public.group_sessions for select to authenticated
using (or_private.can_read_group_session(id));
create policy group_participant_read on public.group_session_participants for select to authenticated
using (or_private.owns_group_session(group_session_id) or or_private.is_relationship_trainee(relationship_id));

create function or_private.lock_coach_group_session(p_group_session_id uuid) returns public.group_sessions
language plpgsql set search_path = '' as $$
declare
  v_group public.group_sessions;
begin
  if not or_private.is_coach() then
    raise exception using errcode = 'PT404', message = 'group_session_not_found';
  end if;
  select * into v_group from public.group_sessions
  where id = p_group_session_id and coach_id = auth.uid() for update;
  if not found then
    raise exception using errcode = 'PT404', message = 'group_session_not_found';
  end if;
  return v_group;
end;
$$;
revoke all on function or_private.lock_coach_group_session(uuid) from public, anon, authenticated;

create function or_private.create_group_session_v1(p_id uuid, p_label text, p_scheduled_at timestamptz, p_time_zone text)
returns public.group_sessions
language plpgsql security definer set search_path = '' as $$
declare
  v_group public.group_sessions;
begin
  if not or_private.is_coach() then
    raise exception using errcode = 'PT403', message = 'coach_required';
  end if;
  if p_id is null or p_label is null or char_length(btrim(p_label)) not between 1 and 160
      or p_scheduled_at is null or not isfinite(p_scheduled_at)
      or not exists (select 1 from pg_catalog.pg_timezone_names where name = p_time_zone) then
    raise exception using errcode = 'PT422', message = 'invalid_group_session';
  end if;
  select * into v_group from public.group_sessions
  where id = p_id and coach_id = auth.uid() and label = btrim(p_label)
    and scheduled_at = p_scheduled_at and time_zone = p_time_zone;
  if found then
    return v_group;
  end if;
  if p_scheduled_at < now() then
    raise exception using errcode = 'PT422', message = 'invalid_workout_schedule';
  end if;
  perform or_private.consume_rate('group_session_create', 30);
  insert into public.group_sessions(id, coach_id, label, scheduled_at, time_zone)
  values (p_id, auth.uid(), btrim(p_label), p_scheduled_at, p_time_zone)
  on conflict (id) do nothing returning * into v_group;
  if not found then
    select * into v_group from public.group_sessions
    where id = p_id and coach_id = auth.uid() and label = btrim(p_label)
      and scheduled_at = p_scheduled_at and time_zone = p_time_zone;
    if not found then
      raise exception using errcode = 'PT409', message = 'group_session_id_conflict';
    end if;
    return v_group;
  end if;
  perform or_private.audit('group_session_created', null, p_id);
  return v_group;
end;
$$;

create function or_private.group_membership_covers(p_relationship_id uuid, p_scheduled_at timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.relationship_id = p_relationship_id and m.status = 'active' and m.tier = 'group'
      and m.starts_on <= timezone('Asia/Jerusalem', p_scheduled_at)::date
      and m.ends_on > timezone('Asia/Jerusalem', p_scheduled_at)::date
      and not exists (
        select 1 from public.membership_freezes f where f.membership_id = m.id and f.cancelled_at is null
          and f.starts_on <= timezone('Asia/Jerusalem', p_scheduled_at)::date
          and f.ends_on > timezone('Asia/Jerusalem', p_scheduled_at)::date
      )
  )
$$;
revoke all on function or_private.group_membership_covers(uuid,timestamptz) from public, anon, authenticated;

create function or_private.enroll_group_session_v1(p_group_session_id uuid, p_assignment_id uuid, p_workout_key text, p_request_id uuid)
returns public.group_session_participants
language plpgsql security definer set search_path = '' as $$
declare
  v_group public.group_sessions;
  v_relationship_id uuid;
  v_participant public.group_session_participants;
  v_workout public.calendar_workouts;
begin
  v_group := or_private.lock_coach_group_session(p_group_session_id);
  if p_request_id is null then
    raise exception using errcode = 'PT422', message = 'group_enrollment_request_id_required';
  end if;
  select * into v_participant from public.group_session_participants
  where group_session_id = p_group_session_id and request_id = p_request_id;
  if found then
    if not exists (
      select 1 from public.calendar_workouts where id = v_participant.calendar_workout_id
        and assignment_id = p_assignment_id and workout_key = p_workout_key
    ) then
      raise exception using errcode = 'PT409', message = 'idempotency_conflict';
    end if;
    return v_participant;
  end if;
  if v_group.state <> 'planned' then
    raise exception using errcode = 'PT409', message = 'group_session_not_planned';
  end if;
  select relationship_id into v_relationship_id from public.program_assignments
  where id = p_assignment_id and or_private.is_relationship_coach(relationship_id);
  if not found then
    raise exception using errcode = 'PT404', message = 'assignment_not_found';
  end if;
  if exists (
    select 1 from public.group_session_participants
    where group_session_id = p_group_session_id and relationship_id = v_relationship_id and removed_at is null
  ) then
    raise exception using errcode = 'PT409', message = 'group_participant_already_enrolled';
  end if;
  if not or_private.group_membership_covers(v_relationship_id, v_group.scheduled_at) then
    raise exception using errcode = 'PT409', message = 'group_membership_required';
  end if;
  if v_group.scheduled_at < now() then
    raise exception using errcode = 'PT409', message = 'group_workout_already_started';
  end if;
  if (select count(*) from public.group_session_participants
      where group_session_id = p_group_session_id and removed_at is null) >= 40 then
    raise exception using errcode = 'PT422', message = 'group_participant_limit';
  end if;
  perform or_private.consume_rate('group_enroll', 60);
  v_workout := or_private.schedule_workout_v1(gen_random_uuid(), p_assignment_id, p_workout_key,
    v_group.scheduled_at, v_group.time_zone);
  insert into public.group_session_participants(group_session_id, relationship_id, calendar_workout_id, request_id)
  values (p_group_session_id, v_relationship_id, v_workout.id, p_request_id) returning * into v_participant;
  perform or_private.audit('group_participant_enrolled', v_relationship_id, p_group_session_id);
  return v_participant;
end;
$$;

create function or_private.remove_group_session_participant_v1(p_group_session_id uuid, p_calendar_workout_id uuid)
returns public.group_session_participants
language plpgsql security definer set search_path = '' as $$
declare
  v_group public.group_sessions;
  v_participant public.group_session_participants;
  v_workout public.calendar_workouts;
begin
  v_group := or_private.lock_coach_group_session(p_group_session_id);
  select * into v_participant from public.group_session_participants
  where group_session_id = v_group.id and calendar_workout_id = p_calendar_workout_id
    and or_private.is_relationship_coach(relationship_id);
  if not found then
    raise exception using errcode = 'PT404', message = 'group_participant_not_found';
  end if;
  if v_participant.removed_at is not null then
    return v_participant;
  end if;
  select * into strict v_workout from public.calendar_workouts where id = p_calendar_workout_id for update;
  if v_workout.state not in ('planned','cancelled') then
    raise exception using errcode = 'PT409', message = 'group_workout_already_started';
  end if;
  if v_workout.state = 'planned' then
    perform or_private.cancel_workout_v1(v_workout.id, v_workout.revision);
  end if;
  update public.group_session_participants set removed_at = now()
  where calendar_workout_id = p_calendar_workout_id returning * into v_participant;
  perform or_private.audit('group_participant_removed', v_participant.relationship_id, p_group_session_id);
  return v_participant;
end;
$$;

-- Group commands and individual workout opens synchronize through the same
-- calendar row locks, and exercise execution always retains personal visibility.
create function or_private.lock_group_calendar_before_start(p_group_session_id uuid) returns void
language plpgsql set search_path = '' as $$
begin
  perform w.id from public.group_session_participants p
  join public.calendar_workouts w on w.id = p.calendar_workout_id
  where p.group_session_id = p_group_session_id and p.removed_at is null
  order by w.id for update of w;
  if exists (
    select 1 from public.group_session_participants p join public.calendar_workouts w on w.id = p.calendar_workout_id
    where p.group_session_id = p_group_session_id and p.removed_at is null and w.state not in ('planned','cancelled')
  ) then
    raise exception using errcode = 'PT409', message = 'group_workout_already_started';
  end if;
end;
$$;
revoke all on function or_private.lock_group_calendar_before_start(uuid) from public, anon, authenticated;

create function or_private.move_group_session_v1(p_group_session_id uuid, p_expected_revision bigint, p_scheduled_at timestamptz)
returns public.group_sessions
language plpgsql security definer set search_path = '' as $$
declare
  v_group public.group_sessions;
  v_workout record;
begin
  v_group := or_private.lock_coach_group_session(p_group_session_id);
  if v_group.state <> 'planned' then
    raise exception using errcode = 'PT409', message = 'group_session_not_planned';
  end if;
  if v_group.revision > 0 and p_expected_revision = v_group.revision - 1 and p_scheduled_at = v_group.scheduled_at then
    return v_group;
  end if;
  if v_group.revision is distinct from p_expected_revision then
    raise exception using errcode = 'PT409', message = 'group_revision_conflict';
  end if;
  if p_scheduled_at is null or not isfinite(p_scheduled_at) or p_scheduled_at < now() then
    raise exception using errcode = 'PT422', message = 'invalid_workout_schedule';
  end if;
  if p_scheduled_at = v_group.scheduled_at then
    return v_group;
  end if;
  perform or_private.lock_group_calendar_before_start(v_group.id);
  for v_workout in
    select w.id, w.revision, p.relationship_id
    from public.group_session_participants p join public.calendar_workouts w on w.id = p.calendar_workout_id
    where p.group_session_id = v_group.id and p.removed_at is null and w.state = 'planned' order by w.id
  loop
    if not or_private.group_membership_covers(v_workout.relationship_id, p_scheduled_at) then
      raise exception using errcode = 'PT409', message = 'group_membership_required';
    end if;
    perform or_private.move_workout_v1(v_workout.id, v_workout.revision, p_scheduled_at);
  end loop;
  update public.group_sessions set scheduled_at = p_scheduled_at, revision = revision + 1
  where id = v_group.id returning * into v_group;
  perform or_private.audit('group_session_rescheduled', null, v_group.id);
  return v_group;
end;
$$;

create function or_private.cancel_group_session_v1(p_group_session_id uuid, p_expected_revision bigint)
returns public.group_sessions
language plpgsql security definer set search_path = '' as $$
declare
  v_group public.group_sessions;
  v_workout record;
begin
  v_group := or_private.lock_coach_group_session(p_group_session_id);
  if v_group.state = 'cancelled' then
    return v_group;
  end if;
  if v_group.revision is distinct from p_expected_revision then
    raise exception using errcode = 'PT409', message = 'group_revision_conflict';
  end if;
  perform or_private.lock_group_calendar_before_start(v_group.id);
  for v_workout in
    select w.id, w.revision from public.group_session_participants p
    join public.calendar_workouts w on w.id = p.calendar_workout_id
    where p.group_session_id = v_group.id and p.removed_at is null and w.state = 'planned' order by w.id
  loop
    perform or_private.cancel_workout_v1(v_workout.id, v_workout.revision);
  end loop;
  update public.group_sessions set state = 'cancelled', revision = revision + 1
  where id = v_group.id returning * into v_group;
  perform or_private.audit('group_session_cancelled', null, v_group.id);
  return v_group;
end;
$$;

-- The original moved/cancelled calendar work remains available for individual
-- workouts. Enrolled calendars can only be changed by group roster commands.
create function or_private.reject_individual_group_calendar_command(p_calendar_workout_id uuid, p_coach_only boolean)
returns void language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1 from public.group_session_participants p where p.calendar_workout_id = p_calendar_workout_id and (
      (p_coach_only and or_private.is_relationship_coach(p.relationship_id))
      or (not p_coach_only and or_private.can_access(p.relationship_id))
    )
  ) then
    raise exception using errcode = 'PT409', message = 'group_calendar_requires_group_command';
  end if;
end;
$$;
revoke all on function or_private.reject_individual_group_calendar_command(uuid,boolean) from public, anon, authenticated;

create function or_private.move_individual_workout_v1(p_id uuid, p_expected_revision bigint, p_scheduled_at timestamptz)
returns public.calendar_workouts language plpgsql security definer set search_path = '' as $$
begin
  perform or_private.reject_individual_group_calendar_command(p_id, false);
  return or_private.move_workout_v1(p_id, p_expected_revision, p_scheduled_at);
end;
$$;
create function or_private.cancel_individual_workout_v1(p_id uuid, p_expected_revision bigint)
returns public.calendar_workouts language plpgsql security definer set search_path = '' as $$
begin
  perform or_private.reject_individual_group_calendar_command(p_id, true);
  return or_private.cancel_workout_v1(p_id, p_expected_revision);
end;
$$;
create or replace function public.move_workout_v1(p_id uuid, p_expected_revision bigint, p_scheduled_at timestamptz)
returns public.calendar_workouts language sql set search_path = '' as $$
  select or_private.move_individual_workout_v1(p_id, p_expected_revision, p_scheduled_at)
$$;
create or replace function public.cancel_workout_v1(p_id uuid, p_expected_revision bigint)
returns public.calendar_workouts language sql set search_path = '' as $$
  select or_private.cancel_individual_workout_v1(p_id, p_expected_revision)
$$;
revoke all on function or_private.move_workout_v1(uuid,bigint,timestamptz), or_private.cancel_workout_v1(uuid,bigint),
  or_private.move_individual_workout_v1(uuid,bigint,timestamptz), or_private.cancel_individual_workout_v1(uuid,bigint)
  from public, anon, authenticated;
grant execute on function or_private.move_individual_workout_v1(uuid,bigint,timestamptz),
  or_private.cancel_individual_workout_v1(uuid,bigint) to authenticated;

create function public.create_group_session_v1(p_id uuid, p_label text, p_scheduled_at timestamptz, p_time_zone text)
returns public.group_sessions language sql set search_path = '' as $$
  select or_private.create_group_session_v1(p_id, p_label, p_scheduled_at, p_time_zone)
$$;
create function public.enroll_group_session_v1(p_group_session_id uuid, p_assignment_id uuid, p_workout_key text, p_request_id uuid)
returns public.group_session_participants language sql set search_path = '' as $$
  select or_private.enroll_group_session_v1(p_group_session_id, p_assignment_id, p_workout_key, p_request_id)
$$;
create function public.remove_group_session_participant_v1(p_group_session_id uuid, p_calendar_workout_id uuid)
returns public.group_session_participants language sql set search_path = '' as $$
  select or_private.remove_group_session_participant_v1(p_group_session_id, p_calendar_workout_id)
$$;
create function public.move_group_session_v1(p_group_session_id uuid, p_expected_revision bigint, p_scheduled_at timestamptz)
returns public.group_sessions language sql set search_path = '' as $$
  select or_private.move_group_session_v1(p_group_session_id, p_expected_revision, p_scheduled_at)
$$;
create function public.cancel_group_session_v1(p_group_session_id uuid, p_expected_revision bigint)
returns public.group_sessions language sql set search_path = '' as $$
  select or_private.cancel_group_session_v1(p_group_session_id, p_expected_revision)
$$;

revoke all on function public.create_group_session_v1(uuid,text,timestamptz,text),
  public.enroll_group_session_v1(uuid,uuid,text,uuid), public.remove_group_session_participant_v1(uuid,uuid),
  public.move_group_session_v1(uuid,bigint,timestamptz), public.cancel_group_session_v1(uuid,bigint),
  or_private.create_group_session_v1(uuid,text,timestamptz,text),
  or_private.enroll_group_session_v1(uuid,uuid,text,uuid), or_private.remove_group_session_participant_v1(uuid,uuid),
  or_private.move_group_session_v1(uuid,bigint,timestamptz), or_private.cancel_group_session_v1(uuid,bigint)
  from public, anon, authenticated;
grant execute on function public.create_group_session_v1(uuid,text,timestamptz,text),
  public.enroll_group_session_v1(uuid,uuid,text,uuid), public.remove_group_session_participant_v1(uuid,uuid),
  public.move_group_session_v1(uuid,bigint,timestamptz), public.cancel_group_session_v1(uuid,bigint),
  or_private.create_group_session_v1(uuid,text,timestamptz,text),
  or_private.enroll_group_session_v1(uuid,uuid,text,uuid), or_private.remove_group_session_participant_v1(uuid,uuid),
  or_private.move_group_session_v1(uuid,bigint,timestamptz), or_private.cancel_group_session_v1(uuid,bigint)
  to authenticated;
