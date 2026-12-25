-- Reminder and change e-mails to trainees. Everything here is decided again when a message is about to leave, so a
-- workout that moved, a questionnaire that was answered or a reminder that was turned off is never announced.
-- Messages wait in auth.email_outbox without a text: the application writes it at the moment of sending.

alter table auth.email_outbox drop constraint email_outbox_kind_check;
alter table auth.email_outbox add constraint email_outbox_kind_check check (kind in (
  'verification','verification_resend','invite','activation','password_reset','email_change_new','email_change_notice',
  'security_notice','reminder','workout_change'));

-- What the coach chose. Without a row the defaults of the approved plan hold: a day before, and everything on.
create table or_private.reminder_settings (
  coach_id uuid primary key references public.profiles(id) on delete cascade,
  workout_lead text not null default 'day' check (workout_lead in ('off','day','hours')),
  workout_changes boolean not null default true,
  followup boolean not null default true,
  measurements boolean not null default true,
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default now()
);
-- A trainee who turned reminders off. No row means on.
create table or_private.reminder_choices (
  trainee_id uuid primary key references public.profiles(id) on delete cascade,
  reminders boolean not null,
  updated_at timestamptz not null default now()
);
-- Workouts that the coach changed and nobody was told about yet, with the time that the trainee still has in mind.
create table or_private.workout_changes (
  workout_id uuid primary key references public.calendar_workouts(id) on delete cascade,
  relationship_id uuid not null references public.coach_trainees(id) on delete cascade,
  -- null: the workout itself is new, so there is nothing to take back.
  was_state text,
  was_at timestamptz,
  was_timed boolean not null default true,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now()
);
create index workout_changes_person on or_private.workout_changes(relationship_id, last_at);
-- What each message is about. The key allows each thing to be mentioned to a person once.
create table or_private.mail_items (
  trainee_id uuid not null references public.profiles(id) on delete cascade,
  item_key text not null check (char_length(item_key) between 1 and 200),
  mail_id uuid not null references auth.email_outbox(id) on delete cascade,
  relationship_id uuid not null references public.coach_trainees(id) on delete cascade,
  kind text not null check (kind in ('workout','checkin','weight','circumferences','photos','change')),
  subject_id uuid,
  was_state text,
  was_at timestamptz,
  was_timed boolean,
  created_at timestamptz not null default now(),
  primary key (trainee_id, item_key)
);
create index mail_items_message on or_private.mail_items(mail_id);
create index mail_items_person on or_private.mail_items(trainee_id, created_at desc);
create index mail_items_changes on or_private.mail_items(subject_id, created_at) where kind = 'change';
-- Addresses that a provider reported on, for the check before each reminder.
create index email_outbox_recipient_result on auth.email_outbox(lower(recipient_email), delivery_status, delivery_updated_at)
  where delivery_status in ('bounced','complained','delivered');

alter table or_private.reminder_settings enable row level security;
alter table or_private.reminder_choices enable row level security;
alter table or_private.workout_changes enable row level security;
alter table or_private.mail_items enable row level security;
revoke all on or_private.reminder_settings, or_private.reminder_choices, or_private.workout_changes, or_private.mail_items
  from public, anon, authenticated, service_role;

create function or_private.reminder_settings_of(p_coach uuid)
returns or_private.reminder_settings language sql stable security definer set search_path = '' as $$
  select coalesce((select s from or_private.reminder_settings s where s.coach_id = p_coach),
    row(p_coach,'day',true,true,true,0,now())::or_private.reminder_settings)
$$;

create function or_private.my_reminder_settings()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not or_private.is_coach() then raise exception using errcode = '42501', message = 'coach_required'; end if;
  return to_jsonb(or_private.reminder_settings_of(auth.uid())) - 'coach_id' - 'updated_at';
end $$;

