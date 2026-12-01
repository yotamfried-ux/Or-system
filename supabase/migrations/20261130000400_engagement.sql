-- R22–R29. Check-in scheduling, private communication and weekly coach summary.

create table public.checkin_schedules (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.profiles(id) on delete cascade,
  relationship_id uuid references public.coach_trainees(id) on delete cascade,
  tier text check (tier in ('basic','premium','personal','group')),
  cadence text not null check (cadence in ('weekly','fortnightly','monthly')),
  anchor_date date not null check (anchor_date between '2000-01-01' and '9999-12-31'),
  local_time time not null check (local_time < '24:00'),
  timezone text not null,
  enabled boolean not null default true,
  overdue_after_hours integer check (overdue_after_hours >= 1),
  effective_at timestamptz not null default now(),
  check ((relationship_id is null) <> (tier is null))
);

create unique index checkin_schedules_by_trainee on public.checkin_schedules(relationship_id)
  where relationship_id is not null;
create unique index checkin_schedules_by_tier on public.checkin_schedules(coach_id, tier)
  where tier is not null;

create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  relationship_id uuid not null references public.coach_trainees(id) on delete cascade,
  schedule_id uuid not null references public.checkin_schedules(id),
  scheduled_at timestamptz not null,
  scheduled_date date not null,
  timezone text not null,
  period_start date not null,
  overdue_at timestamptz,
  status text not null default 'pending' check (status in ('pending','overdue','submitted')),
  submitted_at timestamptz,
  average_steps numeric check (average_steps >= 0),
  weight_kg numeric check (weight_kg > 0),
  previous_weight_kg numeric check (previous_weight_kg > 0),
  planned_workouts integer check (planned_workouts >= 0),
  completed_workouts integer check (completed_workouts between 0 and planned_workouts),
  partial_workouts integer check (partial_workouts between 0 and planned_workouts - completed_workouts),
  protein_grams numeric check (protein_grams >= 0),
  scores jsonb,
  worked text,
  challenge text,
  pain boolean,
  pain_notes text,
  technique_media_id uuid references public.private_media(id) on delete set null,
  check ((status = 'submitted') = (submitted_at is not null)),
  check (period_start < scheduled_date),
  unique (relationship_id, scheduled_date)
);
create index checkins_overdue_pending on public.checkins(overdue_at) where status = 'pending';
create index checkins_history on public.checkins(relationship_id, scheduled_at desc);
create index checkins_schedule_fk on public.checkins(schedule_id);
create index checkins_media_fk on public.checkins(technique_media_id) where technique_media_id is not null;

create table or_private.checkin_receipts (
  checkin_id uuid primary key references public.checkins(id) on delete cascade,
  request_digest bytea not null check (octet_length(request_digest) = 32)
);

create table public.pain_reports (
  id uuid primary key default gen_random_uuid(),
  relationship_id uuid not null references public.coach_trainees(id) on delete cascade,
  operation_id uuid not null,
  calendar_workout_id uuid references public.calendar_workouts(id),
  notes text not null check (length(notes) between 1 and 2000 and btrim(notes) <> ''),
  created_at timestamptz not null default now(),
  unique (relationship_id, operation_id)
);
create index pain_reports_history on public.pain_reports(relationship_id, created_at desc);
create index pain_reports_workout_fk on public.pain_reports(calendar_workout_id) where calendar_workout_id is not null;

create table public.inactivity_rules (
  coach_id uuid primary key references public.profiles(id) on delete cascade,
  lookback_days integer check (lookback_days >= 1),
  effective_at timestamptz not null default now()
);

alter table public.checkin_schedules enable row level security;
alter table public.checkins enable row level security;
alter table public.pain_reports enable row level security;
alter table public.inactivity_rules enable row level security;
alter table or_private.checkin_receipts enable row level security;

revoke all on public.checkin_schedules, public.checkins, public.pain_reports, public.inactivity_rules,
  or_private.checkin_receipts from public, anon, authenticated;
grant select on public.checkin_schedules, public.checkins, public.pain_reports,
  public.inactivity_rules to authenticated;

create policy checkin_schedule_owner on public.checkin_schedules for select to authenticated
  using (coach_id = (select auth.uid()) and (select or_private.is_coach()));
create policy checkin_relationship_reads on public.checkins for select to authenticated
  using (or_private.can_access(relationship_id));
