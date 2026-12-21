-- A personal schedule chooses cadence only. The worker must recheck service
-- eligibility before creating a form and again before escalating an overdue one.
-- Use the supplied clock consistently for delayed runs and the Jerusalem date
-- used by current_tier. Active memberships are unique per relationship.
create function or_private.engagement_members(p_as_of timestamptz)
returns table(relationship_id uuid, tier text)
language sql stable set search_path='' as $$
  select m.relationship_id,m.tier
    from public.memberships m
    where m.status='active'
      and (p_as_of at time zone 'Asia/Jerusalem')::date >= m.starts_on
      and (p_as_of at time zone 'Asia/Jerusalem')::date < m.ends_on
      and not exists (
        select from public.membership_freezes f
          where f.membership_id=m.id and f.cancelled_at is null
            and (p_as_of at time zone 'Asia/Jerusalem')::date >= f.starts_on
            and (p_as_of at time zone 'Asia/Jerusalem')::date < f.ends_on
      )
$$;
revoke all on function or_private.engagement_members(timestamptz) from public,anon,authenticated,service_role;

create or replace function or_private.run_engagement_jobs(p_as_of timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
        select s.cadence where s.cadence<>'weekly' or member.tier='premium'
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
        and (c.scheduled_date-c.period_start<>7 or member.tier='premium')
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
$$;
