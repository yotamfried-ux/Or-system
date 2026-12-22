-- Keep one filter definition for pages, counts and exports. Only the private
-- definer wrappers have permission to call this inlinable invoker function.
-- Unused columns (notably the two activity probes) can then be pruned by PG.
create function or_private.roster_candidates(
  p_filters jsonb, p_coach uuid, p_ids uuid[], today date
) returns table (
  relationship_id uuid, trainee_id uuid, coach_id uuid, active boolean,
  attention boolean, ending boolean, name text, email text, phone text,
  status text, restricted boolean, tier text, plan_title text, plan_code text,
  membership_id uuid, starts_on date, ends_on date, days_to_expiry int,
  remaining_sessions int, last_activity_at timestamptz, joined_at timestamptz, ended_at timestamptz
) language sql stable security invoker as $$
  with base as (
    select r.id as relationship_id, r.trainee_id,r.coach_id, r.active, r.created_at, r.closed_at,
      coalesce(o.full_name, p.display_name) as name, o.email, o.phone,
      m.id as membership_id, m.tier, m.status as membership_status, m.starts_on, m.ends_on, m.remaining_sessions,
      pl.title as plan_title, pl.code as plan_code,
      exists (select 1 from public.membership_freezes f where f.membership_id = m.id and f.cancelled_at is null
        and f.starts_on <= today and f.ends_on > today) as frozen,
      exists (select 1 from public.booking_restrictions b where b.relationship_id = r.id and b.lifted_at is null
        and b.starts_at <= now() and (b.ends_at is null or b.ends_at > now())) as restricted,
      greatest(
        (select max(s.finished_at) from public.workout_sessions s where s.relationship_id = r.id),
        (select max(c.submitted_at) from public.checkins c where c.relationship_id = r.id)) as last_activity_at
    from public.coach_trainees r
    join public.profiles p on p.id = r.trainee_id
    left join public.onboarding o on o.relationship_id = r.id
    left join lateral (
      select * from public.memberships mm where mm.relationship_id = r.id
      order by (mm.status = 'active') desc, mm.starts_on desc, mm.id desc limit 1
    ) m on true
    left join public.plan_versions pv on pv.id = m.plan_version_id
    left join public.plans pl on pl.id = pv.plan_id
    where (p_ids is null or r.id=any(p_ids)) and (p_coach is null or (r.active and r.coach_id=p_coach))
  ), classified as (
    select b.*,
      case
        when not b.active then 'ended'
        when b.membership_id is null then 'onboarding'
        when b.membership_status = 'active' and b.frozen then 'frozen'
        when b.membership_status = 'active' and b.ends_on > today then 'active'
        else 'ended'
      end as status,
      case when b.membership_status = 'active' then b.ends_on - today end as days_to_expiry
    from base b
  )
  select c.relationship_id,c.trainee_id,c.coach_id,c.active,
    c.active and exists(select from public.notifications n where n.relationship_id=c.relationship_id
      and n.recipient_id=c.coach_id and n.read_at is null and n.kind in ('pain_reported','checkin_pain','checkin_low_score')),
    coalesce(c.active and c.membership_status='active' and (c.ends_on<=today+14 or c.remaining_sessions<=2),false),
    c.name,c.email,c.phone,c.status,c.restricted,c.tier,c.plan_title,c.plan_code,
    c.membership_id,c.starts_on,c.ends_on,c.days_to_expiry,c.remaining_sessions,
    c.last_activity_at,c.created_at,c.closed_at
  from classified c
  cross join (select nullif(btrim(p_filters->>'query'),'') q, p_filters->>'status' st,
    p_filters->>'tier' tier_filter, p_filters->>'plan_code' plan_filter,
    (p_filters->>'expiring_within_days')::int expiry) filters
  where (st is null or c.status = st)
    and (tier_filter is null or c.tier = tier_filter)
    and (plan_filter is null or c.plan_code = plan_filter)
    and (expiry is null or (c.days_to_expiry is not null and c.days_to_expiry between 0 and expiry))
    and (q is null or c.name ilike '%' || replace(replace(replace(q,'\','\\'),'%','\%'),'_','\_') || '%'
      or c.email ilike '%' || replace(replace(replace(q,'\','\\'),'%','\%'),'_','\_') || '%'
      or regexp_replace(coalesce(c.phone,''),'[^0-9]','','g') like '%' || case when q ~ '^[0-9+() -]+$' then nullif(regexp_replace(q,'[^0-9]','','g'),'') end || '%');
$$;
revoke all on function or_private.roster_candidates(jsonb,uuid,uuid[],date)
  from public,anon,authenticated,service_role;

create function or_private.validate_roster_filters(p_filters jsonb)
returns void language plpgsql stable set search_path='' as $$
declare
  q text := nullif(btrim(coalesce(p_filters->>'query','')), '');
  st text := p_filters->>'status';
  tier_filter text := p_filters->>'tier';
  expiry integer := (p_filters->>'expiring_within_days')::integer;
begin
  if st is not null and st not in ('active','frozen','onboarding','ended') then
    raise exception using errcode = '22023', message = 'invalid_filter';
  end if;
  if tier_filter is not null and tier_filter not in ('basic','premium','personal','group') then
    raise exception using errcode = '22023', message = 'invalid_filter';
  end if;
  if expiry is not null and expiry not between 0 and 366 then
    raise exception using errcode = '22023', message = 'invalid_filter';
  end if;
  if q is not null and char_length(q) > 100 then
    raise exception using errcode = '22023', message = 'invalid_filter';
  end if;
end $$;
revoke all on function or_private.validate_roster_filters(jsonb) from public,anon,authenticated,service_role;

create or replace function or_private.roster_details(p_filters jsonb,p_coach uuid,p_ids uuid[])
returns setof jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform or_private.validate_roster_filters(p_filters);
  return query select to_jsonb(c)
    from or_private.roster_candidates(p_filters,p_coach,p_ids,or_private.today()) c;
end $$;

create function or_private.matches_roster_quick(quick text, attention boolean, ending boolean, inactive boolean)
returns boolean language sql immutable security invoker as $$
  select case coalesce(quick,'all') when 'all' then true when 'attention' then attention
    when 'ending' then ending when 'inactive' then inactive else false end
$$;
revoke all on function or_private.matches_roster_quick(text,boolean,boolean,boolean)
  from public,anon,authenticated,service_role;

-- Materialize only keys for the requested ordering and relevant flags.
-- Contacts and exports keep an empty tail. The roster UI clamps stale offsets.
create function or_private.roster_window(
  filters jsonb, ordering text, actor uuid, requested int, page_size int, contacts boolean
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  quick text:=coalesce(filters->>'quick','all');
  as_of date:=or_private.today();
begin
  perform or_private.validate_roster_filters(filters);
  return (with keys as materialized (
    select relationship_id as id,not active as inactive,
      case when not contacts or quick='attention' then attention end as attention,
      case when not contacts or quick='ending' then ending end as ending,
      case when ordering='name' then name end as sort_name,
      case when ordering='last_activity' then last_activity_at end as activity,
      case when ordering='remaining_sessions' then remaining_sessions end as remaining,
      case when ordering='expiry' then ends_on end as expiry
    from or_private.roster_candidates(filters,actor,null,as_of)
  ), flagged as not materialized (
    select *,or_private.matches_roster_quick(quick,attention,ending,inactive) as matched from keys
  ), counts as (
    select count(*) filter(where matched) total,count(*) all_count,
      count(*) filter(where attention) attention,count(*) filter(where ending) ending,
      count(*) filter(where inactive) inactive from flagged
  ), meta as (
    select *,case when contacts then requested
      else least(requested,greatest(0,(total-1)/page_size*page_size)) end start_at from counts
  ), ids as materialized (
    select id,sort_name,activity,remaining,expiry from flagged where matched
    order by sort_name collate "C" nulls last,activity desc nulls last,
      remaining nulls last,expiry nulls last,id
    offset (select start_at from meta) limit page_size
  ), page as (
    select jsonb_agg(x - case when contacts then array['trainee_id','coach_id','attention','ending','active']
      else array['email','phone'] end order by sort_name collate "C" nulls last,
      activity desc nulls last,remaining nulls last,expiry nulls last,id) as items
    from or_private.roster_details('{}',actor,array(select id from ids)) x
    join ids on ids.id=(x->>'relationship_id')::uuid
  )
  select jsonb_build_object('total',total,'offset',start_at,'limit',page_size,
    'rows',coalesce(items,'[]'))
    || case when contacts then '{}'::jsonb else jsonb_build_object('counts',
      jsonb_build_object('all',all_count,'attention',attention,'ending',ending,'inactive',inactive)) end
  from meta cross join page);
end $$;
revoke all on function or_private.roster_window(jsonb,text,uuid,int,int,boolean)
  from public,anon,authenticated,service_role;

create or replace function or_private.roster_page(p_filters jsonb,p_sort text,p_offset integer,p_limit integer,p_owner boolean)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid;
begin
  if p_owner then perform or_private.require_owner(false);
  else
    if not coalesce(or_private.is_coach(),false) then raise sqlstate '42501' using message='coach_required'; end if;
    actor:=auth.uid();
  end if;
  if p_sort is null or p_sort not in ('name','last_activity','remaining_sessions','expiry')
      or p_filters->>'quick' not in ('all','attention','ending','inactive')
      or p_offset is null or p_offset<0 or p_limit is null or p_limit not between 1 and 200 then
    raise sqlstate '22023' using message='invalid_page';
  end if;
  if p_sort='name' and (coalesce(p_filters,'{}'::jsonb)-'quick')='{}'::jsonb then
    return or_private.roster_by_name(actor,p_filters->>'quick',p_offset,p_limit,false);
  end if;
  return or_private.roster_window(p_filters,p_sort,actor,p_offset,p_limit,false);
end $$;

CREATE OR REPLACE FUNCTION or_private.owner_customers(p_filters jsonb, p_sort text, p_offset integer, p_limit integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform or_private.require_owner(false);
  if p_sort is null or p_sort not in ('name','last_activity','remaining_sessions','expiry')
    or p_offset is null or p_offset < 0 or p_limit is null or p_limit not between 1 and 200 then
    raise exception using errcode = '22023', message = 'invalid_page';
  end if;

  if p_sort='name' and (coalesce(p_filters,'{}'::jsonb)-'quick')='{}'::jsonb then
    if coalesce(p_filters->>'quick','all')='all' then
      return (with ids as (
        select r.id
        from public.coach_trainees r join public.profiles p on p.id=r.trainee_id
        left join public.onboarding o on o.relationship_id=r.id
        order by coalesce(o.full_name,p.display_name) collate "C" nulls last,r.id
        offset p_offset limit p_limit
      ), page as (
        select x from or_private.roster_details('{}',null,array(select id from ids)) x
      )
      select jsonb_build_object(
        'total',(select count(*) from public.coach_trainees),'offset',p_offset,'limit',p_limit,
        'rows',coalesce((select jsonb_agg(x - array['trainee_id','coach_id','attention','ending','active']
          order by (x->>'name') collate "C" nulls last,x->>'relationship_id') from page),'[]')));
    end if;
    return or_private.roster_by_name(null,p_filters->>'quick',p_offset,p_limit,true);
  end if;
  return or_private.roster_window(p_filters,p_sort,null,p_offset,p_limit,true);
end;
$function$;

create or replace function or_private.owner_customers_count(p_filters jsonb default '{}'::jsonb)
returns bigint language plpgsql stable security definer set search_path='' as $$
declare
  as_of date:=or_private.today();
begin
  perform or_private.require_owner(false);
  if (coalesce(p_filters,'{}'::jsonb)-'quick')='{}'::jsonb and coalesce(p_filters->>'quick','all')='all' then
    return (select count(*) from public.coach_trainees);
  end if;
  perform or_private.validate_roster_filters(p_filters);
  return (select count(*) from or_private.roster_candidates(p_filters,null,null,as_of)
    where or_private.matches_roster_quick(p_filters->>'quick',attention,ending,not active));
end $$;

create or replace function or_private.request_export(p_job_id uuid, p_kind text, p_filters jsonb, p_columns text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  j or_private.export_jobs;
begin
  perform or_private.require_owner(false);
  perform pg_advisory_xact_lock(hashtextextended('export_owner:' || auth.uid()::text, 0));
  select * into j from or_private.export_jobs where id = p_job_id;
  if found and j.owner_id <> auth.uid() then
    raise exception using errcode = '42501', message = 'export_unavailable';
  end if;
  if found then
    if j.kind <> p_kind or j.filters <> p_filters or j.columns <> p_columns then
      raise exception using errcode = '23505', message = 'export_request_conflict';
    end if;
    return jsonb_build_object('id', j.id, 'state', j.state);
  end if;
  perform or_private.validate_workbook(p_kind,p_filters,p_columns);
  -- Validate filters through the same definitions used by the screen.
  begin
    if p_kind = 'customers' then
      perform or_private.validate_roster_filters(p_filters);
    else
      perform or_private.validate_period((p_filters->>'from')::date, (p_filters->>'to')::date);
      if p_filters ? 'tier' and (p_filters->>'tier') not in ('basic','premium','personal','group') then
        raise exception using errcode = '22023', message = 'invalid_export_scope';
      end if;
    end if;
  exception when invalid_datetime_format or datetime_field_overflow or invalid_text_representation then
    raise exception using errcode = '22023', message = 'invalid_export_scope';
  end;
  perform or_private.consume_rate('export_request', 5);
  if (select count(*) from or_private.export_jobs where owner_id = auth.uid() and state = 'generating'
      and created_at > now() - interval '10 minutes') >= 2 then
    raise exception using errcode = 'PT429', message = 'export_in_progress';
  end if;
  insert into or_private.export_jobs(id, owner_id, kind, filters, columns)
    values (p_job_id, auth.uid(), p_kind, p_filters, p_columns) returning * into j;
  perform or_private.audit_details(auth.uid(), 'export_requested', p_job_id, jsonb_build_object(
    'kind', p_kind, 'filter_keys', (select coalesce(jsonb_agg(k order by k), '[]'::jsonb) from jsonb_object_keys(p_filters) k),
    'columns', to_jsonb(p_columns)));
  return jsonb_build_object('id', j.id, 'state', j.state);
end;
$$;


create or replace function or_private.workbook_data(p_kind text,p_filters jsonb,p_columns text[])
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  part int:=coalesce((p_filters->>'part')::int,1);
  ordering text:=coalesce(p_filters->>'sort','name');
  dataset jsonb;
  page jsonb;
  total bigint;
  parts int;
  report jsonb;
  n int;
  result jsonb:=jsonb_build_object('kind',p_kind,'filters',p_filters,'columns',p_columns);
begin
  perform or_private.validate_workbook(p_kind,p_filters,p_columns);
  if p_kind='customers' then
    page:=or_private.roster_window(p_filters,ordering,null,(part-1)*500,500,true);
    total:=(page->>'total')::bigint;
    select coalesce(jsonb_agg(x-array['email','phone','relationship_id','membership_id'] order by pos),'[]')
      into dataset from jsonb_array_elements(page->'rows') with ordinality as rows(x,pos);
    result:=result||jsonb_build_object('rows',dataset,'total',total,'rowCount',jsonb_array_length(dataset));
    parts:=greatest(1,(total+499)/500);
  else
    report:=or_private.financial_slice((p_filters->>'from')::date,(p_filters->>'to')::date,p_filters->>'tier',500,
      jsonb_build_object('payments',part,'refunds',part,'outstanding',part,'by_plan',part));
    select greatest(1,(max(value::int)+499)/500),coalesce(sum(value::int),0),coalesce(sum(jsonb_array_length(report->key)),0)
      into parts,total,n from jsonb_each_text(report->'counts') where key=any(p_columns);
    if 'summary'=any(p_columns) then
      n:=n+4+7*(select count(*) from jsonb_object_keys(report->'by_currency'));
    end if;
    result:=result||jsonb_build_object('report',report,'total',total,'rowCount',n);
  end if;
  if part>parts then raise sqlstate '22023' using message='invalid_part'; end if;
  if parts>1 and not p_filters ? 'part' then raise sqlstate '22023' using message='export_requires_partition'; end if;
  return result||jsonb_build_object('parts',parts);
end $$;
create or replace function or_private.customer_detail(p_relationship_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  row jsonb;
begin
  perform or_private.require_owner(false);
  select x - array['trainee_id','coach_id','attention','ending','active'] into row
    from or_private.roster_details('{}',null,array[p_relationship_id]) x;
  if row is null then raise exception using errcode = '42501', message = 'customer_unavailable'; end if;
  return row || jsonb_build_object(
    'memberships', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'tier', m.tier, 'status', m.status,
        'starts_on', m.starts_on, 'ends_on', m.ends_on, 'remaining_sessions', m.remaining_sessions,
        'initial_sessions', m.initial_sessions, 'price_minor', m.price_minor, 'currency', m.currency) order by m.starts_on desc)
      from public.memberships m where m.relationship_id = p_relationship_id), '[]'::jsonb),
    'balances', coalesce((select jsonb_agg(to_jsonb(b)) from or_private.membership_balances_internal(or_private.today()) b
      where b.relationship_id = p_relationship_id), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(or_private.payment_json(p) order by p.received_on desc, p.id)
      from public.payment_records p where p.relationship_id = p_relationship_id), '[]'::jsonb),
    'unallocated_received', coalesce((select jsonb_object_agg(currency, total) from (
      select p.currency, sum(p.amount_minor) - coalesce(sum((select sum(r.amount_minor) from public.payment_refunds r
        where r.payment_id = p.id and r.reversed_at is null)),0) as total
      from public.payment_records p where p.relationship_id = p_relationship_id and p.membership_id is null
        and p.reversed_at is null group by p.currency) u), '{}'::jsonb),
    'restrictions', coalesce((select jsonb_agg(to_jsonb(b) - 'created_by' - 'lifted_by' order by b.created_at desc)
      from public.booking_restrictions b where b.relationship_id = p_relationship_id), '[]'::jsonb),
    'recent_sessions', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'scheduled_at', c.scheduled_at, 'state', c.state)
        order by c.scheduled_at desc)
      from (select * from public.calendar_workouts c where c.relationship_id = p_relationship_id
        order by c.scheduled_at desc limit 20) c), '[]'::jsonb)
  );
end;
$$;