create function or_private.save_reminder_settings(p_revision integer, p_lead text, p_changes boolean, p_followup boolean, p_measurements boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v or_private.reminder_settings;
begin
  if not or_private.is_coach() then raise exception using errcode = '42501', message = 'coach_required'; end if;
  if p_lead is null or p_lead not in ('off','day','hours') or num_nulls(p_revision, p_changes, p_followup, p_measurements) > 0 then
    raise exception using errcode = '22023', message = 'invalid_reminders';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('reminders:' || auth.uid(), 0));
  v := or_private.reminder_settings_of(auth.uid());
  -- The same choice sent twice is one choice.
  if (v.workout_lead, v.workout_changes, v.followup, v.measurements) is not distinct from (p_lead, p_changes, p_followup, p_measurements) then
    return to_jsonb(v) - 'coach_id' - 'updated_at';
  end if;
  if v.revision <> p_revision then raise exception using errcode = '40001', message = 'stale_revision'; end if;
  insert into or_private.reminder_settings as s values (auth.uid(), p_lead, p_changes, p_followup, p_measurements, p_revision + 1, now())
    on conflict (coach_id) do update set workout_lead = excluded.workout_lead, workout_changes = excluded.workout_changes,
      followup = excluded.followup, measurements = excluded.measurements, revision = excluded.revision, updated_at = now()
    returning * into v;
  perform or_private.audit_details(auth.uid(), 'reminder_settings_changed', auth.uid(), jsonb_build_object('revision', v.revision));
  return to_jsonb(v) - 'coach_id' - 'updated_at';
end $$;

create function or_private.my_reminders(p_on boolean default null)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not or_private.has_live_session() then raise exception using errcode = '42501', message = 'login_required'; end if;
  if p_on is not null then
    insert into or_private.reminder_choices(trainee_id, reminders) values (auth.uid(), p_on)
      on conflict (trainee_id) do update set reminders = excluded.reminders, updated_at = now();
  end if;
  return coalesce((select reminders from or_private.reminder_choices where trainee_id = auth.uid()), true);
end $$;
revoke all on function or_private.reminder_settings_of(uuid), or_private.my_reminder_settings(),
  or_private.save_reminder_settings(integer,text,boolean,boolean,boolean), or_private.my_reminders(boolean)
  from public, anon, authenticated, service_role;
grant execute on function or_private.my_reminder_settings(), or_private.save_reminder_settings(integer,text,boolean,boolean,boolean),
  or_private.my_reminders(boolean) to authenticated;

