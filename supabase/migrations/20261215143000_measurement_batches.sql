-- The position advances in the notification transaction. On rollback the same
-- window is retried. A new relationship below the cursor joins the next sweep.
create table or_private.measurement_cursor (
  singleton boolean primary key default true check (singleton),
  after_id uuid
);
alter table or_private.measurement_cursor enable row level security;
revoke all on or_private.measurement_cursor from public,anon,authenticated,service_role;
insert into or_private.measurement_cursor default values;

create function or_private.measurement_quiet(p_as_of timestamptz)
returns boolean language sql stable security definer set search_path='' as $$
  with local_clock as (
    select (p_as_of at time zone 'Asia/Jerusalem')::time t,
           (or_private.effective_setting('notifications',p_as_of)).settings->'quiet_hours' q
  ), bounds as (
    select t,coalesce((q->>'start')::time,'22:00') a,coalesce((q->>'end')::time,'08:00') b
    from local_clock
  )
  select case when a>b then t>=a or t<b else t>=a and t<b end from bounds
$$;
revoke all on function or_private.measurement_quiet(timestamptz) from public,anon,authenticated,service_role;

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
    from unnest(ids[1:batch_size]) r(id)
    cross join lateral or_private.measurement_schedule(p_as_of,r.id) s
    where not quiet and due_on<=(p_as_of at time zone 'Asia/Jerusalem')::date
    on conflict(recipient_id,relationship_id,kind,dedupe_key) do nothing;
  get diagnostics inserted=row_count;
  update or_private.measurement_cursor
    set after_id=case when cardinality(ids)>batch_size then ids[batch_size] end
    where singleton;
  return inserted;
end $$;
