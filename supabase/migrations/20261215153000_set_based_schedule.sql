-- Evaluate the local clock once per batch. Join only selected relationships.
create function or_private.measurement_for_ids(p_as_of timestamptz,p_ids uuid[])
returns table(rel uuid,recipient uuid,member uuid,kind text,days int,last_on date,due_on date,quiet boolean)
language sql stable security definer set search_path='' as $$
  with localtime_settings as materialized (
    select (p_as_of at time zone 'Asia/Jerusalem')::date d,
           or_private.measurement_quiet(p_as_of) quiet
  )
  select r.id,r.trainee_id,m.id,v.kind,v.days,v.last_on,coalesce(v.last_on+v.days,m.starts_on),
    c.quiet
  from unnest(p_ids) batch(id)
  join public.coach_trainees r on r.id=batch.id
  join public.memberships m on m.relationship_id=r.id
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
  where r.active and m.status='active' and m.starts_on<=c.d and c.d<m.ends_on
    and not exists(select from public.membership_freezes f where f.membership_id=m.id
      and f.cancelled_at is null and f.starts_on<=c.d and c.d<f.ends_on)
$$;
revoke all on function or_private.measurement_for_ids(timestamptz,uuid[]) from public,anon,authenticated,service_role;

create or replace function or_private.measurement_schedule(p_as_of timestamptz,p_rel uuid)
returns table(rel uuid,recipient uuid,member uuid,kind text,days int,last_on date,due_on date,quiet boolean)
language sql stable security definer set search_path='' as $$
  select * from or_private.measurement_for_ids(p_as_of,case when p_rel is null
    then array(select id from public.coach_trainees where active)
    else array[p_rel] end)
$$;

create or replace function or_private.deliver_measurements(p_as_of timestamptz)
returns int language plpgsql security definer set search_path='' as $$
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
    from or_private.measurement_for_ids(p_as_of,ids[1:batch_size])
    where not quiet and due_on<=(p_as_of at time zone 'Asia/Jerusalem')::date
    on conflict(recipient_id,relationship_id,kind,dedupe_key) do nothing;
  get diagnostics inserted=row_count;
  update or_private.measurement_cursor
    set after_id=case when cardinality(ids)>batch_size then ids[batch_size] end
    where singleton;
  return inserted;
end $$;