create policy pain_relationship_reads on public.pain_reports for select to authenticated
  using (or_private.can_access(relationship_id));
create policy inactivity_owner on public.inactivity_rules for select to authenticated
  using (coach_id = (select auth.uid()) and (select or_private.is_coach()));

create function or_private.valid_timezone(p_timezone text)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select from pg_catalog.pg_timezone_names
    where name = p_timezone and (name = 'UTC' or (name like '%/%' and name not like 'posix/%' and name not like 'right/%'))
  );
$$;

create function or_private.checkin_cadence_rank(p_cadence text)
returns integer language sql immutable strict set search_path = '' as $$
  select case p_cadence when 'weekly' then 1 when 'fortnightly' then 2 when 'monthly' then 3 end;
$$;

create function or_private.latest_checkin_slot(
  p_anchor date, p_local_time time, p_timezone text, p_cadence text, p_as_of timestamptz
)
returns timestamptz language plpgsql stable strict set search_path = '' as $$
declare
  local_date date := (p_as_of at time zone p_timezone)::date;
  elapsed_days integer := local_date - p_anchor;
  month_offset integer;
  step_days integer;
  slot_date date;
  slot_at timestamptz;
begin
  if elapsed_days < 0 then return null; end if;
  if p_cadence = 'monthly' then
    month_offset := (extract(year from local_date) - extract(year from p_anchor)) * 12
      + extract(month from local_date) - extract(month from p_anchor);
    slot_date := (p_anchor + make_interval(months => month_offset))::date;
    slot_at := (slot_date + p_local_time) at time zone p_timezone;
    if slot_at <= p_as_of then return slot_at; end if;
    if month_offset = 0 then return null; end if;
    slot_date := (p_anchor + make_interval(months => month_offset - 1))::date;
  else
    step_days := case when p_cadence = 'weekly' then 7 else 14 end;
    slot_date := p_anchor + (elapsed_days / step_days) * step_days;
    slot_at := (slot_date + p_local_time) at time zone p_timezone;
    if slot_at <= p_as_of then return slot_at; end if;
    slot_date := slot_date - step_days;
    if slot_date < p_anchor then return null; end if;
  end if;
  return (slot_date + p_local_time) at time zone p_timezone;
end;
$$;

create function or_private.configure_checkin(
  p_relationship_id uuid, p_tier text, p_cadence text, p_anchor_date date, p_local_time time,
  p_timezone text, p_enabled boolean, p_overdue_after_hours integer
)
returns public.checkin_schedules language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  row_result public.checkin_schedules;
  companion public.checkin_schedules;
begin
  if not or_private.is_coach() then raise exception 'coach_required' using errcode = '42501'; end if;
  if p_relationship_id is not null and not or_private.is_relationship_coach(p_relationship_id) then
    raise exception 'relationship_unavailable' using errcode = '42501';
  end if;
  if (p_relationship_id is null) = (p_tier is null)
    or (p_tier is not null and p_tier not in ('basic','premium','personal','group'))
    or or_private.checkin_cadence_rank(p_cadence) is null
    or p_anchor_date is null or p_anchor_date not between '2000-01-01' and '9999-12-31'
    or p_local_time is null or p_local_time >= '24:00'
    or not or_private.valid_timezone(p_timezone) or p_enabled is null
    or p_overdue_after_hours < 1
  then
    raise exception 'invalid_checkin_schedule' using errcode = '22023';
  end if;
  perform or_private.consume_rate('configure_checkin', 30);

  -- One coach lock serializes updates to Basic and Premium so both remain valid.
  perform pg_advisory_xact_lock(hashtextextended('checkin-config:' || actor::text, 0));
  if p_enabled and p_tier in ('basic','premium') then
    select * into companion from public.checkin_schedules
      where coach_id = actor and enabled and tier = case when p_tier = 'basic' then 'premium' else 'basic' end;
    if found and (
      (p_tier = 'basic' and or_private.checkin_cadence_rank(p_cadence) <= or_private.checkin_cadence_rank(companion.cadence))
      or (p_tier = 'premium' and or_private.checkin_cadence_rank(p_cadence) >= or_private.checkin_cadence_rank(companion.cadence))
    ) then
      raise exception 'premium_cadence_must_be_more_frequent' using errcode = '22023';
    end if;
  end if;

  select * into row_result from public.checkin_schedules
    where coach_id = actor and relationship_id is not distinct from p_relationship_id
      and tier is not distinct from p_tier;
  if not found then
    insert into public.checkin_schedules
      (coach_id, relationship_id, tier, cadence, anchor_date, local_time, timezone, enabled, overdue_after_hours)
      values (actor, p_relationship_id, p_tier, p_cadence, p_anchor_date, p_local_time, p_timezone, p_enabled, p_overdue_after_hours)
      returning * into row_result;
  elsif (row_result.cadence, row_result.anchor_date, row_result.local_time, row_result.timezone,
      row_result.enabled, row_result.overdue_after_hours)
    is distinct from (p_cadence, p_anchor_date, p_local_time, p_timezone, p_enabled, p_overdue_after_hours) then
    update public.checkin_schedules
      set cadence = p_cadence, anchor_date = p_anchor_date, local_time = p_local_time, timezone = p_timezone,
        enabled = p_enabled, overdue_after_hours = p_overdue_after_hours, effective_at = now()
      where id = row_result.id returning * into row_result;
  end if;
  perform or_private.audit('configure_checkin', p_relationship_id, row_result.id);
  return row_result;
