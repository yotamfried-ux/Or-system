-- A moved or cancelled workout that begins before the morning mail could help is told at night too.
-- Everything else keeps waiting for the end of the quiet hours.

-- The next moment at which the quiet hours end.
create function or_private.quiet_until(p_as_of timestamptz)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select timezone('Asia/Jerusalem', case when d + b > l then d + b else d + 1 + b end)
  from (select l, l::date d, coalesce(((or_private.effective_setting('notifications', p_as_of)).settings #>> '{quiet_hours,end}')::time, '08:00') b
    from (select timezone('Asia/Jerusalem', p_as_of) l) x) y
$$;

-- Whether a change that still stands touches a workout, at its old or its new time, that begins by two hours after the
-- quiet hours. An old time counts for a quarter of an hour after it passed: the message itself waits some minutes.
-- A workout without a clock time begins at no known moment, so it is never urgent.
create function or_private.change_is_urgent(w public.calendar_workouts, p_state text, p_at timestamptz, p_timed boolean, p_as_of timestamptz)
returns boolean language sql stable set search_path = '' as $$
  select coalesce(or_private.change_stands(w, p_state, p_at, p_timed, p_as_of) and (
    (p_state = 'planned' and p_timed and p_at > p_as_of - interval '15 minutes' and p_at <= t.until)
    or (w.state = 'planned' and (to_jsonb(w)->>'has_time') is distinct from 'false' and w.scheduled_at <= t.until)), false)
  from (select or_private.quiet_until(p_as_of) + interval '2 hours' as until) t
$$;
revoke all on function or_private.quiet_until(timestamptz),
  or_private.change_is_urgent(public.calendar_workouts,text,timestamptz,boolean,timestamptz) from public, anon, authenticated, service_role;

-- As before. At night only for a person with an urgent change, and then with all of that person's changes in one message.
create or replace function auth.stage_workout_changes(p_limit integer, p_as_of timestamptz default now())
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_person record;
  v_mail uuid;
  v_count integer := 0;
  v_quiet boolean := or_private.measurement_quiet(p_as_of);
begin
  if p_limit is null or p_limit not between 1 and 1000 then raise exception using errcode = '22023', message = 'invalid_email_limit'; end if;
  if not pg_try_advisory_xact_lock(389124743) then return 0; end if;
  for v_person in
    select c.relationship_id as rel, r.trainee_id as trainee
    from or_private.workout_changes c join public.coach_trainees r on r.id = c.relationship_id
      join public.calendar_workouts w on w.id = c.workout_id
    group by 1, 2 having max(c.last_at) <= p_as_of - interval '5 minutes'
      and (not v_quiet or bool_or(or_private.change_is_urgent(w, c.was_state, c.was_at, c.was_timed, p_as_of)))
    order by min(c.last_at) limit p_limit
  loop
    -- A change that commits now waits for the next run.
    perform 1 from or_private.workout_changes where relationship_id = v_person.rel order by workout_id for update;
    delete from or_private.workout_changes c using public.calendar_workouts w
      where w.id = c.workout_id and c.relationship_id = v_person.rel and (
        c.was_state is null or c.last_at < p_as_of - interval '1 day' or not or_private.change_stands(w, c.was_state, c.was_at, c.was_timed, p_as_of)
        or not exists (select from public.coach_trainees r where r.id = v_person.rel and r.active
          and (or_private.reminder_settings_of(r.coach_id)).workout_changes and or_private.mail_address(r.trainee_id, false) is not null));
    if not exists (select from or_private.workout_changes where relationship_id = v_person.rel) then continue; end if;
    v_mail := gen_random_uuid();
    insert into auth.email_outbox(id, idempotency_key, kind, recipient_email, user_id, subject, body_text)
      values (v_mail, 'workout_change:' || v_mail, 'workout_change', or_private.mail_address(v_person.trainee, false), v_person.trainee, '', '');
    with told as (delete from or_private.workout_changes where relationship_id = v_person.rel returning *)
    insert into or_private.mail_items(trainee_id, item_key, mail_id, relationship_id, kind, subject_id, was_state, was_at, was_timed, created_at)
      select v_person.trainee, 'change:' || t.workout_id || ':' || extract(epoch from t.first_at), v_mail, t.relationship_id, 'change',
        t.workout_id, t.was_state, t.was_at, t.was_timed, p_as_of
      from told t on conflict (trainee_id, item_key) do nothing;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- As before, and at night also a message with an urgent change.
create or replace function auth.claim_mail(p_limit integer, p_key text default null)
returns setof auth.email_outbox language plpgsql security definer set search_path = '' as $$
declare v_quiet boolean := or_private.measurement_quiet(now());
begin
  if p_limit is null or p_limit not between 1 and 100 then raise exception using errcode = '22023', message = 'invalid_email_limit'; end if;
  with abandoned as (
    select id from auth.email_outbox
    where status = 'sending' and coalesce(locked_until, next_attempt_at) <= now() and attempts >= max_attempts
      and (p_key is null or idempotency_key = p_key)
    order by locked_until, id limit 100 for update skip locked
  )
  update auth.email_outbox o set status = 'dead_letter', lease_id = null, locked_until = null, last_error_code = 'LEASE_EXPIRED',
    last_error_class = 'unknown', dead_lettered_at = now(), delivery_status = 'failed', delivery_updated_at = now()
    from abandoned a where o.id = a.id;
  return query
  with picked as (
    select o.id from auth.email_outbox o
    where ((o.status in ('queued','failed') and o.next_attempt_at <= now())
        or (o.status = 'sending' and coalesce(o.locked_until, o.next_attempt_at) <= now()))
      and o.attempts < o.max_attempts and (p_key is null or o.idempotency_key = p_key)
      and (o.kind not in ('reminder','workout_change') or not v_quiet or (o.kind = 'workout_change' and exists (
        select from or_private.mail_items m join public.calendar_workouts w on w.id = m.subject_id
        where m.mail_id = o.id and or_private.change_is_urgent(w, m.was_state, m.was_at, m.was_timed, now()))))
    -- A link that someone waits for goes before a reminder.
    order by o.kind in ('reminder','workout_change'), o.next_attempt_at, o.created_at, o.id
    limit p_limit for update skip locked
  )
  update auth.email_outbox o set status = 'sending', attempts = o.attempts + 1, lease_id = gen_random_uuid(),
      locked_until = now() + interval '5 minutes', next_attempt_at = now() + interval '5 minutes'
    from picked where o.id = picked.id returning o.*;
end $$;
