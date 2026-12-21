-- Append-only defaults per plan and overrides per relationship. A null
-- interval inherits the next level independently for each measurement.
create table or_private.measurement_cadence (
  plan_id uuid references public.plans(id),
  relationship_id uuid references public.coach_trainees(id),
  revision int not null check(revision>0),
  weight_days int check(weight_days between 1 and 365),
  circumference_days int check(circumference_days between 1 and 365),
  effective_at timestamptz not null default clock_timestamp(),
  actor uuid not null references public.profiles(id),
  check(num_nonnulls(plan_id,relationship_id)=1),
  unique nulls not distinct (plan_id,relationship_id,revision)
);
alter table or_private.measurement_cadence enable row level security;
revoke all on or_private.measurement_cadence from public,anon,authenticated,service_role;
create index measurement_person_version on or_private.measurement_cadence(relationship_id,revision desc) where relationship_id is not null;
create index measurement_plan_version on or_private.measurement_cadence(plan_id,revision desc) where plan_id is not null;
create index measurement_weight_last on public.progress_metrics(relationship_id,measured_on desc) where weight_kg is not null;
create index measurement_circ_last on public.progress_metrics(relationship_id,measured_on desc) where circumferences_cm<>'{}';

create function or_private.cadence_version(p_plan uuid,p_rel uuid,p_revision int default null,p_weight int default null,p_circ int default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v or_private.measurement_cadence;
begin
  if num_nonnulls(p_plan,p_rel)<>1 then raise sqlstate '22023' using message='invalid_scope'; end if;
  if p_plan is not null then perform or_private.require_owner(false);
  elsif not coalesce(or_private.is_relationship_coach(p_rel),false) then raise sqlstate '42501' using message='coach_required'; end if;
  if p_revision is not null then
    perform pg_advisory_xact_lock(hashtextextended('cadence:'||coalesce(p_plan,p_rel),0));
  end if;
  select * into v from or_private.measurement_cadence where plan_id=p_plan or relationship_id=p_rel order by revision desc limit 1;
  if p_revision is not null then
    if p_revision<>coalesce(v.revision,0) then raise sqlstate '40001' using message='stale_revision'; end if;
    insert into or_private.measurement_cadence(plan_id,relationship_id,revision,weight_days,circumference_days,actor)
      values(p_plan,p_rel,p_revision+1,p_weight,p_circ,auth.uid()) returning * into v;
    perform or_private.audit_details(auth.uid(),'measurement_cadence_changed',coalesce(p_plan,p_rel),jsonb_build_object('revision',v.revision));
  end if;
  return jsonb_build_object('revision',coalesce(v.revision,0),'weight',v.weight_days,'circ',v.circumference_days);
end $$;
revoke all on function or_private.cadence_version(uuid,uuid,int,int,int) from public,anon,service_role;
grant execute on function or_private.cadence_version(uuid,uuid,int,int,int) to authenticated;

create function or_private.measurement_schedule(p_as_of timestamptz,p_rel uuid)
returns table(rel uuid,recipient uuid,member uuid,kind text,days int,last_on date,due_on date,quiet boolean)
language sql stable security definer set search_path='' as $$
  with clock as (
    select (p_as_of at time zone 'Asia/Jerusalem')::date d,(p_as_of at time zone 'Asia/Jerusalem')::time t,
      (or_private.effective_setting('notifications',p_as_of)).settings->'quiet_hours' q
  ), localtime_settings as (
    select *,coalesce((q->>'start')::time,'22:00') a,coalesce((q->>'end')::time,'08:00') b from clock
  )
  select r.id,r.trainee_id,m.id,v.kind,v.days,v.last_on,coalesce(v.last_on+v.days,m.starts_on),
    case when c.a>c.b then c.t>=c.a or c.t<c.b else c.t>=c.a and c.t<c.b end
  from public.coach_trainees r join public.memberships m on m.relationship_id=r.id
  cross join localtime_settings c
  left join public.plan_versions pv on pv.id=m.plan_version_id
  left join lateral (select * from or_private.measurement_cadence where relationship_id=r.id and effective_at<=p_as_of
      order by revision desc limit 1) i on true
  left join lateral (select * from or_private.measurement_cadence where plan_id=pv.plan_id and effective_at<=p_as_of
      order by revision desc limit 1) p on true
  cross join lateral (values
    ('weight',coalesce(i.weight_days,p.weight_days,7),(select max(measured_on) from public.progress_metrics
      where relationship_id=r.id and measured_on<=c.d and weight_kg is not null)),
    ('circumferences',coalesce(i.circumference_days,p.circumference_days,30),(select max(measured_on) from public.progress_metrics
      where relationship_id=r.id and measured_on<=c.d and circumferences_cm<>'{}'))
  ) v(kind,days,last_on)
  where (p_rel is null or r.id=p_rel) and r.active and m.status='active' and m.starts_on<=c.d and c.d<m.ends_on
    and not exists(select from public.membership_freezes f where f.membership_id=m.id
      and f.cancelled_at is null and f.starts_on<=c.d and c.d<f.ends_on)
$$;
revoke all on function or_private.measurement_schedule(timestamptz,uuid) from public,anon,authenticated,service_role;

create function or_private.my_measurements(p_rel uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if p_rel is null or not coalesce(or_private.can_access(p_rel),false) then raise sqlstate '42501' using message='unavailable'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('kind',kind,'days',days,'last',last_on,'dueOn',due_on,
    'due',due_on<=or_private.today(),'quiet',quiet) order by kind desc)
    from or_private.measurement_schedule(now(),p_rel)),'[]');
end $$;
revoke all on function or_private.my_measurements(uuid) from public,anon,service_role;
grant execute on function or_private.my_measurements(uuid) to authenticated;

-- Dedupe by membership and due slot. Do not replay a backlog of missed days.
create function or_private.deliver_measurements(p_as_of timestamptz)
returns int language plpgsql security definer set search_path='' as $$
declare n int;
begin
  insert into public.notifications(recipient_id,relationship_id,kind,dedupe_key,urgency)
    select recipient,rel,'measurement_'||kind,member::text||':'||due_on::text,'normal'
    from or_private.measurement_schedule(p_as_of,null)
    where not quiet and due_on<=(p_as_of at time zone 'Asia/Jerusalem')::date
    on conflict(recipient_id,relationship_id,kind,dedupe_key) do nothing;
  get diagnostics n=row_count;
  return n;
end $$;
revoke all on function or_private.deliver_measurements(timestamptz) from public,anon,authenticated,service_role;
create or replace function public.run_engagement_jobs()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j jsonb:=or_private.run_engagement_jobs(now());
begin
  if (j->>'busy')::boolean then return j; end if;
  return j||jsonb_build_object('measurement_notices',or_private.deliver_measurements(now()));
end $$;
grant execute on function or_private.deliver_measurements(timestamptz) to service_role;