-- The signed link in a reminder. It changes this one choice and opens nothing.
create function auth.set_reminders(p_trainee uuid, p_on boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_on is null then raise exception using errcode = '22023', message = 'invalid_reminders'; end if;
  if not exists (select from public.profiles where id = p_trainee and role = 'trainee') then return false; end if;
  insert into or_private.reminder_choices(trainee_id, reminders) values (p_trainee, p_on)
    on conflict (trainee_id) do update set reminders = excluded.reminders, updated_at = now();
  return true;
end $$;

-- Remembers what a trainee knew before the coach's change. It reads the row as JSON, so a column that does not exist
-- yet (has_time) counts as "with an hour". It never refuses the change.
create function or_private.remember_workout_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_person public.coach_trainees;
  v_timed boolean;
begin
  if auth.uid() is null then return null; end if;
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
end $$;
revoke all on function or_private.remember_workout_change() from public, anon, authenticated, service_role;
create trigger workout_mail_change after insert or update on public.calendar_workouts
  for each row execute function or_private.remember_workout_change();

-- Where a reminder may go: an active, confirmed account that kept reminders on, whose address did not come back.
create function or_private.mail_address(p_trainee uuid, p_reminder boolean)
returns text language sql stable security definer set search_path = '' as $$
  select u.email from auth.users u
  where u.id = p_trainee and u.email_confirmed_at is not null and u.deleted_at is null
    and (u.banned_until is null or u.banned_until <= now())
    and (not p_reminder or not exists (select from or_private.reminder_choices c where c.trainee_id = u.id and not c.reminders))
    and not exists (select from auth.email_outbox o where lower(o.recipient_email) = lower(u.email) and o.delivery_status = 'complained')
    and not exists (select from auth.email_outbox o where lower(o.recipient_email) = lower(u.email) and o.delivery_status = 'bounced'
      and not exists (select from auth.email_outbox d where lower(d.recipient_email) = lower(u.email) and d.delivery_status = 'delivered'
        and d.delivery_updated_at > o.delivery_updated_at))
$$;

-- When a workout is mentioned. "day": at nine in the morning of the day before. "hours": three hours before, and when
-- that is at night, two hours before the night begins.
create function or_private.reminder_time(p_at timestamptz, p_lead text)
returns timestamptz language plpgsql stable security definer set search_path = '' as $$
declare
  v_local timestamp := timezone('Asia/Jerusalem', p_at);
  v_quiet jsonb;
  v_start time; v_end time;
begin
  if p_lead = 'day' then return timezone('Asia/Jerusalem', v_local::date - 1 + time '09:00'); end if;
  if p_lead is distinct from 'hours' then return null; end if;
  if not or_private.measurement_quiet(p_at - interval '3 hours') then return p_at - interval '3 hours'; end if;
  v_quiet := (or_private.effective_setting('notifications', p_at)).settings->'quiet_hours';
  v_start := coalesce((v_quiet->>'start')::time, '22:00'); v_end := coalesce((v_quiet->>'end')::time, '08:00');
  v_local := timezone('Asia/Jerusalem', p_at - interval '3 hours');
  return timezone('Asia/Jerusalem', v_local::date - case when v_start > v_end and v_local::time < v_end then 1 else 0 end
    + v_start - interval '2 hours');
end $$;

-- Everything that a reminder may mention now, for the relationships given. The same answer decides what is put in a
-- message and, when it leaves, whether that still stands.
create function or_private.reminder_items(p_as_of timestamptz, p_ids uuid[])
returns table(rel uuid, trainee uuid, item_key text, kind text, subject_id uuid, due_at timestamptz, sent_by_coach boolean)
language sql stable security definer set search_path = '' as $$
  with people as (
    select r.id, r.trainee_id, (or_private.reminder_settings_of(r.coach_id)).*
    from unnest(p_ids) x(id) join public.coach_trainees r on r.id = x.id
    where r.active and or_private.service_entitled(r.id)
  )
  -- A workout without an hour of its own has nothing to be reminded of in time.
  select p.id, p.trainee_id, 'workout:' || w.id || ':' || extract(epoch from w.scheduled_at)::bigint, 'workout', w.id,
    or_private.reminder_time(w.scheduled_at, p.workout_lead), false
  from people p join public.calendar_workouts w on w.relationship_id = p.id
  where p.workout_lead <> 'off' and w.state = 'planned' and (to_jsonb(w)->>'has_time') is distinct from 'false'
    and w.scheduled_at > p_as_of and w.scheduled_at < p_as_of + interval '3 days'
  union all
  select p.id, p.trainee_id, 'checkin:' || c.id, 'checkin', c.id, c.scheduled_at, c.requested_at is not null
  from people p join public.checkins c on c.relationship_id = p.id
  where p.followup and c.status = 'pending' and c.scheduled_at <= p_as_of
    and coalesce(c.overdue_at, c.scheduled_at + interval '48 hours') > p_as_of
    and (c.scheduled_date - c.period_start <> 7 or or_private.weekly_allowed(p.id))
  union all
  select p.id, p.trainee_id, m.kind || ':' || m.due_on, m.kind, null, timezone('Asia/Jerusalem', m.due_on::timestamp), false
  from or_private.measurement_due(p_as_of, (select array_agg(id) from people where measurements)) m join people p on p.id = m.rel
  where m.due_on <= timezone('Asia/Jerusalem', p_as_of)::date
$$;

-- Puts today's reminders in the queue: one message for a person, with everything that waits.
create function auth.stage_reminders(p_limit integer, p_as_of timestamptz default now())
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_today date := timezone('Asia/Jerusalem', p_as_of)::date;
  v_morning boolean := timezone('Asia/Jerusalem', p_as_of)::time >= '09:00';
  v_person record;
  v_mail uuid;
  v_count integer := 0;
begin
  if p_limit is null or p_limit not between 1 and 1000 then raise exception using errcode = '22023', message = 'invalid_email_limit'; end if;
  if or_private.measurement_quiet(p_as_of) or not pg_try_advisory_xact_lock(389124742) then return 0; end if;
  for v_person in
    with open as (
      select i.* from or_private.reminder_items(p_as_of, array(select id from public.coach_trainees where active)) i
      where not exists (select from or_private.mail_items m where m.trainee_id = i.trainee and m.item_key = i.item_key)
        and (i.kind <> 'workout' or (
          -- Too late to be a reminder, or a day that is already here when the reminder belongs to the day before.
          exists (select from public.calendar_workouts w where w.id = i.subject_id and w.scheduled_at > p_as_of + interval '30 minutes'
            and (timezone('Asia/Jerusalem', w.scheduled_at)::date > v_today
              or i.due_at >= timezone('Asia/Jerusalem', v_today::timestamp)))
          -- The coach is still changing it, or the message about the change already names this time.
          and not exists (select from or_private.workout_changes c where c.workout_id = i.subject_id and c.was_state is not null)
          and not exists (select from or_private.mail_items m where m.subject_id = i.subject_id and m.kind = 'change' and m.created_at >= i.due_at)))
    ), people as (
      select o.trainee, min(o.rel::text)::uuid as rel,
        -- A workout has its hour, and a questionnaire that the coach sent by hand goes out at once.
        bool_or(o.due_at <= p_as_of and (o.kind = 'workout' or o.sent_by_coach)) as now,
        bool_or(o.due_at <= p_as_of and o.kind <> 'workout') as waiting,
        bool_or(o.kind = 'workout' and o.due_at > p_as_of and timezone('Asia/Jerusalem', o.due_at)::date = v_today) as later,
        array_agg(o.item_key) filter (where o.due_at <= p_as_of) as keys
      from open o group by o.trainee
    )
    select p.trainee, p.rel, p.keys, a.email from people p cross join lateral (select or_private.mail_address(p.trainee, true) as email) a
    where a.email is not null and (p.now or (p.waiting and v_morning and not p.later
      -- The rest is mentioned once a day at the most, and joins a workout reminder that is still to come today.
      and not exists (select from or_private.mail_items m where m.trainee_id = p.trainee and m.kind <> 'change'
        and m.created_at >= timezone('Asia/Jerusalem', v_today::timestamp))))
    order by p.trainee limit p_limit
  loop
    v_mail := gen_random_uuid();
    insert into auth.email_outbox(id, idempotency_key, kind, recipient_email, user_id, subject, body_text)
      values (v_mail, 'reminder:' || v_mail, 'reminder', v_person.email, v_person.trainee, '', '');
    insert into or_private.mail_items(trainee_id, item_key, mail_id, relationship_id, kind, subject_id, created_at)
      select i.trainee, i.item_key, v_mail, i.rel, i.kind, i.subject_id, p_as_of
      from or_private.reminder_items(p_as_of, array[v_person.rel]) i
      where i.item_key = any(v_person.keys)
      on conflict (trainee_id, item_key) do nothing;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- Puts the coach's changes in the queue once nobody touched them for five minutes: one message for a person, also for a
-- whole series. A change that was taken back leaves nothing to tell.
create function auth.stage_workout_changes(p_limit integer, p_as_of timestamptz default now())
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_person record;
  v_mail uuid;
  v_count integer := 0;
begin
  if p_limit is null or p_limit not between 1 and 1000 then raise exception using errcode = '22023', message = 'invalid_email_limit'; end if;
  if or_private.measurement_quiet(p_as_of) or not pg_try_advisory_xact_lock(389124743) then return 0; end if;
  for v_person in
    select c.relationship_id as rel, r.trainee_id as trainee
    from or_private.workout_changes c join public.coach_trainees r on r.id = c.relationship_id
    group by 1, 2 having max(c.last_at) <= p_as_of - interval '5 minutes'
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

-- Is there something to tell about this workout: it differs from what the trainee knew, and its time is still ahead.
create function or_private.change_stands(w public.calendar_workouts, p_state text, p_at timestamptz, p_timed boolean, p_as_of timestamptz)
returns boolean language sql stable set search_path = '' as $$
  select case
    when w.state = 'cancelled' then p_state = 'planned' and p_at > p_as_of
    when w.state = 'planned' then w.scheduled_at > p_as_of and (p_state = 'cancelled' or w.scheduled_at <> p_at
      or p_timed is distinct from ((to_jsonb(w)->>'has_time') is distinct from 'false'))
    else false end
$$;

-- What a waiting message says now, or null when nothing in it stands any more.
create function auth.reminder_content(p_mail uuid, p_as_of timestamptz default now())
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_mail auth.email_outbox;
  v_email text;
  v_items jsonb;
begin
  select * into v_mail from auth.email_outbox where id = p_mail and kind in ('reminder','workout_change');
  if not found then return null; end if;
  v_email := or_private.mail_address(v_mail.user_id, v_mail.kind = 'reminder');
  if v_email is null then return null; end if;
  if v_mail.kind = 'reminder' then
    select jsonb_agg(jsonb_build_object('kind', m.kind, 'id', m.subject_id, 'at', w.scheduled_at,
        'self', (to_jsonb(w)->>'kind') is not distinct from 'self') order by w.scheduled_at nulls last, m.kind)
      into v_items
    from or_private.mail_items m
    join or_private.reminder_items(p_as_of, array(select distinct relationship_id from or_private.mail_items where mail_id = p_mail)) i
      on i.trainee = m.trainee_id and i.item_key = m.item_key
    left join public.calendar_workouts w on m.kind = 'workout' and w.id = m.subject_id
    where m.mail_id = p_mail;
  else
    select jsonb_agg(jsonb_build_object('kind', case when w.state = 'cancelled' then 'cancelled' when m.was_state = 'cancelled' then 'restored' else 'moved' end,
        'id', w.id, 'was', m.was_at, 'wasTimed', m.was_timed, 'at', w.scheduled_at, 'timed', (to_jsonb(w)->>'has_time') is distinct from 'false',
        'self', (to_jsonb(w)->>'kind') is not distinct from 'self') order by m.was_at, w.id)
      into v_items
    from or_private.mail_items m join public.calendar_workouts w on w.id = m.subject_id
    join public.coach_trainees r on r.id = m.relationship_id and r.active
    where m.mail_id = p_mail and (or_private.reminder_settings_of(r.coach_id)).workout_changes
      and or_private.change_stands(w, m.was_state, m.was_at, m.was_timed, p_as_of);
  end if;
  if v_items is null then return null; end if;
  return jsonb_build_object('email', v_email, 'user', v_mail.user_id, 'items', v_items);
end $$;

-- The version of the application that serves during the deployment does not know these messages and would send them
-- without a text. The function it calls leaves them alone; the new one asks for them, but never at night.
create function auth.claim_mail(p_limit integer, p_key text default null)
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
      and (o.kind not in ('reminder','workout_change') or not v_quiet)
    -- A link that someone waits for goes before a reminder.
    order by o.kind in ('reminder','workout_change'), o.next_attempt_at, o.created_at, o.id
    limit p_limit for update skip locked
  )
  update auth.email_outbox o set status = 'sending', attempts = o.attempts + 1, lease_id = gen_random_uuid(),
      locked_until = now() + interval '5 minutes', next_attempt_at = now() + interval '5 minutes'
    from picked where o.id = picked.id returning o.*;
