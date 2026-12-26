-- Trainees with a group membership sign up for group workouts by themselves: a place, a request when the coach
-- approves each one, or a waiting list. A workout that exists already, or that an earlier version of the
-- application creates, stays closed until the coach opens it.
alter table public.group_sessions
  add column capacity integer check (capacity between 1 and 40),
  add column sign_up text check (sign_up in ('open','approval')),
  add constraint group_sessions_sign_up check (sign_up is null or capacity is not null);

-- A request that is not a place yet. Whoever has a place is in group_session_participants, as before.
-- asked and offered hold a place. waiting stands in line by created_at.
create table or_private.group_requests (
  id uuid primary key default gen_random_uuid(),
  group_session_id uuid not null references public.group_sessions(id) on delete cascade,
  relationship_id uuid not null references public.coach_trainees(id) on delete cascade,
  state text not null check (state in ('asked','waiting','offered','joined','approved','declined','passed','left','closed')),
  created_at timestamptz not null default clock_timestamp(),
  changed_at timestamptz not null default clock_timestamp(),
  offer_until timestamptz,
  check ((state = 'offered') = (offer_until is not null))
);
create unique index group_requests_live on or_private.group_requests(group_session_id, relationship_id) where state in ('asked','waiting','offered');
create index group_requests_line on or_private.group_requests(group_session_id, created_at, id);
create index group_requests_person on or_private.group_requests(relationship_id);
create index group_requests_changed on or_private.group_requests(changed_at) where state in ('asked','offered','declined','closed');
alter table or_private.group_requests enable row level security;

create table or_private.group_mails (
  request_id uuid not null references or_private.group_requests(id) on delete cascade,
  changed_at timestamptz not null,
  mail_id uuid not null references auth.email_outbox(id) on delete cascade,
  primary key (request_id, changed_at)
);
create index group_mails_message on or_private.group_mails(mail_id);
alter table or_private.group_mails enable row level security;
revoke all on or_private.group_requests, or_private.group_mails from public, anon, authenticated, service_role;

-- What leaving costs. This is the only place that decides it, and it is switched off: until the coach confirms that the
-- signed terms cover group workouts, leaving never uses a session. Switched on, it is the rule of a personal workout.
create function or_private.group_leaving_costs(p_at timestamptz)
returns boolean language sql stable set search_path = '' as $$
  select false and p_at <= now() + interval '48 hours'
$$;

