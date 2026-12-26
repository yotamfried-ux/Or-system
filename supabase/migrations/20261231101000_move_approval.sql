-- A trainee moves a workout with Or: it stands at the new time at once, and waits for Or's approval. She approves, or
-- declines and it goes back. Everything that Or changes in such a workout herself is an answer too.
alter table public.calendar_workouts
  add column move_state text check (move_state in ('waiting','declined')),
  -- waiting: the time that Or knew, to go back to. declined: the time that she did not approve.
  add column move_from timestamptz check (isfinite(move_from)),
  add column move_asked_at timestamptz,
  add constraint calendar_workouts_move check ((move_state is null) = (move_from is null) and (move_state is null) = (move_asked_at is null));
create index calendar_workouts_waiting on public.calendar_workouts(relationship_id, move_asked_at) where move_state = 'waiting';
-- The session that a late move used, when that move was not approved.
alter table or_private.late_changes add column returned_at timestamptz;

-- Which requests have been written to Or, each new time once.
create table or_private.move_mails (
  workout_id uuid not null references public.calendar_workouts(id) on delete cascade,
  wanted timestamptz not null,
  mail_id uuid not null references auth.email_outbox(id) on delete cascade,
  primary key (workout_id, wanted)
);
create index move_mails_message on or_private.move_mails(mail_id);
alter table or_private.move_mails enable row level security;
revoke all on or_private.move_mails from public, anon, authenticated, service_role;

alter table auth.email_outbox drop constraint email_outbox_kind_check;
alter table auth.email_outbox add constraint email_outbox_kind_check check (kind in (
  'verification','verification_resend','invite','activation','password_reset','email_change_new','email_change_notice',
  'security_notice','reminder','workout_change','move_request'));

-- One place decides whether a change is a request, an answer, or neither, whichever command made it.
create function or_private.follow_move() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Set on purpose: a decline, or an undo.
  if (new.move_state, new.move_from) is distinct from (old.move_state, old.move_from) then return new; end if;
  if (new.scheduled_at, new.state, new.kind) is not distinct from (old.scheduled_at, old.state, old.kind) then return new; end if;
  if new.state = 'planned' and old.state = 'planned' and new.kind = 'coach' and new.scheduled_at <> old.scheduled_at
    and exists (select 1 from public.coach_trainees r where r.id = new.relationship_id and r.trainee_id = auth.uid()) then
    -- A second move before the answer still goes back to the time that Or knew.
    if old.move_state is distinct from 'waiting' then
      new.move_from := old.scheduled_at;
      new.move_asked_at := clock_timestamp();
    end if;
    new.move_state := 'waiting';
    if new.scheduled_at <> new.move_from then return new; end if;
  end if;
  new.move_state := null; new.move_from := null; new.move_asked_at := null;
  return new;
end;
$$;
create trigger move_request before update on public.calendar_workouts
for each row execute function or_private.follow_move();

-- The line on the home page goes with the request, and comes back when the answer is undone.
create function or_private.follow_move_notice() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.coach_trainees r where r.id = new.relationship_id and r.coach_id = auth.uid()) then
    update public.notifications n set read_at = case when new.move_state = 'waiting' then null else now() end
    where n.recipient_id = auth.uid() and (new.move_state = 'waiting' or n.read_at is null)
      and n.id in (select x.id from public.notifications x where x.relationship_id = new.relationship_id and x.recipient_id = auth.uid()
        and x.kind = 'booking_moved' and split_part(x.dedupe_key, ':', 2) = new.id::text
        order by split_part(x.dedupe_key, ':', 3)::bigint desc limit case when new.move_state = 'waiting' then 1 end);
  end if;
  return null;
end;
$$;
create trigger move_request_notice after update on public.calendar_workouts
for each row when ((old.move_state = 'waiting') is distinct from (new.move_state = 'waiting')) execute function or_private.follow_move_notice();

-- Late moves of one request: their sessions come back with a decline, and are used again when the decline is undone.
create function or_private.settle_late_moves(p_workout uuid, p_relationship_id uuid, p_since timestamptz, p_return boolean) returns void
language plpgsql set search_path = '' as $$
declare
  l or_private.late_changes;
  used public.membership_events;