end;
$$;

create function public.configure_checkin_v1(
  p_relationship_id uuid, p_tier text, p_cadence text, p_anchor_date date, p_local_time time,
  p_timezone text, p_enabled boolean, p_overdue_after_hours integer default null
)
returns public.checkin_schedules language sql set search_path = '' as $$
  select or_private.configure_checkin(p_relationship_id, p_tier, p_cadence, p_anchor_date, p_local_time,
    p_timezone, p_enabled, p_overdue_after_hours);
$$;

create function or_private.configure_inactivity(p_lookback_days integer)
returns public.inactivity_rules language plpgsql security definer set search_path = '' as $$
declare
  row_result public.inactivity_rules;
begin
  if not or_private.is_coach() then raise exception 'coach_required' using errcode = '42501'; end if;
  if p_lookback_days < 1 then raise exception 'invalid_lookback_days' using errcode = '22023'; end if;
  perform or_private.consume_rate('configure_inactivity', 30);
  insert into public.inactivity_rules(coach_id, lookback_days) values (auth.uid(), p_lookback_days)
    on conflict (coach_id) do update set lookback_days = excluded.lookback_days,
      effective_at = case when public.inactivity_rules.lookback_days is distinct from excluded.lookback_days
        then now() else public.inactivity_rules.effective_at end
    returning * into row_result;
  return row_result;
end;
$$;

create function public.configure_inactivity_v1(p_lookback_days integer)
returns public.inactivity_rules language sql set search_path = '' as $$
  select or_private.configure_inactivity(p_lookback_days);
$$;

create function or_private.run_engagement_jobs(p_as_of timestamptz)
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
      select r.id as relationship, r.trainee_id, s.*,
        or_private.latest_checkin_slot(s.anchor_date,s.local_time,s.timezone,s.cadence,p_as_of) as slot
      from public.coach_trainees r
      cross join lateral (
        select config.* from public.checkin_schedules config
        where config.coach_id = r.coach_id and (
          config.relationship_id = r.id or config.tier = or_private.current_tier(r.id)
        )
        order by (config.relationship_id is not null) desc limit 1
      ) s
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
      )
      order by d.slot, d.relationship limit 500
      on conflict (relationship_id, scheduled_date) do nothing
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
      where c.status = 'pending' and c.overdue_at <= p_as_of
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
      where r.active and or_private.current_tier(r.id) is not null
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

create function public.run_engagement_jobs()
returns jsonb language sql set search_path = '' as $$
  select or_private.run_engagement_jobs(now());
$$;

create function or_private.submit_checkin(p_checkin_id uuid, p_answers jsonb)
returns public.checkins language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  target public.checkins;
  relationship public.coach_trainees;
  weight numeric;
  steps numeric;
  protein numeric;
  mode text;
  pain_flag boolean;
  film_id uuid;
  digest bytea;
  ratings jsonb;
  previous_weight numeric;
  planned_count integer;
  completed_count integer;
  partial_count integer;
