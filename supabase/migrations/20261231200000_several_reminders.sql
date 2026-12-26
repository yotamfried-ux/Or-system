-- Any number of reminders before a workout, for everyone and for one trainee. Each has its own time, its own limit after
-- which it would be late, and is sent once.
-- A reminder is written as an ISO 8601 duration: P1D is the morning of the day before, PT2H is two hours before.

create function or_private.valid_leads(p_leads text[])
returns boolean language sql immutable set search_path = '' as $$
  select p_leads is not null and coalesce(array_ndims(p_leads), 1) = 1 and cardinality(p_leads) <= 5
    and (select count(*) = count(distinct x) and coalesce(bool_and(x is not null and case
        when x ~ '^P[1-9]\d?D$' then substring(x from '\d+')::int <= 14
        when x ~ '^PT[1-9]\d?H$' then substring(x from '\d+')::int <= 48
        -- Whole hours are written as hours, so that one time has one name.
        when x ~ '^PT[1-9]\d{1,2}M$' then substring(x from '\d+')::int between 15 and 179 and substring(x from '\d+')::int % 60 <> 0
        else false end), true) from unnest(p_leads) x)
$$;
-- The furthest first.
create function or_private.ordered_leads(p_leads text[])
returns text[] language sql immutable set search_path = '' as $$
  select coalesce(array_agg(x order by x::interval desc, x), '{}') from unnest(p_leads) x
$$;

alter table or_private.reminder_settings add column workout_leads text[] not null default '{P1D}'
  constraint reminder_settings_leads check (or_private.valid_leads(workout_leads));
update or_private.reminder_settings set workout_leads = case workout_lead when 'off' then '{}' when 'hours' then '{PT3H}' else '{P1D}' end::text[];
comment on column or_private.reminder_settings.workout_lead is 'The single choice of before workout_leads, kept for the application version that still reads it.';

-- What was chosen for one trainee. No row, or no leads: as for everyone. An empty list: no reminder before a workout.
create table or_private.trainee_reminders (
  relationship_id uuid primary key references public.coach_trainees(id) on delete cascade,
  workout_leads text[] constraint trainee_reminders_leads check (workout_leads is null or or_private.valid_leads(workout_leads)),
  revision integer not null check (revision > 0),
  updated_at timestamptz not null default now()
);
alter table or_private.trainee_reminders enable row level security;
revoke all on or_private.trainee_reminders from public, anon, authenticated, service_role;

create or replace function or_private.reminder_settings_of(p_coach uuid)
returns or_private.reminder_settings language sql stable security definer set search_path = '' as $$
  select coalesce((select s from or_private.reminder_settings s where s.coach_id = p_coach),
    row(p_coach,'day',true,true,true,0,now(),'{P1D}'::text[])::or_private.reminder_settings)
$$;