create function or_private.group_places(p_group uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce(g.capacity, ((or_private.effective_setting('booking', now())).settings #>> '{modes,group,capacity}')::integer)
  from public.group_sessions g where g.id = p_group
$$;

-- Places that nobody else can have. p_except: a person whose own place is not counted.
create function or_private.group_taken(p_group uuid, p_except uuid default null)
returns integer language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.group_session_participants p
      where p.group_session_id = p_group and p.removed_at is null and p.relationship_id is distinct from p_except)::integer
    + (select count(*) from or_private.group_requests q
      where q.group_session_id = p_group and q.relationship_id is distinct from p_except
        and (q.state = 'asked' or (q.state = 'offered' and q.offer_until > now())))::integer
$$;

-- An offer holds for twelve hours, not counting the night. Close to the workout it holds for half of the time
-- that is left, so that the next one in line has a chance as well.
create function or_private.group_offer_until(p_at timestamptz)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select least(case when or_private.measurement_quiet(now()) then or_private.quiet_until(now()) else now() end + interval '12 hours',
    now() + (p_at - now()) / 2)
$$;

create function or_private.may_join_group(p_relationship uuid, p_at timestamptz)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select from public.coach_trainees r where r.id = p_relationship and r.active)
    and or_private.group_membership_covers(p_relationship, p_at) and or_private.service_entitled(p_relationship)
    and not or_private.restriction_applies(p_relationship, 'group_enroll', now())
    and not or_private.restriction_applies(p_relationship, 'schedule', now())
$$;

-- Ends offers that ran out and offers every free place to the next in line. Every change of a group or of its people comes here.
create function or_private.settle_group(p_group uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  g public.group_sessions;
  v_next uuid;
begin
  -- Somebody who holds the group settles it. Without her the job does.
  select * into g from public.group_sessions where id = p_group for update skip locked;
  if not found then return; end if;
  if g.state <> 'planned' or g.scheduled_at <= now() then
    update or_private.group_requests set state = 'closed', offer_until = null, changed_at = clock_timestamp()
      where group_session_id = g.id and state in ('asked','waiting','offered');
    return;
  end if;
  update or_private.group_requests set state = 'passed', offer_until = null, changed_at = clock_timestamp()
    where group_session_id = g.id and state = 'offered' and offer_until <= now();
  if g.sign_up is null then return; end if;
  while or_private.group_taken(g.id) < g.capacity loop
    select q.id into v_next from or_private.group_requests q
      where q.group_session_id = g.id and q.state = 'waiting' and or_private.may_join_group(q.relationship_id, g.scheduled_at)
      order by q.created_at, q.id limit 1;
    exit when not found;
    update or_private.group_requests set state = 'offered', offer_until = or_private.group_offer_until(g.scheduled_at), changed_at = clock_timestamp()
      where id = v_next;
  end loop;
end $$;

-- Makes room for somebody whom the coach puts back. A place that was offered since, and that nobody was told about, returns to the line.
create function or_private.reclaim_group_place(p_group uuid, p_relationship uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_places integer := or_private.group_places(p_group);
begin
  if v_places is null or or_private.group_taken(p_group, p_relationship) < v_places then return; end if;
  update or_private.group_requests set state = 'waiting', offer_until = null, changed_at = clock_timestamp() where id = (
    select q.id from or_private.group_requests q where q.group_session_id = p_group and q.state = 'offered' and q.relationship_id <> p_relationship
      and not exists (select from or_private.group_mails m where m.request_id = q.id and m.changed_at = q.changed_at)
    order by q.created_at desc, q.id desc limit 1);
  if or_private.group_taken(p_group, p_relationship) >= v_places then
    raise exception using errcode = 'PT409', message = 'group_capacity_reached';
  end if;
end $$;

create function or_private.follow_group_people()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_when = 'BEFORE' then
    if old.removed_at is not null and new.removed_at is null then
      perform or_private.reclaim_group_place(new.group_session_id, new.relationship_id);
    end if;
    return new;
  end if;
  if new.removed_at is null then
    -- She has a place now, however she got it. What she asked for before is over.
    update or_private.group_requests set state = 'joined', offer_until = null, changed_at = clock_timestamp()
      where group_session_id = new.group_session_id and relationship_id = new.relationship_id and state in ('asked','waiting','offered');
  else
    perform or_private.settle_group(new.group_session_id);
  end if;
  return null;
end $$;
create trigger group_people_back before update of removed_at on public.group_session_participants
  for each row execute function or_private.follow_group_people();
create trigger group_people_changed after insert or update of removed_at on public.group_session_participants
  for each row execute function or_private.follow_group_people();

create function or_private.follow_group()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform or_private.settle_group(new.id);
  return null;
end $$;
create trigger group_changed after update on public.group_sessions
  for each row when ((old.state, old.capacity, old.sign_up, old.scheduled_at) is distinct from (new.state, new.capacity, new.sign_up, new.scheduled_at))
  execute function or_private.follow_group();

-- A request for approval is an open alert of the coach, until it is answered or withdrawn.
create function or_private.follow_group_request()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.state = 'asked' then
    perform or_private.notify(g.coach_id, new.relationship_id, 'group_asked',
      concat_ws(':', 'group', g.id, extract(epoch from g.scheduled_at)::bigint, new.id, extract(epoch from clock_timestamp())), 'attention')
    from public.group_sessions g where g.id = new.group_session_id;
  elsif tg_op = 'UPDATE' and old.state = 'asked' then
    update public.notifications n set read_at = clock_timestamp()
      where n.relationship_id = new.relationship_id and n.kind = 'group_asked' and n.read_at is null and split_part(n.dedupe_key, ':', 4) = new.id::text;
  end if;
  return null;
end $$;
create trigger group_request_notice after insert or update of state on or_private.group_requests
  for each row execute function or_private.follow_group_request();

-- Gives a place. The caller holds the group and has checked who it is for.
create function or_private.take_group_place(g public.group_sessions, p_relationship uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_workout uuid := gen_random_uuid();
begin
  insert into public.calendar_workouts(id, relationship_id, scheduled_at, time_zone, kind, duration_minutes)
    values (v_workout, p_relationship, g.scheduled_at, g.time_zone, 'coach', g.duration_minutes);
  insert into public.group_session_participants(group_session_id, relationship_id, calendar_workout_id, request_id)
    values (g.id, p_relationship, v_workout, gen_random_uuid());
  perform or_private.audit('group_participant_enrolled', p_relationship, g.id);
end $$;

-- The group and the person behind a command of a trainee. The group is held, so two people never decide about one place at once.
create function or_private.lock_trainee_group(p_group uuid, out g public.group_sessions, out rel uuid)
language plpgsql security definer set search_path = '' as $$
begin
  select r.id into rel from public.group_sessions s join public.coach_trainees r on r.coach_id = s.coach_id
    where s.id = p_group and r.trainee_id = auth.uid() and r.active and or_private.has_live_session();
  if rel is null then raise exception using errcode = 'PT404', message = 'group_session_not_found'; end if;
  select * into strict g from public.group_sessions where id = p_group for update;
  -- Nothing about a workout is said to someone who could not have seen it.
  if g.sign_up is null and not exists (select from public.group_session_participants p where p.group_session_id = g.id and p.relationship_id = rel)
      and not exists (select from or_private.group_requests q where q.group_session_id = g.id and q.relationship_id = rel) then
    raise exception using errcode = 'PT404', message = 'group_session_not_found';
  end if;
end $$;

create function or_private.group_state(p_group uuid, p_relationship uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case when exists (select from public.group_session_participants p where p.group_session_id = p_group and p.relationship_id = p_relationship and p.removed_at is null) then 'in'
    else (select q.state from or_private.group_requests q where q.group_session_id = p_group and q.relationship_id = p_relationship
      and (q.state in ('asked','waiting') or (q.state = 'offered' and q.offer_until > now()))) end
$$;

create function or_private.check_group_sign_up(g public.group_sessions, p_relationship uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  perform or_private.refuse_booking(case
    when g.state <> 'planned' then 'group_session_not_planned'
    when g.scheduled_at <= now() then 'group_workout_already_started'
    when g.sign_up is null then 'group_sign_up_closed'
    when not or_private.service_entitled(p_relationship) then 'service_entitlement_required'
    when not or_private.group_membership_covers(p_relationship, g.scheduled_at) then 'group_membership_required'
    when not or_private.may_join_group(p_relationship, g.scheduled_at) then 'booking_restricted'
    when exists (select from public.calendar_workouts c where c.relationship_id = p_relationship and c.state in ('planned','in_progress') and c.has_time
      and c.scheduled_at < g.scheduled_at + make_interval(mins => g.duration_minutes)
      and c.scheduled_at + make_interval(mins => c.duration_minutes) > g.scheduled_at) then 'group_time_taken' end);
end $$;

-- Joins, asks or stands in line, by what is true once the group is held. Returns what she has now, so a second press changes nothing.
create function or_private.group_sign_up(p_group uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  x record;
  v_state text;
  v_now timestamptz;
begin
  x := or_private.lock_trainee_group(p_group);
  perform or_private.settle_group(p_group);
  v_state := or_private.group_state(p_group, x.rel);
  if v_state is not null then return v_state; end if;
  perform or_private.check_group_sign_up(x.g, x.rel);
  perform or_private.consume_rate('group_sign_up', 30);
  v_now := clock_timestamp();
  if or_private.group_taken(p_group) >= (x.g).capacity then
    insert into or_private.group_requests(group_session_id, relationship_id, state, created_at, changed_at) values (p_group, x.rel, 'waiting', v_now, v_now);
  elsif (x.g).sign_up = 'approval' then
    insert into or_private.group_requests(group_session_id, relationship_id, state, created_at, changed_at) values (p_group, x.rel, 'asked', v_now, v_now);
  else
    perform or_private.take_group_place(x.g, x.rel);
  end if;
  return or_private.group_state(p_group, x.rel);
end $$;

-- The place that was offered. Where the coach approves each one, she is asked now, and the place stays held.
create function or_private.group_accept(p_group uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  x record;
  g public.group_sessions;
begin
  x := or_private.lock_trainee_group(p_group);
  if or_private.group_state(p_group, x.rel) = 'in' then return 'in'; end if;
  if or_private.group_state(p_group, x.rel) is distinct from 'offered' then
    raise exception using errcode = 'PT409', message = 'group_offer_over';
  end if;
  -- An offer that was made holds, also when nobody else can sign up any more.
  g := x.g;
  g.sign_up := coalesce(g.sign_up, 'open');
  perform or_private.check_group_sign_up(g, x.rel);
  if g.sign_up = 'approval' then
    update or_private.group_requests set state = 'asked', offer_until = null, changed_at = clock_timestamp()
      where group_session_id = p_group and relationship_id = x.rel and state = 'offered';
  else
    perform or_private.take_group_place(x.g, x.rel);
  end if;
  return or_private.group_state(p_group, x.rel);
end $$;

-- Out of the workout, of the line, or of a request. The free place goes on at once.
create function or_private.group_leave(p_group uuid, p_accept_cost boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  x record;
  w public.calendar_workouts;
  m public.memberships;
begin
  x := or_private.lock_trainee_group(p_group);
  update or_private.group_requests set state = 'left', offer_until = null, changed_at = clock_timestamp()
    where group_session_id = p_group and relationship_id = x.rel and state in ('asked','waiting','offered');
  if found then perform or_private.settle_group(p_group); return; end if;
  select c.* into w from public.group_session_participants p join public.calendar_workouts c on c.id = p.calendar_workout_id
    where p.group_session_id = p_group and p.relationship_id = x.rel and p.removed_at is null for update of c;
  if not found then return; end if;
  if w.state <> 'planned' or w.scheduled_at <= now() then raise exception using errcode = 'PT409', message = 'group_workout_already_started'; end if;
  if or_private.group_leaving_costs(w.scheduled_at) then
    if p_accept_cost is not true then raise exception using errcode = 'PT409', message = 'late_credit_confirmation_required'; end if;
    select * into m from public.memberships where relationship_id = x.rel and status = 'active' and tier = 'group' for update;
    if m.remaining_sessions is not null then
      if m.remaining_sessions = 0 then raise exception using errcode = 'PT409', message = 'session_balance_unavailable'; end if;
      update public.memberships set remaining_sessions = remaining_sessions - 1, revision = revision + 1 where id = m.id;
      insert into public.membership_events(membership_id, relationship_id, request_id, kind, data) values (m.id, x.rel, gen_random_uuid(), 'session_used',
        jsonb_build_object('covered', true, 'reason', 'late_change', 'workout', w.id, 'revision', w.revision));
    end if;
  end if;
  update public.group_session_participants set removed_at = now() where calendar_workout_id = w.id;
  update public.calendar_workouts set state = 'cancelled', revision = revision + 1 where id = w.id;
  perform or_private.audit('group_participant_removed', x.rel, p_group);
  perform or_private.notify((x.g).coach_id, x.rel, 'booking_cancelled',
    concat_ws(':', 'booking', w.id, w.revision + 1, extract(epoch from w.scheduled_at)::bigint), 'attention');
end $$;

-- The workouts that a trainee can see. Places are numbers: nobody's name is here.
create function or_private.my_group_sessions()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'label', x.label, 'at', x.scheduled_at, 'minutes', x.duration_minutes,
      'places', x.places, 'taken', least(x.taken, x.places), 'signUp', x.sign_up, 'mine', x.mine, 'until', q.offer_until, 'costs', x.mine = 'in' and or_private.group_leaving_costs(x.scheduled_at),
      'ahead', case when x.mine = 'waiting' then (select count(*) from or_private.group_requests b where b.group_session_id = x.id and b.state = 'waiting' and (b.created_at, b.id) < (q.created_at, q.id)) end,
      'before', case when x.mine is null then (select case z.state when 'offered' then 'passed' else z.state end from or_private.group_requests z where z.group_session_id = x.id and z.relationship_id = x.rel order by z.changed_at desc, z.id limit 1) end)
    order by x.scheduled_at, x.id), '[]')
  from (
    select g.*, r.id as rel, or_private.group_places(g.id) as places, or_private.group_taken(g.id) as taken, or_private.group_state(g.id, r.id) as mine
    from public.coach_trainees r join public.group_sessions g on g.coach_id = r.coach_id
    where r.trainee_id = auth.uid() and r.active and or_private.has_live_session() and g.state = 'planned' and g.scheduled_at > now()
    order by g.scheduled_at, g.id limit 200) x
  left join or_private.group_requests q on q.group_session_id = x.id and q.relationship_id = x.rel and q.state in ('asked','waiting','offered')
  where x.mine is not null or (x.sign_up is not null and or_private.may_join_group(x.rel, x.scheduled_at))
$$;

-- Who asked and who waits, for the coach. Without groups: everything that is still ahead.
create function or_private.group_requests_of(p_groups uuid[] default null)
returns table (id uuid, group_id uuid, label text, at timestamptz, rel uuid, name text, state text, offer_until timestamptz, line bigint)
language sql stable security definer set search_path = '' as $$
  select q.id, g.id, g.label, g.scheduled_at, q.relationship_id, coalesce(nullif(btrim(p.display_name), ''), 'מתאמנת'), q.state, q.offer_until,
    row_number() over (partition by g.id order by q.created_at, q.id)
  from public.group_sessions g join or_private.group_requests q on q.group_session_id = g.id
    join public.coach_trainees r on r.id = q.relationship_id and r.active join public.profiles p on p.id = r.trainee_id
  where g.coach_id = auth.uid() and or_private.is_coach() and g.state = 'planned' and g.scheduled_at > now() and (p_groups is null or g.id = any(p_groups))
    and (q.state in ('asked','waiting') or (q.state = 'offered' and q.offer_until > now()))
  order by g.scheduled_at, g.id, q.created_at, q.id
$$;

-- The coach answers. Null takes a refusal back.
create function or_private.group_answer(p_request uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  g public.group_sessions;
  q or_private.group_requests;
begin
  select * into q from or_private.group_requests where id = p_request;
  if not found then raise exception using errcode = 'PT404', message = 'group_session_not_found'; end if;
  g := or_private.lock_coach_group_session(q.group_session_id);
  select * into q from or_private.group_requests where id = p_request for update;
  if (q.state = 'approved' and p_approve) or (q.state = 'declined' and not p_approve) or (q.state = 'asked' and p_approve is null) then return; end if;
  if q.state is distinct from (case when p_approve is null then 'declined' else 'asked' end) then
    raise exception using errcode = 'PT409', message = 'group_request_changed';
  end if;
  if g.state <> 'planned' then raise exception using errcode = 'PT409', message = 'group_session_not_planned'; end if;
  if g.scheduled_at <= now() then raise exception using errcode = 'PT409', message = 'group_workout_already_started'; end if;
  perform or_private.consume_rate('group_enroll', 60);
  if p_approve then
    if not or_private.is_relationship_coach(q.relationship_id) then raise exception using errcode = '42501', message = 'relationship_unavailable'; end if;
    if not or_private.group_membership_covers(q.relationship_id, g.scheduled_at) then
      raise exception using errcode = 'PT409', message = 'group_membership_required';
    end if;
    perform or_private.take_group_place(g, q.relationship_id);
    update or_private.group_requests set state = 'approved', changed_at = clock_timestamp() where id = q.id;
  elsif p_approve is null then
    if or_private.group_state(g.id, q.relationship_id) is not null then raise exception using errcode = 'PT409', message = 'group_request_changed'; end if;
    perform or_private.reclaim_group_place(g.id, q.relationship_id);
    -- The time of the first request: she is not written to about what she did herself.
    update or_private.group_requests set state = 'asked', changed_at = created_at where id = q.id;
  else
    update or_private.group_requests set state = 'declined', changed_at = clock_timestamp() where id = q.id;
    perform or_private.settle_group(g.id);
  end if;
end $$;

-- Places and who may sign up. With a null revision: part of creating the workout, which stays as it was for undo.
create function or_private.calendar_group_sign_up(p_id uuid, p_revision bigint, p_sign_up text, p_capacity integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  g public.group_sessions;
begin
  g := or_private.lock_coach_group_session(p_id);
  if (p_sign_up is not null and (p_sign_up not in ('open','approval') or p_capacity is null)) or p_capacity not between 1 and 40 then
    raise exception using errcode = 'PT422', message = 'invalid_group_sign_up';
  end if;
  if (g.sign_up, g.capacity) is not distinct from (p_sign_up, p_capacity) then return '{}'::jsonb; end if;
  if g.state <> 'planned' then raise exception using errcode = 'PT409', message = 'group_session_not_planned'; end if;
  if g.revision is distinct from coalesce(p_revision, 0) then raise exception using errcode = 'PT409', message = 'group_revision_conflict'; end if;
  if p_capacity < or_private.group_taken(g.id) then raise exception using errcode = 'PT409', message = 'group_capacity_below_people'; end if;
  perform or_private.consume_rate('calendar_change', 60);
  update public.group_sessions set sign_up = p_sign_up, capacity = p_capacity, revision = revision + case when p_revision is null then 0 else 1 end where id = g.id;
  perform or_private.audit('group_sign_up_changed', null, g.id);
  return '{}'::jsonb;
end $$;

-- Mail: an offer, a refusal and a cancelled workout to the trainee, a request to the coach. An approval is a new workout in
-- the calendar, and the mail about changes in the calendar tells about it.
alter table auth.email_outbox drop constraint email_outbox_kind_check;
alter table auth.email_outbox add constraint email_outbox_kind_check check (kind in ('verification','verification_resend','invite','activation','password_reset',
  'email_change_new','email_change_notice','security_notice','reminder','workout_change','move_request','group_notice'));

create function auth.stage_group_mail(p_limit integer, p_as_of timestamptz default now())
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_group uuid;
  v_person record;
  v_mail uuid;
  v_count integer := 0;
  v_night timestamptz := case when or_private.measurement_quiet(p_as_of) then or_private.quiet_until(p_as_of) + interval '2 hours' end;
begin
  if p_limit is null or p_limit not between 1 and 1000 then raise exception using errcode = '22023', message = 'invalid_email_limit'; end if;
  if not pg_try_advisory_xact_lock(389124745) then return 0; end if;
  -- Offers that ran out go on to the next in line, and what nobody answered ends with the workout.
  for v_group in select distinct q.group_session_id from or_private.group_requests q where q.state in ('asked','waiting','offered') order by 1 loop
    perform or_private.settle_group(v_group);
  end loop;
  for v_person in
    select case when q.state = 'asked' then g.coach_id else r.trainee_id end as who, array_agg(q.id) as ids
    from or_private.group_requests q join public.group_sessions g on g.id = q.group_session_id
      join public.coach_trainees r on r.id = q.relationship_id and r.active
    -- A moment for taking an answer back before anyone reads about it.
    where q.state in ('asked','offered','declined','closed') and q.changed_at <= p_as_of - interval '2 minutes' and q.changed_at > p_as_of - interval '1 day'
      and g.scheduled_at > p_as_of and not exists (select from or_private.group_mails m where m.request_id = q.id and m.changed_at = q.changed_at)
    group by 1 having v_night is null or bool_or(least(g.scheduled_at, coalesce(q.offer_until, g.scheduled_at)) <= v_night)
    order by min(q.changed_at), 1 limit p_limit
  loop
    continue when or_private.mail_address(v_person.who, false) is null;
    v_mail := gen_random_uuid();
    insert into auth.email_outbox(id, idempotency_key, kind, recipient_email, user_id, subject, body_text)
      values (v_mail, 'group_notice:' || v_mail, 'group_notice', or_private.mail_address(v_person.who, false), v_person.who, 'עדכון על אימון קבוצתי',
        E'היי,\n\nיש עדכון על אימון קבוצתי. הפרטים מופיעים באפליקציה.\n');
    insert into or_private.group_mails(request_id, changed_at, mail_id)
      select q.id, q.changed_at, v_mail from or_private.group_requests q where q.id = any(v_person.ids) on conflict do nothing;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- What the message says when it is sent. Null when none of it holds any more.
create function auth.group_mail_content(p_mail uuid, p_as_of timestamptz default now())
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('email', x.email, 'items', x.items) from (
    select or_private.mail_address(o.user_id, false) as email, (
      select jsonb_agg(jsonb_build_object('kind', q.state, 'group', g.id, 'label', g.label, 'at', g.scheduled_at, 'until', q.offer_until)
        || case when q.state = 'asked' then jsonb_build_object('name', coalesce(nullif(btrim(p.display_name), ''), 'מתאמנת')) else '{}'::jsonb end
        order by g.scheduled_at, q.created_at, q.id)
      from or_private.group_mails m join or_private.group_requests q on q.id = m.request_id and q.changed_at = m.changed_at
        join public.group_sessions g on g.id = q.group_session_id and g.scheduled_at > p_as_of
        join public.coach_trainees r on r.id = q.relationship_id and r.active join public.profiles p on p.id = r.trainee_id
      where m.mail_id = o.id and o.user_id = case when q.state = 'asked' then g.coach_id else r.trainee_id end
        and (g.state = 'planned') = (q.state <> 'closed') and (q.state <> 'offered' or q.offer_until > p_as_of)) as items
    from auth.email_outbox o where o.id = p_mail and o.kind = 'group_notice') x
  where x.email is not null and x.items is not null
$$;

do $$
declare change record; body text;
begin
  for change in select * from (values
    -- The places of this workout, and also those that are held for somebody.
    ('or_private.enforce_group_booking()', $a$cap := (policy.settings->'modes'->'group'->>'capacity')::integer;$a$, $b$cap := or_private.group_places(new.group_session_id);$b$),
    ('or_private.enforce_group_booking()', $a$(select count(*) from public.group_session_participants p
      where p.group_session_id = new.group_session_id and p.removed_at is null) >= cap$a$, $b$or_private.group_taken(new.group_session_id, new.relationship_id) >= cap$b$),
    -- Leaving a group has its own rule (group_leaving_costs), and not the one of a personal workout.
    ('or_private.cancel_refusal(public.calendar_workouts)', $a$  if w.kind = 'self' or exists$a$, $b$  if exists (select 1 from public.group_session_participants p where p.calendar_workout_id = w.id) then return null; end if;
  if w.kind = 'self' or exists$b$),
    ('or_private.situation_facts(uuid[])', $a$'booking_moved', 'booking_cancelled', $a$, $b$'booking_moved', 'booking_cancelled', 'group_asked', $b$)
  ) c(signature, was, becomes) loop
    body := pg_get_functiondef(change.signature::regprocedure);
    if length(body) - length(replace(body, change.was, '')) <> length(change.was) then
      raise exception 'expected one place to change in %', change.signature;
    end if;
    execute replace(body, change.was, change.becomes);
  end loop;
end $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where
    (n.nspname, p.proname) in (('or_private','group_leaving_costs'),('or_private','group_places'),('or_private','group_taken'),('or_private','group_offer_until'),
      ('or_private','may_join_group'),('or_private','settle_group'),('or_private','reclaim_group_place'),('or_private','follow_group_people'),('or_private','follow_group'),
      ('or_private','follow_group_request'),('or_private','take_group_place'),('or_private','lock_trainee_group'),('or_private','group_state'),('or_private','check_group_sign_up'),
      ('or_private','group_sign_up'),('or_private','group_accept'),('or_private','group_leave'),('or_private','my_group_sessions'),('or_private','group_requests_of'),
      ('or_private','group_answer'),('or_private','calendar_group_sign_up'),('auth','stage_group_mail'),('auth','group_mail_content')) loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end $$;
grant execute on function or_private.group_sign_up(uuid), or_private.group_accept(uuid), or_private.group_leave(uuid,boolean), or_private.my_group_sessions(),
  or_private.group_requests_of(uuid[]), or_private.group_answer(uuid,boolean), or_private.calendar_group_sign_up(uuid,bigint,text,integer) to authenticated;
grant execute on function auth.stage_group_mail(integer,timestamptz), auth.group_mail_content(uuid,timestamptz) to or_identity;