end $$;

create or replace function auth.claim_email_batch(p_limit integer, p_key text)
returns setof auth.email_outbox language plpgsql security definer set search_path = '' as $$
begin
  if p_limit is null or p_limit not between 1 and 100 then
    raise sqlstate '22023' using message = 'invalid_email_limit';
  end if;
  with abandoned as (
    select id from auth.email_outbox
    where status='sending' and coalesce(locked_until,next_attempt_at)<=now()
      and attempts>=max_attempts and (p_key is null or idempotency_key=p_key)
    order by locked_until,id limit 100 for update skip locked
  )
  update auth.email_outbox o set status='dead_letter',lease_id=null,locked_until=null,
    last_error_code='LEASE_EXPIRED',last_error_class='unknown',dead_lettered_at=now(),
    delivery_status='failed',delivery_updated_at=now()
    from abandoned a where o.id=a.id;

  return query
  with picked as (
    select o.id from auth.email_outbox o
    where ((o.status in ('queued','failed') and o.next_attempt_at<=now())
       or (o.status='sending' and coalesce(o.locked_until,o.next_attempt_at)<=now()))
      and o.attempts<o.max_attempts and (p_key is null or o.idempotency_key=p_key)
      and o.kind not in ('reminder','workout_change')
    order by o.next_attempt_at,o.created_at,o.id
    limit p_limit for update skip locked
  )
  update auth.email_outbox o set status='sending', attempts=o.attempts+1, lease_id=gen_random_uuid(),
      locked_until=now()+interval '5 minutes', next_attempt_at=now()+interval '5 minutes'
    from picked where o.id=picked.id returning o.*;
end $$;

revoke all on function or_private.mail_address(uuid,boolean), or_private.reminder_time(timestamptz,text),
  or_private.reminder_items(timestamptz,uuid[]), or_private.change_stands(public.calendar_workouts,text,timestamptz,boolean,timestamptz),
  auth.set_reminders(uuid,boolean), auth.stage_reminders(integer,timestamptz), auth.stage_workout_changes(integer,timestamptz),
  auth.reminder_content(uuid,timestamptz), auth.claim_mail(integer,text) from public, anon, authenticated, service_role;
grant execute on function auth.set_reminders(uuid,boolean), auth.stage_reminders(integer,timestamptz),
  auth.stage_workout_changes(integer,timestamptz), auth.reminder_content(uuid,timestamptz), auth.claim_mail(integer,text) to or_identity;