begin
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' or octet_length(p_answers::text) > 16000 then
    raise exception 'invalid_checkin_answers' using errcode = '22023';
  end if;
  digest := extensions.digest(p_answers::text, 'sha256');
  select * into target from public.checkins c
    where c.id = p_checkin_id and or_private.can_access(c.relationship_id) for update;
  select * into relationship from public.coach_trainees where id = target.relationship_id;
  if actor is null or relationship.trainee_id is distinct from actor then
    raise exception 'checkin_unavailable' using errcode = '42501';
  end if;
  if target.status = 'submitted' then
    if exists (select from or_private.checkin_receipts where checkin_id = target.id and request_digest = digest)
      then return target;
    end if;
    raise exception 'checkin_already_submitted' using errcode = '23505';
  end if;

  perform or_private.consume_rate('submit_checkin', 30);
  if (p_answers - array['weight_kg','average_steps','protein_grams','energy','sleep','load','recovery',
      'hunger','fullness','habits','pain','pain_notes','technique_media_id','worked','challenge']) <> '{}'::jsonb
    or jsonb_typeof(p_answers->'weight_kg') is distinct from 'number'
    or coalesce(jsonb_typeof(p_answers->'average_steps'),'null') not in ('number','null')
    or coalesce(jsonb_typeof(p_answers->'protein_grams'),'null') not in ('number','null')
    or jsonb_typeof(p_answers->'pain') is distinct from 'boolean'
    or coalesce(jsonb_typeof(p_answers->'pain_notes'),'null') not in ('string','null')
    or coalesce(jsonb_typeof(p_answers->'technique_media_id'),'null') not in ('string','null')
    or jsonb_typeof(p_answers->'worked') is distinct from 'string'
    or jsonb_typeof(p_answers->'challenge') is distinct from 'string'
    or length(p_answers->>'pain_notes') > 2000
    or length(btrim(p_answers->>'worked')) not between 1 and 2000
    or length(btrim(p_answers->>'challenge')) not between 1 and 2000
  then
    raise exception 'invalid_checkin_answers' using errcode = '22023';
  end if;
  if exists (
    select from unnest(array['energy','sleep','load','recovery','hunger','fullness','habits']) as scale(key)
    where jsonb_typeof(p_answers->scale.key) is distinct from 'number'
      or p_answers->>scale.key not in ('1','2','3','4','5')
  ) then
    raise exception 'invalid_checkin_scores' using errcode = '22023';
  end if;
  ratings := p_answers - array['weight_kg','average_steps','protein_grams','pain','pain_notes','technique_media_id','worked','challenge'];
  weight := (p_answers->>'weight_kg')::numeric;
  steps := (p_answers->>'average_steps')::numeric;
  protein := (p_answers->>'protein_grams')::numeric;
  pain_flag := (p_answers->>'pain')::boolean;
  if weight <= 0 or steps < 0 or protein < 0
    or (not pain_flag and nullif(btrim(p_answers->>'pain_notes'),'') is not null)
  then
    raise exception 'invalid_checkin_answers' using errcode = '22023';
  end if;

  mode := or_private.protein_mode(relationship.id);
  if mode = 'hidden' and protein is not null then
    raise exception 'protein_unavailable' using errcode = '22023';
  elsif mode in ('required','optional') and protein is null then
    select avg(p.grams) into protein from public.protein_entries p
    where p.relationship_id = relationship.id and p.consumed_on >= target.period_start and p.consumed_on < target.scheduled_date;
  end if;
  if mode = 'required' and protein is null then
    raise exception 'protein_required' using errcode = '22023';
  end if;

  if p_answers->>'technique_media_id' is not null then
    if (p_answers->>'technique_media_id') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
      raise exception 'invalid_technique_media' using errcode = '22023';
    end if;
    if not (select s.technique_video_available from or_private.nutrition_settings(relationship.id) s) then
      raise exception 'technique_media_unavailable' using errcode = '42501';
    end if;
    film_id := (p_answers->>'technique_media_id')::uuid;
    perform 1 from public.private_media m
    where m.id = film_id and m.relationship_id = relationship.id and m.owner_id = actor
      and m.kind = 'technique_video' and m.state = 'ready' and m.share_with_coach
    for share;
    if not found then raise exception 'technique_media_unavailable' using errcode = '42501'; end if;
  end if;

  if steps is null then
    select avg(m.steps) into steps from public.progress_metrics m
    where m.relationship_id = relationship.id and m.measured_on >= target.period_start and m.measured_on < target.scheduled_date;
  end if;
  select source.weight_kg into previous_weight
  from (
    select m.weight_kg, m.measured_on as measured_date, 0 as source_priority
    from public.progress_metrics m where m.relationship_id = relationship.id and m.measured_on < target.scheduled_date
    union all
    select c.weight_kg, (c.submitted_at at time zone target.timezone)::date, 1
    from public.checkins c where c.relationship_id = relationship.id and c.status = 'submitted'
      and c.scheduled_at < target.scheduled_at and (c.submitted_at at time zone target.timezone)::date < target.scheduled_date
  ) source
  where source.weight_kg is not null
  order by source.measured_date desc, source.source_priority desc limit 1;

  select count(*) filter (where w.state <> 'cancelled'),
    count(*) filter (where w.state = 'completed'), count(*) filter (where w.state = 'partial')
  into planned_count, completed_count, partial_count
  from public.calendar_workouts w where w.relationship_id = relationship.id
    and w.scheduled_at >= (target.period_start::timestamp at time zone target.timezone)
    and w.scheduled_at < (target.scheduled_date::timestamp at time zone target.timezone);

  update public.checkins set status = 'submitted', submitted_at = now(), weight_kg = weight,
    previous_weight_kg = previous_weight, average_steps = steps, protein_grams = protein, scores = ratings,
    planned_workouts = planned_count, completed_workouts = completed_count, partial_workouts = partial_count,
    pain = pain_flag, pain_notes = nullif(btrim(p_answers->>'pain_notes'),''),
    worked = btrim(p_answers->>'worked'), challenge = btrim(p_answers->>'challenge'), technique_media_id = film_id
  where id = target.id returning * into target;
  insert into or_private.checkin_receipts(checkin_id, request_digest) values (target.id, digest);
  perform or_private.audit('submit_checkin', relationship.id, target.id);

  perform or_private.notify(relationship.coach_id,relationship.id,'checkin_submitted','checkin-submitted:' || target.id::text);
  if exists (select from jsonb_each_text(ratings) rating where rating.value in ('1','2')) then
    perform or_private.notify(relationship.coach_id,relationship.id,'checkin_low_score','checkin-low-score:' || target.id::text,'attention');
  end if;
  if pain_flag then
    perform or_private.notify(relationship.coach_id,relationship.id,'checkin_pain','checkin-pain:' || target.id::text,'urgent');
  end if;
  return target;