create function or_private.save_reminders(p_revision integer, p_leads text[], p_changes boolean, p_followup boolean, p_measurements boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v or_private.reminder_settings;
  v_leads text[];
begin
  if not or_private.is_coach() then raise exception using errcode = '42501', message = 'coach_required'; end if;
  if not or_private.valid_leads(p_leads) or num_nulls(p_revision, p_changes, p_followup, p_measurements) > 0 then
    raise exception using errcode = '22023', message = 'invalid_reminders';
  end if;
  v_leads := or_private.ordered_leads(p_leads);
  perform pg_advisory_xact_lock(hashtextextended('reminders:' || auth.uid(), 0));
  v := or_private.reminder_settings_of(auth.uid());
  -- The same choice sent twice is one choice.
  if (v.workout_leads, v.workout_changes, v.followup, v.measurements) is distinct from (v_leads, p_changes, p_followup, p_measurements) then
    if v.revision <> p_revision then raise exception using errcode = '40001', message = 'stale_revision'; end if;
    insert into or_private.reminder_settings as s (coach_id, workout_lead, workout_leads, workout_changes, followup, measurements, revision)
      values (auth.uid(), case when cardinality(v_leads) = 0 then 'off' when v_leads::text ~ 'D' then 'day' else 'hours' end,
        v_leads, p_changes, p_followup, p_measurements, p_revision + 1)
      on conflict (coach_id) do update set workout_lead = excluded.workout_lead, workout_leads = excluded.workout_leads,
        workout_changes = excluded.workout_changes, followup = excluded.followup, measurements = excluded.measurements,
        revision = excluded.revision, updated_at = now()
      returning * into v;
    perform or_private.audit_details(auth.uid(), 'reminder_settings_changed', auth.uid(), jsonb_build_object('revision', v.revision));
  end if;
  return to_jsonb(v) - 'coach_id' - 'updated_at';
end $$;

-- For the application version that serves during the deployment. It knows one choice, and touches the list only when
-- that choice is changed.
create or replace function or_private.save_reminder_settings(p_revision integer, p_lead text, p_changes boolean, p_followup boolean, p_measurements boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v or_private.reminder_settings;
begin
  if not or_private.is_coach() then raise exception using errcode = '42501', message = 'coach_required'; end if;
  if p_lead is null or p_lead not in ('off','day','hours') then raise exception using errcode = '22023', message = 'invalid_reminders'; end if;
  v := or_private.reminder_settings_of(auth.uid());
  return or_private.save_reminders(p_revision, case when p_lead = v.workout_lead then v.workout_leads
    when p_lead = 'off' then '{}' when p_lead = 'hours' then '{PT3H}' else '{P1D}' end::text[], p_changes, p_followup, p_measurements);
end $$;

-- The reminders of one trainee. With a revision it saves; without leads it goes back to what holds for everyone.
create function or_private.trainee_reminders(p_rel uuid, p_revision integer default null, p_leads text[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v or_private.trainee_reminders;
  v_leads text[];
begin
  if not coalesce(or_private.is_relationship_coach(p_rel), false) then
    raise exception using errcode = '42501', message = 'relationship_unavailable';
  end if;
  if p_revision is not null then
    if p_leads is not null then
      if not or_private.valid_leads(p_leads) then raise exception using errcode = '22023', message = 'invalid_reminders'; end if;
      v_leads := or_private.ordered_leads(p_leads);
    end if;
    perform pg_advisory_xact_lock(hashtextextended('reminders:' || p_rel, 0));
  end if;
  select * into v from or_private.trainee_reminders where relationship_id = p_rel;
  if p_revision is not null and v.workout_leads is distinct from v_leads then
    if p_revision <> coalesce(v.revision, 0) then raise exception using errcode = '40001', message = 'stale_revision'; end if;
    insert into or_private.trainee_reminders(relationship_id, workout_leads, revision) values (p_rel, v_leads, p_revision + 1)
      on conflict (relationship_id) do update set workout_leads = excluded.workout_leads, revision = excluded.revision, updated_at = now()
      returning * into v;
    perform or_private.audit_details(auth.uid(), 'trainee_reminders_changed', p_rel, jsonb_build_object('revision', v.revision));
  end if;
  return jsonb_build_object('revision', coalesce(v.revision, 0), 'own', v.workout_leads,
    'general', (or_private.reminder_settings_of(auth.uid())).workout_leads);
end $$;

-- When a workout is mentioned. Days: at nine in the morning, that many days before. Hours and minutes: exactly, and when
-- that is at night, two hours before the night begins.
create or replace function or_private.reminder_time(p_at timestamptz, p_lead text)
returns timestamptz language plpgsql stable security definer set search_path = '' as $$
declare
  v_local timestamp := timezone('Asia/Jerusalem', p_at);
  v_time timestamptz;
  v_quiet jsonb;
  v_start time; v_end time;
begin
  if p_lead ~ '^P\d+D$' then return timezone('Asia/Jerusalem', v_local::date - substring(p_lead from '\d+')::int + time '09:00'); end if;
  v_time := p_at - p_lead::interval;
  if not or_private.measurement_quiet(v_time) then return v_time; end if;
  v_quiet := (or_private.effective_setting('notifications', p_at)).settings->'quiet_hours';
  v_start := coalesce((v_quiet->>'start')::time, '22:00'); v_end := coalesce((v_quiet->>'end')::time, '08:00');
  v_local := timezone('Asia/Jerusalem', v_time);
  return timezone('Asia/Jerusalem', v_local::date - case when v_start > v_end and v_local::time < v_end then 1 else 0 end
    + v_start - interval '2 hours');
end $$;

-- The time of each reminder, and from when on it is too late for it: after half of the time that it gives, after its
-- day when it belongs to an earlier day, and in any case once the next reminder of the same workout is nearer.
create function or_private.workout_reminder_times(p_at timestamptz, p_leads text[])
returns table(lead text, due_at timestamptz, until_at timestamptz) language sql stable security definer set search_path = '' as $$
  with t as (select l, or_private.reminder_time(p_at, l) as due from unnest(p_leads) l)
  select t.l, t.due, least(p_at, t.due + ((select min(n.due) from t n where n.due > t.due) - t.due) / 2,
    case when t.l ~ '^PT' and t.due = p_at - t.l::interval then p_at - t.l::interval / 2
      else timezone('Asia/Jerusalem', timezone('Asia/Jerusalem', t.due)::date + 1 + time '00:00') end)
  from t
$$;

-- As before, with each reminder of a workout as a thing of its own.
create or replace function or_private.reminder_items(p_as_of timestamptz, p_ids uuid[])
returns table(rel uuid, trainee uuid, item_key text, kind text, subject_id uuid, due_at timestamptz, sent_by_coach boolean)
language sql stable security definer set search_path = '' as $$
  with people as (
    select r.id, r.trainee_id, s.followup, s.measurements, l.leads, (select max(x::interval) from unnest(l.leads) x) + interval '2 days' as reach
    from unnest(p_ids) x(id) join public.coach_trainees r on r.id = x.id
      cross join lateral or_private.reminder_settings_of(r.coach_id) s
      left join or_private.trainee_reminders t on t.relationship_id = r.id
      cross join lateral (select coalesce(t.workout_leads, s.workout_leads) as leads) l
    where r.active and or_private.service_entitled(r.id)
  )
  -- A workout without an hour of its own has nothing to be reminded of in time.
  select p.id, p.trainee_id, 'workout:' || w.id || ':' || extract(epoch from w.scheduled_at)::bigint || ':' || t.lead, 'workout', w.id, t.due_at, false
  from people p join public.calendar_workouts w on w.relationship_id = p.id
    cross join lateral or_private.workout_reminder_times(w.scheduled_at, p.leads) t
  where w.state = 'planned' and w.has_time and w.scheduled_at > p_as_of and w.scheduled_at < p_as_of + p.reach and t.until_at > p_as_of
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

-- What was already mentioned was mentioned by the one reminder that held until now.
update or_private.mail_items m set item_key = m.item_key || ':' || coalesce(s.workout_leads[1], 'P1D')
from public.coach_trainees r cross join lateral or_private.reminder_settings_of(r.coach_id) s
where r.id = m.relationship_id and m.kind = 'workout';

-- As before. Whether a reminder is late is now decided for each one in reminder_items.
create or replace function auth.stage_reminders(p_limit integer, p_as_of timestamptz default now())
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
        -- The coach is still changing it, or the message about the change already names this time.
        and (i.kind <> 'workout' or (
          not exists (select from or_private.workout_changes c where c.workout_id = i.subject_id and c.was_state is not null)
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

revoke all on function or_private.valid_leads(text[]), or_private.ordered_leads(text[]), or_private.workout_reminder_times(timestamptz,text[]),
  or_private.save_reminders(integer,text[],boolean,boolean,boolean), or_private.trainee_reminders(uuid,integer,text[])
  from public, anon, authenticated, service_role;
grant execute on function or_private.save_reminders(integer,text[],boolean,boolean,boolean),
  or_private.trainee_reminders(uuid,integer,text[]) to authenticated;
