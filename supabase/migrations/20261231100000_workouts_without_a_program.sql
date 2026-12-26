-- A workout with Or needs no program. Such a row has neither an assignment nor a workout key, is always with the coach,
-- and the coach says whether it took place. Rows of before are untouched, and the previous version of the application
-- never writes such a row.
alter table public.calendar_workouts
  alter column assignment_id drop not null,
  alter column workout_key drop not null,
  -- The coach said that it did not take place. Without this and without a result nobody has said anything yet.
  add column missed_at timestamptz,
  add constraint calendar_workouts_program check ((assignment_id is null) = (workout_key is null) and (assignment_id is not null or kind = 'coach')),
  add constraint calendar_workouts_missed check (missed_at is null or (assignment_id is null and state = 'planned'));
-- A session that is counted by the coach's mark can be given back.
alter table public.membership_events drop constraint membership_events_kind_check;
alter table public.membership_events add constraint membership_events_kind_check check (kind in (
  'started','renewed','freeze_scheduled','freeze_revoked','cancellation_requested','cancellation_withdrawn','cancelled','expired',
  'changed','session_used','session_returned','policy_adopted'));

create function or_private.guard_open_workout() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.assignment_id is null and new.kind = 'self' then
    raise exception using errcode = 'PT422', message = 'self_workout_needs_program';
  end if;
  -- "Did not take place" was said about the time it had, and about nothing else.
  if tg_op = 'UPDATE' and new.missed_at is not distinct from old.missed_at
    and (new.state <> 'planned' or new.scheduled_at <> old.scheduled_at) then new.missed_at := null; end if;
  return new;
end;
$$;
create trigger b_open_workout before insert or update on public.calendar_workouts
for each row execute function or_private.guard_open_workout();

-- The health check belongs to the start of a workout. Writing down afterwards that one took place is not a start.
drop trigger workout_health_before_start on public.workout_sessions;
create trigger workout_health_before_start before insert on public.workout_sessions
for each row when (new.state = 'active') execute function or_private.check_workout_health();

create or replace function or_private.calendar_item_name(p_assignment_id uuid, p_workout_key text) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select w ->> 'name' from public.program_assignments a
    join public.program_versions v on v.program_id = a.program_id and v.version = a.program_version
    cross join lateral jsonb_array_elements(v.workouts) w
    where a.id = p_assignment_id and w ->> 'key' = p_workout_key limit 1), case when p_assignment_id is null then 'אימון עם אור' else 'אימון' end)
$$;