begin
  for l in select * from or_private.late_changes c where c.workout = p_workout and c.moved_to is not null
    and c.recorded_at >= p_since - interval '1 minute' and (c.returned_at is null) = p_return order by c.revision for update loop
    if p_return then
      perform or_private.return_session(p_relationship_id, l.receipt);
      update or_private.late_changes set returned_at = now() where workout = l.workout and revision = l.revision;
    else
      select * into strict used from public.membership_events e
      where e.relationship_id = p_relationship_id and e.request_id = l.receipt and e.kind = 'session_used';
      update public.memberships set remaining_sessions = remaining_sessions - 1, revision = revision + 1
      where id = used.membership_id and remaining_sessions > 0;
      if not found then raise exception using errcode = 'PT409', message = 'session_balance_unavailable'; end if;
      l.receipt := gen_random_uuid();
      update or_private.late_changes set returned_at = null, receipt = l.receipt where workout = l.workout and revision = l.revision;
      insert into public.membership_events(membership_id, relationship_id, request_id, kind, data)
        values (used.membership_id, p_relationship_id, l.receipt, 'session_used', used.data);
    end if;
  end loop;
end;
$$;

-- Or's answer. "past": the earlier time is over, so she has to choose one. "busy": it is taken meanwhile.
create function or_private.calendar_answer_move(p_id uuid, p_revision bigint, p_approve boolean, p_force boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  w public.calendar_workouts;
  taken jsonb;
begin
  if p_approve is null then raise exception using errcode = '22023', message = 'invalid_settings'; end if;
  select * into w from public.calendar_workouts c where c.id = p_id and or_private.is_relationship_coach(c.relationship_id) for update;
  if not found then raise exception using errcode = 'PT404', message = 'calendar_workout_not_found'; end if;
  -- The same answer again.
  if p_approve and w.revision = p_revision and w.state = 'planned' and w.move_state is null
    or not p_approve and w.revision = p_revision + 1 and w.move_state = 'declined' then return '{}'::jsonb; end if;
  if w.revision is distinct from p_revision or w.state <> 'planned' or w.move_state is distinct from 'waiting' then
    raise exception using errcode = 'PT409', message = 'move_request_changed';
  end if;
  if w.scheduled_at <= now() then raise exception using errcode = 'PT409', message = 'move_time_passed'; end if;
  if p_approve then
    update public.calendar_workouts set move_state = null, move_from = null, move_asked_at = null where id = w.id;
    perform or_private.audit('workout_move_approved', w.relationship_id, w.id);
    return '{}'::jsonb;
  end if;
  if w.move_from <= now() then return jsonb_build_object('past', true); end if;
  perform or_private.lock_coach_time(auth.uid());
  if p_force is not true then
    taken := or_private.first_conflict(auth.uid(), w.relationship_id, 'coach', array[w.move_from], w.duration_minutes, array[w.id]);
    if taken is not null then return taken; end if;
  end if;
  perform or_private.settle_late_moves(w.id, w.relationship_id, w.move_asked_at, true);
  update public.calendar_workouts set scheduled_at = w.move_from, move_state = 'declined', move_from = w.scheduled_at, revision = revision + 1 where id = w.id;
  perform or_private.audit('workout_move_declined', w.relationship_id, w.id);
  return jsonb_build_object('undo', jsonb_build_array(or_private.workout_before(w)));
end;
$$;

create or replace function or_private.workout_before(w public.calendar_workouts) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('id', w.id, 'revision', w.revision + 1, 'state', w.state, 'at', w.scheduled_at,
    'kind', w.kind, 'minutes', w.duration_minutes, 'has_time', w.has_time,
    'move_state', w.move_state, 'move_from', w.move_from, 'move_asked_at', w.move_asked_at)
$$;

-- One mail to a coach with everything that waits. At night only when a workout begins before the morning could help.
-- The text here is what is sent if nothing better can be written at the moment of sending.
create function auth.stage_move_requests(p_limit integer, p_as_of timestamptz default now())
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_coach record;
  v_mail uuid;
  v_count integer := 0;
  v_quiet boolean := or_private.measurement_quiet(p_as_of);
begin
  if p_limit is null or p_limit not between 1 and 1000 then raise exception using errcode = '22023', message = 'invalid_email_limit'; end if;
  if not pg_try_advisory_xact_lock(389124744) then return 0; end if;
  for v_coach in
    select r.coach_id, or_private.mail_address(r.coach_id, false) as email, array_agg(c.id) as ids
    from public.calendar_workouts c join public.coach_trainees r on r.id = c.relationship_id and r.active
    where c.move_state = 'waiting' and c.state = 'planned' and c.scheduled_at > p_as_of
      and not exists (select from or_private.move_mails m where m.workout_id = c.id and m.wanted = c.scheduled_at)
    group by r.coach_id having not v_quiet or bool_or(or_private.change_is_urgent(c, 'planned', c.move_from, true, p_as_of))
    order by min(c.move_asked_at) limit p_limit
  loop
    continue when v_coach.email is null;
    v_mail := gen_random_uuid();
    insert into auth.email_outbox(id, idempotency_key, kind, recipient_email, user_id, subject, body_text)
      values (v_mail, 'move_request:' || v_mail, 'move_request', v_coach.email, v_coach.coach_id, 'בקשה להעברת אימון מחכה לך',
        E'היי אור,\n\nיש בקשה להעברת אימון שמחכה לאישור שלך בלוח השנה.\n');
    insert into or_private.move_mails(workout_id, wanted, mail_id)
      select c.id, c.scheduled_at, v_mail from public.calendar_workouts c where c.id = any(v_coach.ids)
      on conflict do nothing;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- What such a mail says now, or null when all of it was answered.
create function auth.move_request_content(p_mail uuid, p_as_of timestamptz default now())
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('email', x.email, 'items', x.items) from (
    select or_private.mail_address(o.user_id, false) as email, (
      select jsonb_agg(jsonb_build_object('id', c.id, 'name', coalesce(nullif(btrim(p.display_name), ''), 'מתאמנת'),
        'was', c.move_from, 'at', c.scheduled_at) order by c.scheduled_at, c.id)
      from or_private.move_mails m join public.calendar_workouts c on c.id = m.workout_id and c.scheduled_at = m.wanted
        join public.coach_trainees r on r.id = c.relationship_id and r.active and r.coach_id = o.user_id
        join public.profiles p on p.id = r.trainee_id
      where m.mail_id = o.id and c.move_state = 'waiting' and c.state = 'planned' and c.scheduled_at > p_as_of) as items
    from auth.email_outbox o where o.id = p_mail and o.kind = 'move_request') x
  where x.email is not null and x.items is not null
$$;

revoke all on function or_private.follow_move(), or_private.follow_move_notice(), or_private.settle_late_moves(uuid,uuid,timestamptz,boolean),
  or_private.calendar_answer_move(uuid,bigint,boolean,boolean), auth.stage_move_requests(integer,timestamptz), auth.move_request_content(uuid,timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function or_private.calendar_answer_move(uuid,bigint,boolean,boolean) to authenticated;
grant execute on function auth.stage_move_requests(integer,timestamptz), auth.move_request_content(uuid,timestamptz) to or_identity;

do $$
declare change record; body text;
begin
  for change in select * from (values
    -- An undo puts a request back as it was, and with it the session that a late move had used.
    ('or_private.calendar_undo(jsonb)', 'has_time = coalesce((x ->> ''has_time'')::boolean, has_time), revision = revision + 1 where id = w.id;',
     'has_time = coalesce((x ->> ''has_time'')::boolean, has_time), revision = revision + 1,
        move_state = case when x ? ''move_state'' then x ->> ''move_state'' else move_state end,
        move_from = case when x ? ''move_state'' then (x ->> ''move_from'')::timestamptz else move_from end,
        move_asked_at = case when x ? ''move_state'' then (x ->> ''move_asked_at'')::timestamptz else move_asked_at end where id = w.id;
      if w.move_state = ''declined'' and x ->> ''move_state'' = ''waiting'' then
        perform or_private.settle_late_moves(w.id, w.relationship_id, w.move_asked_at, false);
      end if;'),
    -- The trainee's mail says that the new time was not approved, and not only that something moved.
    ('auth.reminder_content(uuid,timestamptz)', '''id'', w.id, ''was'', m.was_at,', '''id'', w.id, ''declined'', w.move_state is not distinct from ''declined'', ''was'', m.was_at,')
  ) c(signature, was, becomes) loop
    body := pg_get_functiondef(change.signature::regprocedure);
    if length(body) - length(replace(body, change.was, '')) <> length(change.was) then
      raise exception 'expected one place to change in %', change.signature;
    end if;
    execute replace(body, change.was, change.becomes);
  end loop;
end $$;
