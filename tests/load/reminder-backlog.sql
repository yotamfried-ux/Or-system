-- Disposable scale database only. The cursor, notices and test clock never
-- escape this transaction. The independent set comparison includes the tail.
\set ON_ERROR_STOP on
begin;
set local statement_timeout='60s';
set local timezone='UTC';
do $$ begin
  if current_database()<>'or_verify' or inet_server_addr()<>'127.0.0.1'::inet or
     not exists(select from scale_test.run where completed=trainees and trainees>=2000)
     then raise exception 'completed synthetic growth profile required'; end if;
end $$;
create temp table clock_probe as select (anchor+7+time '10:00') at time zone 'Asia/Jerusalem' as instant from scale_test.run;
-- Compare with the pre-batch eligibility query under the same snapshot.
create function pg_temp.schedule_reference(p_as_of timestamptz,p_rel uuid)
returns table(rel uuid,recipient uuid,member uuid,kind text,days int,last_on date,due_on date,quiet boolean)
language sql stable security invoker set search_path='' as $$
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
create temp table slots as
  select recipient,rel,'measurement_'||kind as category,member::text||':'||due_on::text as dedupe
  from clock_probe cross join lateral pg_temp.schedule_reference(instant,null)
  where not quiet and due_on<=(instant at time zone 'Asia/Jerusalem')::date;
create temp table measurements (batch int, delivered int, ms numeric);
do $$
declare
  t timestamptz := (select instant from clock_probe);
  i int := 0;
  sent int;
  started timestamptz;
begin
  if exists(select from public.notifications where kind like 'measurement_%') or
    (select count(*) from slots)<1000 then raise exception 'requires an unprocessed backlog'; end if;
  loop
    i:=i+1;
    started:=clock_timestamp();
    sent:=or_private.deliver_measurements(t);
    insert into measurements values(i,sent,round(extract(epoch from clock_timestamp()-started)*1000,2));
    if sent>2000 or i>100 then raise exception 'batch limit'; end if;
    exit when (select after_id is null from or_private.measurement_cursor);
  end loop;
  if exists(
    (select * from slots except all select recipient_id,relationship_id,kind,dedupe_key from public.notifications)
    union all
    (select recipient_id,relationship_id,kind,dedupe_key from public.notifications where kind like 'measurement_%'
     except all select * from slots)
  ) then raise exception 'notification set differs'; end if;
  for n in 1..i loop
    if or_private.deliver_measurements(t+interval '1 minute')<>0 then raise exception 'duplicate'; end if;
  end loop;
end $$;
select jsonb_build_object('batches',count(*),'due',(select count(*) from slots),'sent',sum(delivered),
  'peak',max(delivered),'durationMs',sum(ms),'p50',percentile_disc(.5) within group(order by ms),
  'p95',percentile_disc(.95) within group(order by ms),'p99',percentile_disc(.99) within group(order by ms),
  'fullReplayDuplicates',0) from measurements;
rollback;