end;
$$;

create function public.submit_checkin_v1(p_checkin_id uuid, p_answers jsonb)
returns public.checkins language sql set search_path = '' as $$
  select or_private.submit_checkin(p_checkin_id,p_answers);
$$;

create function or_private.report_pain(
  p_relationship_id uuid, p_operation_id uuid, p_calendar_workout_id uuid, p_notes text
)
returns public.pain_reports language plpgsql security definer set search_path = '' as $$
declare
  relationship public.coach_trainees;
  receipt public.pain_reports;
  notes text := btrim(p_notes);
begin
  select * into relationship from public.coach_trainees
  where id = p_relationship_id and trainee_id = auth.uid() and or_private.can_access(id);
  if not found then raise exception 'relationship_unavailable' using errcode = '42501'; end if;
  if p_operation_id is null or notes is null or length(notes) not between 1 and 2000 then
    raise exception 'invalid_pain_report' using errcode = '22023';
  end if;
  perform or_private.consume_rate('report_pain', 30);
  if p_calendar_workout_id is not null then
    perform 1 from public.calendar_workouts
    where id = p_calendar_workout_id and relationship_id = p_relationship_id for key share;
    if not found then raise exception 'workout_unavailable' using errcode = '42501'; end if;
  end if;
  insert into public.pain_reports(relationship_id,operation_id,calendar_workout_id,notes)
    values (p_relationship_id,p_operation_id,p_calendar_workout_id,notes)
    on conflict (relationship_id,operation_id) do nothing
    returning * into receipt;
  if found then
    perform or_private.audit('report_pain', relationship.id, receipt.id);
    perform or_private.notify(relationship.coach_id,relationship.id,'pain_reported',
      'pain-report:' || receipt.id::text,'urgent');
    return receipt;
  end if;
  select * into receipt from public.pain_reports
  where relationship_id = p_relationship_id and operation_id = p_operation_id;
  if (receipt.notes,receipt.calendar_workout_id) is distinct from (notes,p_calendar_workout_id) then
    raise exception 'operation_already_used' using errcode = '23505';
  end if;
  return receipt;
