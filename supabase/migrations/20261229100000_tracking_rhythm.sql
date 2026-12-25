-- Follow-up questionnaires per trainee, and measurements every N days, weeks or months for weight, circumferences and
-- photos. What was saved before stays in force until the coach saves something newer.

-- 1. Follow-up. A questionnaire may be sent by hand, also when no schedule was ever saved.
alter table public.checkins alter column schedule_id drop not null;
alter table public.checkins add column requested_at timestamptz;
-- A weekly questionnaire belongs to PREMIUM. The coach may still choose it for one trainee, and then it stays.
alter table public.checkin_schedules add column any_plan boolean not null default false;

create function or_private.weekly_allowed(p_rel uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(or_private.current_tier(p_rel) = 'premium', false)
    or exists (select from public.checkin_schedules s where s.relationship_id = p_rel and s.any_plan and s.cadence = 'weekly')
$$;
create or replace function or_private.weekly_visible(rel uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select or_private.can_access(rel) and or_private.weekly_allowed(rel)
$$;
create or replace function or_private.weekly_entitlement() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.scheduled_date-new.period_start=7 and not or_private.weekly_allowed(new.relationship_id) then
    if tg_op='INSERT' then return null; end if;
    if new.status='submitted' then raise insufficient_privilege using message='premium_required'; end if;
  end if;
  return new;
end $$;
revoke all on function or_private.weekly_allowed(uuid) from public, anon, authenticated, service_role;

create function or_private.set_followup_personal(p_rel uuid, p_day date, p_hour time, p_cadence text, p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare schedule public.checkin_schedules;
begin
  schedule := or_private.configure_checkin(p_rel, null, p_cadence, p_day, p_hour, 'Asia/Jerusalem', p_enabled, 48);
  update public.checkin_schedules set also_monthly = (p_cadence = 'weekly'),
    any_plan = (p_cadence = 'weekly' and or_private.current_tier(p_rel) is distinct from 'premium')
  where id = schedule.id;
end $$;

-- Back to the schedule of everyone. Questionnaires that were already sent stay.
create function or_private.clear_followup_personal(p_rel uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if or_private.is_relationship_coach(p_rel) is not true then
    raise exception using errcode = '42501', message = 'relationship_unavailable';
  end if;
  update public.checkins set schedule_id = null
    where schedule_id in (select id from public.checkin_schedules where relationship_id = p_rel);
  delete from public.checkin_schedules where relationship_id = p_rel;
  perform or_private.audit('clear_checkin_schedule', p_rel, p_rel);
end $$;

-- One questionnaire now, of the kind that this trainee usually gets. One that still waits is not sent a second time.
create function or_private.send_followup_now(p_rel uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_schedule public.checkin_schedules;
  v_tier text := or_private.current_tier(p_rel);
  v_trainee uuid;
  v_kind text;
  v_today date := or_private.today();
  v_id uuid;
begin
  if or_private.is_relationship_coach(p_rel) is not true then
    raise exception using errcode = '42501', message = 'relationship_unavailable';
  end if;
  if v_tier is null then raise exception using errcode = 'PT409', message = 'followup_needs_membership'; end if;
  perform or_private.consume_rate('send_followup_now', 20);
  select trainee_id into v_trainee from public.coach_trainees where id = p_rel for update;
  select c.id into v_id from public.checkins c where c.relationship_id = p_rel and c.status = 'pending' and c.requested_at > now() - interval '1 minute';
  if found then return v_id; end if; -- the same press, sent twice
  if exists (select from public.checkins c where c.relationship_id = p_rel and c.status <> 'submitted'
      and coalesce(c.overdue_at, c.scheduled_at + interval '48 hours') > now()
      and (c.scheduled_date - c.period_start <> 7 or or_private.weekly_allowed(p_rel))) then
    raise exception using errcode = 'PT409', message = 'followup_already_waiting';
  end if;
  select * into v_schedule from public.checkin_schedules s where s.coach_id = auth.uid() and (s.relationship_id = p_rel or s.tier = v_tier)
    order by s.relationship_id nulls last limit 1;
  v_kind := case when v_schedule.cadence = 'weekly' and not or_private.weekly_allowed(p_rel) then 'monthly' else coalesce(v_schedule.cadence, 'monthly') end;
  insert into public.checkins(relationship_id, schedule_id, scheduled_at, scheduled_date, timezone, period_start, overdue_at, requested_at)
    values (p_rel, v_schedule.id, now(), v_today, 'Asia/Jerusalem',
      case v_kind when 'weekly' then v_today - 7 when 'fortnightly' then v_today - 14 else least(v_today - 28, (v_today - interval '1 month')::date) end,
      now() + interval '48 hours', now())
    on conflict do nothing returning id into v_id;
  if v_id is null then raise exception using errcode = 'PT409', message = 'followup_sent_today'; end if;
  perform or_private.notify(v_trainee, p_rel, 'checkin_due', 'checkin-due:' || v_id::text);
  perform or_private.audit('send_checkin_now', p_rel, v_id);
  return v_id;
end $$;

CREATE OR REPLACE FUNCTION or_private.run_engagement_jobs(p_as_of timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  pending record;
  created_count integer := 0;
  overdue_count integer := 0;
  inactivity_count integer := 0;
begin
  if not pg_try_advisory_xact_lock(389124741) then
    return jsonb_build_object('busy',true,'checkins_created',0,'checkins_overdue',0,'inactivity_notices',0);
  end if;

  -- Use the most recent due local slot. This recovers from outages within a cadence
  -- without sending a backlog of stale questionnaires after a long outage.
  for pending in
    with eligible as (
      select r.id as relationship, r.trainee_id,s.id,s.anchor_date,s.timezone,s.overdue_after_hours,s.effective_at,c.cadence,
        or_private.latest_checkin_slot(s.anchor_date,s.local_time,s.timezone,c.cadence,p_as_of) as slot
      from public.coach_trainees r
      join or_private.engagement_members(p_as_of) member on member.relationship_id=r.id
      cross join lateral (
        -- Separate indexed lookups, with a disabled override still winning.
        select config.* from (
          select c1.* from public.checkin_schedules c1
            where c1.coach_id=r.coach_id and c1.relationship_id=r.id
          union all
          select c2.* from public.checkin_schedules c2
            where c2.coach_id=r.coach_id and c2.tier=member.tier
        ) config
        order by (config.relationship_id is not null) desc limit 1
      ) s
      cross join lateral (
        select s.cadence where s.cadence<>'weekly' or member.tier='premium' or s.any_plan
        union all select 'monthly' where s.cadence='weekly' and s.also_monthly
      ) c
      where r.active and s.enabled
    ), dated as (
      select e.*, (e.slot at time zone e.timezone)::date as slot_date
      from eligible e where e.slot >= e.effective_at
    ), inserted as (
      insert into public.checkins(relationship_id, schedule_id, scheduled_at, scheduled_date, timezone, period_start, overdue_at)
      select d.relationship, d.id, d.slot, d.slot_date, d.timezone,
        case d.cadence
          when 'weekly' then d.slot_date - 7
          when 'fortnightly' then d.slot_date - 14
          else (d.anchor_date + make_interval(months => (
            (extract(year from d.slot_date) - extract(year from d.anchor_date)) * 12
            + extract(month from d.slot_date) - extract(month from d.anchor_date) - 1
          )::integer))::date
        end,
        d.slot + make_interval(hours => d.overdue_after_hours)
      from dated d
      where not exists (
        select from public.checkins c where c.relationship_id = d.relationship and c.scheduled_date = d.slot_date
          and (c.scheduled_date-c.period_start=7)=(d.cadence='weekly')
      )
      order by d.slot, d.relationship limit 500
      on conflict do nothing
      returning id, relationship_id
    )
    select i.id, i.relationship_id, r.trainee_id from inserted i
    join public.coach_trainees r on r.id = i.relationship_id
  loop
    perform or_private.notify(pending.trainee_id, pending.relationship_id, 'checkin_due',
      'checkin-due:' || pending.id::text);
    created_count := created_count + 1;
  end loop;

  for pending in
    with outdated as (
      select c.id from public.checkins c
      join public.coach_trainees r on r.id = c.relationship_id and r.active
      join or_private.engagement_members(p_as_of) member on member.relationship_id=r.id
      where c.status = 'pending' and c.overdue_at <= p_as_of
        and (c.scheduled_date-c.period_start<>7 or or_private.weekly_allowed(r.id))
      order by c.overdue_at,c.id limit 500 for update of c skip locked
    ), changed as (
      update public.checkins c set status = 'overdue'
      from outdated o where c.id = o.id returning c.id, c.relationship_id
    )
    select c.*, r.coach_id from changed c
    join public.coach_trainees r on r.id = c.relationship_id
  loop
    perform or_private.notify(pending.coach_id, pending.relationship_id, 'checkin_overdue',
      'checkin-overdue:' || pending.id::text,'attention');
    overdue_count := overdue_count + 1;
  end loop;

  for pending in
    select due.* from (
      select r.coach_id, r.id as relationship_id, first_missed.id as workout_id
      from public.coach_trainees r
      join or_private.engagement_members(p_as_of) member on member.relationship_id=r.id
      join public.inactivity_rules settings on settings.coach_id = r.coach_id and settings.lookback_days is not null
      cross join lateral (
        select max(s.finished_at) as most_recent_finish from public.workout_sessions s
        where s.relationship_id = r.id and s.state in ('completed','partial') and s.finished_at <= p_as_of
      ) recent
      cross join lateral (
        select c.id from public.calendar_workouts c
        where c.relationship_id = r.id and c.state = 'planned'
          and c.scheduled_at > greatest(settings.effective_at, recent.most_recent_finish)
          and c.scheduled_at <= p_as_of - make_interval(days => settings.lookback_days)
        order by c.scheduled_at, c.id limit 1
      ) first_missed
      where r.active
        and not exists (
          select from public.workout_sessions s
          where s.relationship_id = r.id and s.state = 'active'
            and s.started_at > p_as_of - make_interval(days => settings.lookback_days)
            and s.started_at <= p_as_of
        )
    ) due
    where not exists (
      select from public.notifications n
      where n.recipient_id = due.coach_id and n.dedupe_key = 'inactivity:' || due.workout_id::text
    )
    order by due.workout_id limit 500
  loop
    perform or_private.notify(pending.coach_id, pending.relationship_id, 'inactivity',
      'inactivity:' || pending.workout_id::text,'attention');
    inactivity_count := inactivity_count + 1;
  end loop;

  return jsonb_build_object('busy',false,'checkins_created',created_count,
    'checkins_overdue',overdue_count,'inactivity_notices',inactivity_count);
end;
$function$;


-- 2. Measurements.
create function or_private.valid_rhythm(p jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'object' and (p - array['weight','circumferences','photos']) = '{}'::jsonb and not exists (
    select from jsonb_each(p) e where not coalesce(
      jsonb_typeof(e.value) = 'object' and (e.value - array['every','unit']) = '{}'::jsonb and case e.value->>'unit'
        when 'off' then not e.value ? 'every'
        when 'day' then e.value->>'every' ~ '^[1-9][0-9]{0,2}$' and (e.value->>'every')::int <= 365
        when 'week' then e.value->>'every' ~ '^[1-9][0-9]?$' and (e.value->>'every')::int <= 52
        when 'month' then e.value->>'every' ~ '^[1-9][0-9]?$' and (e.value->>'every')::int <= 12
        else false end, false))
$$;
-- Append-only, like the older table: without a relationship it is the coach's default. A kind that is not named follows
-- the next level.
create table or_private.measurement_rhythm (
  coach_id uuid not null references public.profiles(id) on delete cascade,
  relationship_id uuid references public.coach_trainees(id) on delete cascade,
  revision integer not null check (revision > 0),
  rhythm jsonb not null check (or_private.valid_rhythm(rhythm)),
  effective_at timestamptz not null default clock_timestamp(),
  unique nulls not distinct (coach_id, relationship_id, revision)
);
alter table or_private.measurement_rhythm enable row level security;
revoke all on or_private.measurement_rhythm from public, anon, authenticated, service_role;
create index measurement_rhythm_person on or_private.measurement_rhythm(relationship_id, revision desc) where relationship_id is not null;

create function or_private.days_rhythm(p_weight int, p_circ int)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'weight', case when p_weight is not null then jsonb_build_object('every', p_weight, 'unit', 'day') end,
    'circumferences', case when p_circ is not null then jsonb_build_object('every', p_circ, 'unit', 'day') end))
$$;

-- What holds for a trainee (own) and what she would get without it (general). The order for each kind: the newest personal
-- choice, the older personal one, the coach's default, the older one of the plan, and then the beginning values.
create function or_private.rhythm_for(p_as_of timestamptz, p_ids uuid[])
returns table(rel uuid, own jsonb, general jsonb) language sql stable security definer set search_path = '' as $$
  select r.id,
    coalesce(mine.rhythm, or_private.days_rhythm(old.weight_days, old.circumference_days), '{}'),
    '{"weight":{"every":7,"unit":"day"},"circumferences":{"every":30,"unit":"day"},"photos":{"every":1,"unit":"month"}}'::jsonb
      || coalesce(or_private.days_rhythm(plan.weight_days, plan.circumference_days), '{}') || coalesce(everyone.rhythm, '{}')
  from unnest(p_ids) x(id) join public.coach_trainees r on r.id = x.id
  left join lateral (select v.rhythm from or_private.measurement_rhythm v where v.relationship_id = r.id and v.effective_at <= p_as_of
    order by v.revision desc limit 1) mine on true
  left join lateral (select v.* from or_private.measurement_cadence v where v.relationship_id = r.id and v.effective_at <= p_as_of
    order by v.revision desc limit 1) old on true
  left join lateral (select v.rhythm from or_private.measurement_rhythm v where v.coach_id = r.coach_id and v.relationship_id is null
    and v.effective_at <= p_as_of order by v.revision desc limit 1) everyone on true
  left join lateral (select pv.plan_id from public.memberships m join public.plan_versions pv on pv.id = m.plan_version_id
    where m.relationship_id = r.id and m.status = 'active' limit 1) bought on true
  left join lateral (select v.* from or_private.measurement_cadence v where v.plan_id = bought.plan_id and v.effective_at <= p_as_of
    order by v.revision desc limit 1) plan on true
$$;

create function or_private.measurement_due(p_as_of timestamptz, p_ids uuid[])
returns table(rel uuid, recipient uuid, member uuid, kind text, every int, unit text, last_on date, due_on date, quiet boolean)
language sql stable security definer set search_path = '' as $$
  with clock as materialized (
    select timezone('Asia/Jerusalem', p_as_of)::date d, or_private.measurement_quiet(p_as_of) quiet
  )
  select r.id, r.trainee_id, m.id, k.kind, (k.rule->>'every')::int, k.rule->>'unit', k.last_on,
    coalesce((k.last_on + make_interval(
      days => case k.rule->>'unit' when 'day' then (k.rule->>'every')::int when 'week' then 7 * (k.rule->>'every')::int else 0 end,
      months => case k.rule->>'unit' when 'month' then (k.rule->>'every')::int else 0 end))::date, m.starts_on),
    c.quiet
  from or_private.rhythm_for(p_as_of, p_ids) f
  join public.coach_trainees r on r.id = f.rel
  join public.memberships m on m.relationship_id = r.id
  cross join clock c
  cross join lateral (values
    ('weight', f.general || f.own, (select max(measured_on) from public.progress_metrics
      where relationship_id = r.id and measured_on <= c.d and weight_kg is not null)),
    ('circumferences', f.general || f.own, (select max(measured_on) from public.progress_metrics
      where relationship_id = r.id and measured_on <= c.d and circumferences_cm <> '{}')),
    -- A photo that was added later to the set of an earlier month belongs to that month.
    ('photos', f.general || f.own, (select max(least(timezone('Asia/Jerusalem', p.uploaded_at)::date,
        coalesce((p.photo_month + interval '1 month - 1 day')::date, 'infinity'::date))) from public.private_media p
      where p.relationship_id = r.id and p.kind = 'progress_photo' and p.state = 'ready' and p.uploaded_at <= p_as_of))
  ) v(kind, rules, last_on)
  cross join lateral (select v.kind, v.rules->v.kind as rule, v.last_on) k
  where r.active and m.status = 'active' and m.starts_on <= c.d and c.d < m.ends_on and k.rule->>'unit' <> 'off'
    and not exists (select from public.membership_freezes z where z.membership_id = m.id
      and z.cancelled_at is null and z.starts_on <= c.d and c.d < z.ends_on)
$$;

-- The previous version of the application reads weight and circumferences in days. It keeps working on the new rules.
create or replace function or_private.measurement_for_ids(p_as_of timestamptz, p_ids uuid[])
returns table(rel uuid, recipient uuid, member uuid, kind text, days int, last_on date, due_on date, quiet boolean)
language sql stable security definer set search_path = '' as $$
  select rel, recipient, member, kind, every * case unit when 'week' then 7 when 'month' then 30 else 1 end, last_on, due_on, quiet
  from or_private.measurement_due(p_as_of, p_ids) where kind in ('weight','circumferences')
$$;

create or replace function or_private.deliver_measurements(p_as_of timestamptz)
returns int language plpgsql security definer set search_path = '' as $$
declare
  previous uuid;
  ids uuid[];
  batch_size constant int := 1000;
  inserted int;
begin
  if p_as_of is null or not isfinite(p_as_of) then raise sqlstate '22023' using message='invalid_clock'; end if;
  if or_private.measurement_quiet(p_as_of) then return 0; end if;
  select after_id into previous from or_private.measurement_cursor where singleton for update skip locked;
  if not found then return 0; end if;
  select array(
    select id from public.coach_trainees
    where active and (previous is null or id>previous)
    order by id limit batch_size+1
  ) into ids;
  insert into public.notifications(recipient_id,relationship_id,kind,dedupe_key,urgency)
    select recipient,rel,'measurement_'||kind,member::text||':'||due_on::text,'normal'
    from or_private.measurement_due(p_as_of,ids[1:batch_size])
    where not quiet and due_on<=(p_as_of at time zone 'Asia/Jerusalem')::date
    on conflict(recipient_id,relationship_id,kind,dedupe_key) do nothing;
  get diagnostics inserted=row_count;
  update or_private.measurement_cursor
    set after_id=case when cardinality(ids)>batch_size then ids[batch_size] end
    where singleton;
  return inserted;
end $$;

create function or_private.my_tracking(p_rel uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if p_rel is null or not coalesce(or_private.can_access(p_rel), false) then
    raise exception using errcode = '42501', message = 'relationship_unavailable';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'every', every, 'unit', unit, 'last', last_on, 'dueOn', due_on,
      'due', due_on <= or_private.today(), 'quiet', quiet) order by array_position(array['weight','circumferences','photos'], kind))
    from or_private.measurement_due(clock_timestamp(), array[p_rel])), '[]');
end $$;

-- Reads or saves the coach's default (no relationship) or the choice for one trainee. An empty choice follows the default.
create function or_private.rhythm_version(p_rel uuid, p_revision int default null, p_rhythm jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v or_private.measurement_rhythm;
  v_own jsonb; v_general jsonb;
begin
  if p_rel is null then
    if not or_private.is_coach() then raise exception using errcode = '42501', message = 'coach_required'; end if;
  elsif not coalesce(or_private.is_relationship_coach(p_rel), false) then
    raise exception using errcode = '42501', message = 'relationship_unavailable';
  end if;
  if p_revision is not null then
    perform pg_advisory_xact_lock(hashtextextended('rhythm:' || coalesce(p_rel, auth.uid()), 0));
  end if;
  select * into v from or_private.measurement_rhythm where coach_id = auth.uid() and relationship_id is not distinct from p_rel
    order by revision desc limit 1;
  if p_revision is not null then
    if not coalesce(or_private.valid_rhythm(p_rhythm), false) then raise exception using errcode = '22023', message = 'invalid_rhythm'; end if;
    -- The same choice sent twice is one choice.
    if v.rhythm is distinct from p_rhythm then
      if p_revision <> coalesce(v.revision, 0) then raise exception using errcode = '40001', message = 'stale_revision'; end if;
      insert into or_private.measurement_rhythm(coach_id, relationship_id, revision, rhythm)
        values (auth.uid(), p_rel, p_revision + 1, p_rhythm) returning * into v;
      perform or_private.audit_details(auth.uid(), 'measurement_rhythm_changed', coalesce(p_rel, auth.uid()), jsonb_build_object('revision', v.revision));
    end if;
  end if;
  if p_rel is not null then
    select own, general into v_own, v_general from or_private.rhythm_for(clock_timestamp(), array[p_rel]);
  else
    v_own := '{"weight":{"every":7,"unit":"day"},"circumferences":{"every":30,"unit":"day"},"photos":{"every":1,"unit":"month"}}'::jsonb || coalesce(v.rhythm, '{}');
    v_general := '{}';
  end if;
  -- "saved" is what is written at this level. "plans" are the kinds that still follow a rhythm once saved for a plan,
  -- until a default for that kind is saved here.
  return jsonb_build_object('revision', coalesce(v.revision, 0), 'saved', coalesce(v.rhythm, '{}'), 'own', v_own, 'general', v_general,
    'plans', coalesce((select jsonb_agg(distinct k.kind) from or_private.measurement_cadence c
        cross join lateral (values ('weight', c.weight_days), ('circumferences', c.circumference_days)) k(kind, days)
      where p_rel is null and c.plan_id is not null and k.days is not null and not coalesce(v.rhythm, '{}') ? k.kind
        and c.revision = (select max(l.revision) from or_private.measurement_cadence l where l.plan_id = c.plan_id)), '[]'));
end $$;

revoke all on function or_private.valid_rhythm(jsonb), or_private.days_rhythm(int,int), or_private.rhythm_for(timestamptz,uuid[]),
  or_private.measurement_due(timestamptz,uuid[]), or_private.my_tracking(uuid), or_private.rhythm_version(uuid,int,jsonb),
  or_private.set_followup_personal(uuid,date,time,text,boolean), or_private.clear_followup_personal(uuid),
  or_private.send_followup_now(uuid) from public, anon, authenticated, service_role;
grant execute on function or_private.my_tracking(uuid), or_private.rhythm_version(uuid,int,jsonb),
  or_private.set_followup_personal(uuid,date,time,text,boolean), or_private.clear_followup_personal(uuid),
  or_private.send_followup_now(uuid) to authenticated;