-- As calendar_book, for a person instead of a program.
create function or_private.calendar_book_open(p_ids uuid[], p_relationship_id uuid, p_at timestamptz[], p_minutes integer, p_force boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  taken jsonb;
begin
  perform or_private.check_workout_shape('coach', p_minutes, true);
  if coalesce(cardinality(p_ids), 0) not between 1 and 12 or cardinality(p_ids) is distinct from cardinality(p_at)
    or exists (select 1 from unnest(p_at) t where t is null or not isfinite(t)) then
    raise exception using errcode = 'PT422', message = 'invalid_workout_schedule';
  end if;
  if not or_private.is_relationship_coach(p_relationship_id) then
    raise exception using errcode = '42501', message = 'relationship_unavailable';
  end if;
  if not exists (select 1 from public.calendar_workouts c where c.id = p_ids[1] and c.relationship_id = p_relationship_id and c.assignment_id is null) then
    if exists (select 1 from unnest(p_at) t where t < now()) then
      raise exception using errcode = 'PT422', message = 'invalid_workout_schedule';
    end if;
    perform or_private.consume_rate('calendar_book', 60);
    perform or_private.lock_coach_time(auth.uid());
    if p_force is not true then
      taken := or_private.first_conflict(auth.uid(), p_relationship_id, 'coach', p_at, p_minutes, p_ids);
      if taken is not null then return taken; end if;
    end if;
    insert into public.calendar_workouts(id, relationship_id, scheduled_at, time_zone, kind, duration_minutes, series_id)
      select x.id, p_relationship_id, x.at, 'Asia/Jerusalem', 'coach', p_minutes, case when cardinality(p_ids) > 1 then p_ids[1] end
      from unnest(p_ids, p_at) x(id, at);
  end if;
  return jsonb_build_object('undo', (select jsonb_agg(jsonb_build_object('id', c.id, 'revision', c.revision, 'state', 'cancelled') order by c.scheduled_at)
    from public.calendar_workouts c where c.id = any(p_ids) and c.state = 'planned' and c.revision = 0));
exception when unique_violation then
  raise exception using errcode = 'PT409', message = 'calendar_id_conflict';
end;
$$;

-- Gives back a session that one event used, once.
create function or_private.return_session(p_relationship_id uuid, p_request uuid) returns void
language plpgsql set search_path = '' as $$
declare
  used public.membership_events;
begin
  select * into used from public.membership_events e
  where e.relationship_id = p_relationship_id and e.request_id = p_request and e.kind = 'session_used';
  if not found then return; end if;
  insert into public.membership_events(membership_id, relationship_id, request_id, kind, data)
    values (used.membership_id, used.relationship_id, used.request_id, 'session_returned', used.data)
    on conflict (membership_id, request_id) where request_id is not null and kind <> 'session_used' do nothing;
  if found and (used.data ->> 'covered')::boolean then
    update public.memberships set remaining_sessions = remaining_sessions + 1, revision = revision + 1
    where id = used.membership_id and remaining_sessions is not null;
  end if;
end;
$$;

-- Whether a workout without a program took place: true, false, or null for "not said". A workout that took place is a
-- session like any other, in the reports, in the history and in the package.
create function or_private.calendar_mark(p_id uuid, p_revision bigint, p_done boolean) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  w public.calendar_workouts;
  day date;
  enrollment public.memberships;
  covered boolean;
begin
  select * into w from public.calendar_workouts c where c.id = p_id and or_private.is_relationship_coach(c.relationship_id) for update;
  if not found then raise exception using errcode = 'PT404', message = 'calendar_workout_not_found'; end if;
  if w.assignment_id is not null then raise exception using errcode = 'PT409', message = 'workout_recorded_by_trainee'; end if;
  -- The same press again.
  if w.revision = p_revision + 1 and w.state <> 'cancelled' and p_done is not distinct from
    (case when w.state = 'completed' then true when w.missed_at is not null then false end) then return w.revision; end if;
  if w.revision is distinct from p_revision or w.state not in ('planned','completed') then
    raise exception using errcode = 'PT409', message = 'calendar_revision_or_state_conflict';
  end if;
  day := timezone('Asia/Jerusalem', w.scheduled_at)::date;
  if p_done is not null and day > or_private.today() then
    raise exception using errcode = 'PT409', message = 'workout_still_ahead';
  end if;
  if w.state = 'completed' and p_done is not true then
    delete from public.workout_sessions s where s.calendar_workout_id = w.id;
    perform or_private.return_session(w.relationship_id, e.request_id) from public.membership_events e
      where e.relationship_id = w.relationship_id and e.kind = 'session_used' and e.data ->> 'workout' = w.id::text
        and e.data ->> 'reason' = 'marked_by_coach';
  elsif w.state = 'planned' and p_done then
    insert into public.workout_sessions(relationship_id, calendar_workout_id, state, started_at, finished_at)
      values (w.relationship_id, w.id, 'completed', least(w.scheduled_at, now()),
        greatest(least(w.scheduled_at, now()), least(w.scheduled_at + make_interval(mins => w.duration_minutes), now())));
    -- The package of the day on which it took place, also when it is marked later.
    select * into enrollment from public.memberships m
    where m.relationship_id = w.relationship_id and m.status = 'active' and m.tier in ('personal','group')
      and m.remaining_sessions is not null and m.starts_on <= day and m.ends_on > day for update;
    if found then
      covered := enrollment.remaining_sessions > 0 and not exists (select 1 from public.membership_freezes f
        where f.membership_id = enrollment.id and f.cancelled_at is null and f.starts_on <= day and f.ends_on > day);
      if covered then
        update public.memberships set remaining_sessions = remaining_sessions - 1, revision = revision + 1 where id = enrollment.id;
      end if;
      insert into public.membership_events(membership_id, relationship_id, request_id, kind, data)
        values (enrollment.id, w.relationship_id, gen_random_uuid(), 'session_used',
          jsonb_build_object('covered', covered, 'reason', 'marked_by_coach', 'workout', w.id));
    end if;
  end if;
  update public.calendar_workouts set state = case when p_done then 'completed' else 'planned' end,
    missed_at = case when p_done is false then now() end, revision = revision + 1 where id = w.id;
  perform or_private.audit('workout_marked', w.relationship_id, w.id);
  return w.revision + 1;
end;
$$;

-- Several people into one group in one step, all of them or nobody. Each one has a workout of her program, or none.
-- p_people: [{"rel", "assignment"?, "key"?, "request"}]
create function or_private.calendar_join_group(p_group uuid, p_people jsonb, p_force boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  g public.group_sessions;
  x record;
  taken jsonb;
  workout uuid;
begin
  g := or_private.lock_coach_group_session(p_group);
  if p_people is null or jsonb_typeof(p_people) <> 'array' or jsonb_array_length(p_people) not between 1 and 40 then
    raise exception using errcode = 'PT422', message = 'group_participant_limit';
  end if;
  if p_force is not true then
    select jsonb_agg(distinct coalesce(nullif(btrim(f.display_name), ''), 'מתאמנת')) into taken
    from jsonb_to_recordset(p_people) as p(rel uuid, request uuid)
      join public.coach_trainees t on t.id = p.rel and t.coach_id = auth.uid() join public.profiles f on f.id = t.trainee_id
    where not exists (select 1 from public.group_session_participants gp where gp.group_session_id = g.id and gp.request_id = p.request)
      and exists (select 1 from public.calendar_workouts c where c.relationship_id = p.rel and c.state <> 'cancelled' and c.has_time
        and c.scheduled_at < g.scheduled_at + make_interval(mins => g.duration_minutes)
        and c.scheduled_at + make_interval(mins => c.duration_minutes) > g.scheduled_at);
    if taken is not null then return jsonb_build_object('people', taken); end if;
  end if;
  for x in select * from jsonb_to_recordset(p_people) as p(rel uuid, assignment uuid, key text, request uuid) loop
    if x.assignment is not null then
      if not exists (select 1 from public.program_assignments a where a.id = x.assignment and a.relationship_id = x.rel) then
        raise exception using errcode = 'PT404', message = 'assignment_not_found';
      end if;
      perform or_private.enroll_group_session_v1(g.id, x.assignment, x.key, x.request);
      continue;
    end if;
    if x.request is null then raise exception using errcode = 'PT422', message = 'group_enrollment_request_id_required'; end if;
    continue when exists (select 1 from public.group_session_participants p
      where p.group_session_id = g.id and p.request_id = x.request and p.relationship_id = x.rel);
    if g.state <> 'planned' then raise exception using errcode = 'PT409', message = 'group_session_not_planned'; end if;
    if not or_private.is_relationship_coach(x.rel) then raise exception using errcode = '42501', message = 'relationship_unavailable'; end if;
    if exists (select 1 from public.group_session_participants p
      where p.group_session_id = g.id and p.relationship_id = x.rel and p.removed_at is null) then
      raise exception using errcode = 'PT409', message = 'group_participant_already_enrolled';
    end if;
    if not or_private.group_membership_covers(x.rel, g.scheduled_at) then
      raise exception using errcode = 'PT409', message = 'group_membership_required';
    end if;
    if g.scheduled_at < now() then raise exception using errcode = 'PT409', message = 'group_workout_already_started'; end if;
    if (select count(*) from public.group_session_participants p where p.group_session_id = g.id and p.removed_at is null) >= 40 then
      raise exception using errcode = 'PT422', message = 'group_participant_limit';
    end if;
    perform or_private.consume_rate('group_enroll', 60);
    workout := gen_random_uuid();
    insert into public.calendar_workouts(id, relationship_id, scheduled_at, time_zone, kind, duration_minutes)
      values (workout, x.rel, g.scheduled_at, g.time_zone, 'coach', g.duration_minutes);
    insert into public.group_session_participants(group_session_id, relationship_id, calendar_workout_id, request_id)
      values (g.id, x.rel, workout, x.request);
    perform or_private.audit('group_participant_enrolled', x.rel, g.id);
  end loop;
  return '{}'::jsonb;
end;
$$;

revoke all on function or_private.guard_open_workout(), or_private.calendar_book_open(uuid[],uuid,timestamptz[],integer,boolean),
  or_private.return_session(uuid,uuid), or_private.calendar_mark(uuid,bigint,boolean), or_private.calendar_join_group(uuid,jsonb,boolean)
  from public, anon, authenticated, service_role;
grant execute on function or_private.calendar_book_open(uuid[],uuid,timestamptz[],integer,boolean),
  or_private.calendar_mark(uuid,bigint,boolean), or_private.calendar_join_group(uuid,jsonb,boolean) to authenticated;

-- One place in each of these long functions. The rest of them stays as it is.
do $$
declare change record; body text;
begin
  for change in select * from (values
    -- There is nothing for the trainee to open.
    ('or_private.open_workout_v1(uuid)', '  -- Take the assignment lock before',
     '  if v_calendar.assignment_id is null then
    raise exception using errcode = ''PT409'', message = ''workout_without_program'';
  end if;
  -- Take the assignment lock before'),
    ('or_private.report_workouts(date,date)', '''אימון '' || c.workout_key)', '''אימון '' || c.workout_key, ''אימון עם אור'')'),
    -- Nobody has said yet whether it took place, so it is neither done nor missed.
    ('or_private.contact_facts()', 'and (c.state in (''completed'', ''partial'') or c.scheduled_at < now())',
     'and (c.state in (''completed'', ''partial'') or c.scheduled_at < now()) and (c.assignment_id is not null or c.state = ''completed'' or c.missed_at is not null)'),
    -- Whoever trains with Or without a program is not waiting for one.
    ('or_private.contact_facts()', 'where a.relationship_id = m.id and a.ended_at is null)',
     'where a.relationship_id = m.id and a.ended_at is null) or exists (select from public.calendar_workouts x
        where x.relationship_id = m.id and x.assignment_id is null and x.state <> ''cancelled'' and x.scheduled_at > now() - interval ''14 days'')'),
    ('or_private.run_engagement_jobs(timestamptz)', 'c.relationship_id = r.id and c.state = ''planned''',
     'c.relationship_id = r.id and c.state = ''planned'' and (c.assignment_id is not null or c.missed_at is not null)')
  ) c(signature, was, becomes) loop
    body := pg_get_functiondef(change.signature::regprocedure);
    if length(body) - length(replace(body, change.was, '')) <> length(change.was) then
      raise exception 'expected one place to change in %', change.signature;
    end if;
    execute replace(body, change.was, change.becomes);
  end loop;
end $$;