end;
$$;

create function public.report_pain_v1(
  p_relationship_id uuid, p_operation_id uuid, p_calendar_workout_id uuid, p_notes text
)
returns public.pain_reports language sql set search_path = '' as $$
  select or_private.report_pain(p_relationship_id,p_operation_id,p_calendar_workout_id,p_notes);
$$;

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  relationship_id uuid not null references public.coach_trainees(id) on delete cascade,
  sender_id uuid not null references public.profiles(id),
  client_message_id uuid not null,
  body text not null check (length(body) between 1 and 4000 and btrim(body) <> ''),
  created_at timestamptz not null default now(),
  unique (id,relationship_id),
  unique (relationship_id,sender_id,client_message_id)
);
create index chat_thread_history on public.chat_messages(relationship_id, created_at desc, id desc);
create index chat_messages_sender_fk on public.chat_messages(sender_id);

create table public.chat_mentions (
  message_id uuid not null,
  relationship_id uuid not null,
  ordinal integer not null check (ordinal between 1 and 20),
  kind text not null check (kind in ('exercise','workout')),
  exercise_id uuid references public.exercises(id) on delete cascade,
  calendar_workout_id uuid references public.calendar_workouts(id) on delete cascade,
  primary key (message_id,ordinal),
  foreign key (message_id,relationship_id) references public.chat_messages(id,relationship_id) on delete cascade,
  check (
    (kind = 'exercise' and exercise_id is not null and calendar_workout_id is null)
    or (kind = 'workout' and exercise_id is null and calendar_workout_id is not null)
  )
);
create index chat_mentions_relationship on public.chat_mentions(relationship_id, message_id);
create index chat_mentions_exercise_fk on public.chat_mentions(exercise_id) where exercise_id is not null;
create index chat_mentions_workout_fk on public.chat_mentions(calendar_workout_id) where calendar_workout_id is not null;

create table or_private.chat_message_receipts (
  message_id uuid primary key references public.chat_messages(id) on delete cascade,
  mentions jsonb not null
);

alter table public.chat_messages enable row level security;
alter table public.chat_mentions enable row level security;
alter table or_private.chat_message_receipts enable row level security;
revoke all on public.chat_messages, public.chat_mentions, or_private.chat_message_receipts from public, anon, authenticated;
grant select on public.chat_messages, public.chat_mentions to authenticated;

create policy chat_members_read on public.chat_messages for select to authenticated
  using (or_private.can_access(relationship_id));
create policy chat_available_mentions on public.chat_mentions for select to authenticated
  using (
    or_private.can_access(relationship_id) and (
      (kind = 'exercise' and or_private.relationship_can_mention_exercise(relationship_id,exercise_id))
      or (kind = 'workout' and exists (
        select from public.calendar_workouts w
        where w.id = chat_mentions.calendar_workout_id and w.relationship_id = chat_mentions.relationship_id
      ))
    )
  );

create function or_private.send_chat_message(
  p_relationship_id uuid, p_client_message_id uuid, p_body text, p_mentions jsonb
)
returns public.chat_messages language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  relationship public.coach_trainees;
  sent public.chat_messages;
  requested_mention record;
  mention_target uuid;
  mention_kind text;
  normalized_body text := btrim(p_body);
begin
  select * into relationship from public.coach_trainees
    where id = p_relationship_id and or_private.can_access(id);
  if not found then raise exception 'relationship_unavailable' using errcode = '42501'; end if;
  if p_client_message_id is null or normalized_body is null or length(normalized_body) not between 1 and 4000
    or p_mentions is null or jsonb_typeof(p_mentions) <> 'array' or octet_length(p_mentions::text) > 4000
  then
    raise exception 'invalid_message' using errcode = '22023';
  end if;
  if jsonb_array_length(p_mentions) > 20 then
    raise exception 'too_many_mentions' using errcode = '22023';
  end if;
  perform or_private.consume_rate('send_chat', 90);

  insert into public.chat_messages(relationship_id,sender_id,client_message_id,body)
    values (p_relationship_id,actor,p_client_message_id,normalized_body)
    on conflict (relationship_id,sender_id,client_message_id) do nothing
    returning * into sent;
  if not found then
    select * into sent from public.chat_messages
    where relationship_id = p_relationship_id and sender_id = actor and client_message_id = p_client_message_id;
    if sent.body is distinct from normalized_body or not exists (
      select from or_private.chat_message_receipts where message_id = sent.id and mentions = p_mentions
    ) then
      raise exception 'message_id_already_used' using errcode = '23505';
    end if;
    return sent;
  end if;

  for requested_mention in select * from jsonb_array_elements(p_mentions) with ordinality as item(value,ordinal)
  loop
    if jsonb_typeof(requested_mention.value) <> 'object' then
      raise exception 'invalid_mention' using errcode = '22023';
    end if;
    if (requested_mention.value - array['kind','id']) <> '{}'::jsonb
      or jsonb_typeof(requested_mention.value->'kind') is distinct from 'string'
      or jsonb_typeof(requested_mention.value->'id') is distinct from 'string'
      or (requested_mention.value->>'id') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    then
      raise exception 'invalid_mention' using errcode = '22023';
    end if;
    mention_kind := requested_mention.value->>'kind';
    mention_target := (requested_mention.value->>'id')::uuid;
    case mention_kind
      when 'exercise' then
        if not or_private.relationship_can_mention_exercise(p_relationship_id,mention_target) then
          raise exception 'mention_unavailable' using errcode = '42501';
        end if;
        insert into public.chat_mentions(message_id,relationship_id,ordinal,kind,exercise_id)
          values (sent.id,p_relationship_id,requested_mention.ordinal,mention_kind,mention_target);
      when 'workout' then
        perform 1 from public.calendar_workouts where id = mention_target and relationship_id = p_relationship_id for key share;
        if not found then raise exception 'mention_unavailable' using errcode = '42501'; end if;
        insert into public.chat_mentions(message_id,relationship_id,ordinal,kind,calendar_workout_id)
          values (sent.id,p_relationship_id,requested_mention.ordinal,mention_kind,mention_target);
      else
        raise exception 'invalid_mention' using errcode = '22023';
    end case;
  end loop;
  insert into or_private.chat_message_receipts(message_id,mentions) values (sent.id,p_mentions);
  perform or_private.notify(
    case when actor = relationship.coach_id then relationship.trainee_id else relationship.coach_id end,
    p_relationship_id,'chat_message','chat-message:' || sent.id::text
  );
  return sent;
end;
$$;

create function public.send_chat_message_v1(
  p_relationship_id uuid, p_client_message_id uuid, p_body text, p_mentions jsonb default '[]'
)
returns public.chat_messages language sql set search_path = '' as $$
  select or_private.send_chat_message(p_relationship_id,p_client_message_id,p_body,p_mentions);
$$;

create function or_private.coach_weekly_summary(
  p_week_start date, p_timezone text, p_after_relationship uuid, p_limit integer
)
returns table (
  relationship_id uuid, trainee_id uuid, planned_workouts bigint, completed_workouts bigint,
  partial_workouts bigint, last_workout_at timestamptz, open_checkins bigint, overdue_checkins bigint,
  unread_attention bigint, unread_urgent bigint, membership_tier text, membership_ends_on date
)
language plpgsql stable security definer set search_path = '' as $$
declare
  period_start timestamptz;
  period_end timestamptz;
begin
  if not or_private.is_coach() then raise exception 'coach_required' using errcode = '42501'; end if;
  if p_week_start is null or p_week_start not between '2000-01-01' and '9999-12-24'
    or not or_private.valid_timezone(p_timezone) or p_limit is null or p_limit not between 1 and 100
  then
    raise exception 'invalid_dashboard_query' using errcode = '22023';
  end if;
  period_start := p_week_start::timestamp at time zone p_timezone;
  period_end := (p_week_start + 7)::timestamp at time zone p_timezone;

  return query
  select r.id, r.trainee_id, workouts.planned, workouts.completed, workouts.partial, recent.last_finished,
    checkin_counts.open_count, checkin_counts.overdue_count, attention.attention_count, attention.urgent_count,
    or_private.current_tier(r.id), membership.ends_on
  from (
    select rr.id, rr.trainee_id from public.coach_trainees rr
    where rr.coach_id = auth.uid() and rr.active and (p_after_relationship is null or rr.id > p_after_relationship)
    order by rr.id limit p_limit
  ) r
  cross join lateral (
    select count(*) filter (where w.state <> 'cancelled') as planned,
      count(*) filter (where w.state = 'completed') as completed,
      count(*) filter (where w.state = 'partial') as partial
    from public.calendar_workouts w
    where w.relationship_id = r.id and w.scheduled_at >= period_start and w.scheduled_at < period_end
  ) workouts
  cross join lateral (
    select max(s.finished_at) as last_finished from public.workout_sessions s
    where s.relationship_id = r.id and s.state in ('completed','partial')
  ) recent
  cross join lateral (
    select count(*) filter (where c.status in ('pending','overdue')) as open_count,
      count(*) filter (where c.status = 'overdue') as overdue_count
    from public.checkins c where c.relationship_id = r.id
  ) checkin_counts
  cross join lateral (
    select count(*) filter (where n.urgency in ('attention','urgent')) as attention_count,
      count(*) filter (where n.urgency = 'urgent') as urgent_count
    from public.notifications n
    where n.relationship_id = r.id and n.recipient_id = auth.uid() and n.read_at is null
  ) attention
  left join lateral (
    select m.ends_on from public.memberships m
    where m.relationship_id = r.id and m.status = 'active' and m.starts_on <= (now() at time zone p_timezone)::date
    order by m.starts_on desc, m.id desc limit 1
  ) membership on true
  order by r.id;
end;
$$;

create function public.coach_weekly_summary_v1(
  p_week_start date, p_timezone text, p_after_relationship uuid default null, p_limit integer default 50
)
returns table (
  relationship_id uuid, trainee_id uuid, planned_workouts bigint, completed_workouts bigint,
  partial_workouts bigint, last_workout_at timestamptz, open_checkins bigint, overdue_checkins bigint,
  unread_attention bigint, unread_urgent bigint, membership_tier text, membership_ends_on date
)
language sql stable set search_path = '' as $$
  select * from or_private.coach_weekly_summary(p_week_start,p_timezone,p_after_relationship,p_limit);
$$;

revoke all on function
  or_private.valid_timezone(text),
  or_private.checkin_cadence_rank(text),
  or_private.latest_checkin_slot(date,time,text,text,timestamptz),
  or_private.configure_checkin(uuid,text,text,date,time,text,boolean,integer),
  or_private.configure_inactivity(integer),
  or_private.submit_checkin(uuid,jsonb),
  or_private.report_pain(uuid,uuid,uuid,text),
  or_private.send_chat_message(uuid,uuid,text,jsonb),
  or_private.coach_weekly_summary(date,text,uuid,integer),
  or_private.run_engagement_jobs(timestamptz),
  public.configure_checkin_v1(uuid,text,text,date,time,text,boolean,integer),
  public.configure_inactivity_v1(integer),
  public.submit_checkin_v1(uuid,jsonb),
  public.report_pain_v1(uuid,uuid,uuid,text),
  public.send_chat_message_v1(uuid,uuid,text,jsonb),
  public.coach_weekly_summary_v1(date,text,uuid,integer),
  public.run_engagement_jobs()
from public, anon, authenticated, service_role;

grant execute on function
  or_private.configure_checkin(uuid,text,text,date,time,text,boolean,integer),
  or_private.configure_inactivity(integer),
  or_private.submit_checkin(uuid,jsonb),
  or_private.report_pain(uuid,uuid,uuid,text),
  or_private.send_chat_message(uuid,uuid,text,jsonb),
  or_private.coach_weekly_summary(date,text,uuid,integer),
  public.configure_checkin_v1(uuid,text,text,date,time,text,boolean,integer),
  public.configure_inactivity_v1(integer),
  public.submit_checkin_v1(uuid,jsonb),
  public.report_pain_v1(uuid,uuid,uuid,text),
  public.send_chat_message_v1(uuid,uuid,text,jsonb),
  public.coach_weekly_summary_v1(date,text,uuid,integer)
to authenticated;

grant execute on function or_private.run_engagement_jobs(timestamptz), public.run_engagement_jobs() to service_role;
