-- Default name ordering should not read two activity histories and serialize
-- a JSON object for every relationship just to return 25 rows. Build keys
-- with the same active-membership and quick-filter semantics, then hydrate
-- only selected IDs. Non-default filters retain the full source predicate.
create function or_private.roster_details(p_filters jsonb,p_coach uuid,p_ids uuid[])
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  q text := nullif(btrim(coalesce(p_filters->>'query','')), '');
  st text := p_filters->>'status';
  tier_filter text := p_filters->>'tier';
  plan_filter text := p_filters->>'plan_code';
  expiry integer := (p_filters->>'expiring_within_days')::integer;
  today date := or_private.today();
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
  return query
  with base as (
    select r.id as relationship_id, r.trainee_id,r.coach_id, r.active, r.created_at, r.closed_at,
      coalesce(o.full_name, p.display_name) as name, o.email, o.phone,
      m.id as membership_id, m.tier, m.status as membership_status, m.starts_on, m.ends_on, m.remaining_sessions,
      m.initial_sessions, pl.title as plan_title, pl.code as plan_code,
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
  select jsonb_build_object(
    'relationship_id', c.relationship_id,'trainee_id', c.trainee_id,'coach_id',c.coach_id,'active',c.active,
    'attention', c.active and exists(select from public.notifications n where n.relationship_id=c.relationship_id
      and n.recipient_id=c.coach_id and n.read_at is null and n.kind in ('pain_reported','checkin_pain','checkin_low_score')),
    'ending', coalesce(c.active and c.membership_status='active' and (c.ends_on<=today+14 or c.remaining_sessions<=2),false),
    'name', c.name, 'email', c.email, 'phone', c.phone,
    'status', c.status, 'restricted', c.restricted, 'tier', c.tier, 'plan_title', c.plan_title, 'plan_code', c.plan_code,
    'membership_id', c.membership_id, 'starts_on', c.starts_on, 'ends_on', c.ends_on,
    'days_to_expiry', c.days_to_expiry, 'remaining_sessions', c.remaining_sessions,
    'last_activity_at', c.last_activity_at, 'joined_at', c.created_at, 'ended_at', c.closed_at)
  from classified c
  where (st is null or c.status = st)
    and (tier_filter is null or c.tier = tier_filter)
    and (plan_filter is null or c.plan_code = plan_filter)
    and (expiry is null or (c.days_to_expiry is not null and c.days_to_expiry between 0 and expiry))
    and (q is null or c.name ilike '%' || replace(replace(replace(q,'\','\\'),'%','\%'),'_','\_') || '%'
      or c.email ilike '%' || replace(replace(replace(q,'\','\\'),'%','\%'),'_','\_') || '%'
      or regexp_replace(coalesce(c.phone,''),'[^0-9]','','g') like '%' || case when q ~ '^[0-9+() -]+$' then nullif(regexp_replace(q,'[^0-9]','','g'),'') end || '%');
end;
$$;

revoke all on function or_private.roster_details(jsonb,uuid,uuid[]) from public,anon,authenticated,service_role;

create or replace function or_private.roster_source(p_filters jsonb,p_coach uuid)
returns setof jsonb language sql stable security definer set search_path='' as $$
  select * from or_private.roster_details(p_filters,p_coach,null)
$$;

create function or_private.roster_by_name(actor uuid,quick text,requested int,page_size int,contacts boolean)
returns jsonb language sql stable security definer set search_path='' as $$
  with marked as (
    select r.id,coalesce(o.full_name,p.display_name) as name,not r.active as inactive,
      r.active and exists(select from public.notifications n
        where n.relationship_id=r.id and n.recipient_id=r.coach_id and n.read_at is null
          and n.kind in ('pain_reported','checkin_pain','checkin_low_score')) as attention,
      coalesce(r.active and (m.ends_on<=(select or_private.today())+14 or m.remaining_sessions<=2),false) as ending
    from public.coach_trainees r join public.profiles p on p.id=r.trainee_id
    left join public.onboarding o on o.relationship_id=r.id
    left join public.memberships m on m.relationship_id=r.id and m.status='active'
    where actor is null or (r.active and r.coach_id=actor)
  ), keys as materialized (
    select *,case coalesce(quick,'all') when 'all' then true when 'attention' then attention
      when 'ending' then ending when 'inactive' then inactive else false end matched from marked
  ), counts as (
    select count(*) filter(where matched) total,count(*) all_count,
      count(*) filter(where attention) attention,count(*) filter(where ending) ending,
      count(*) filter(where inactive) inactive from keys
  ), meta as (
    select *,case when contacts then requested
      else least(requested,greatest(0,(total-1)/page_size*page_size)) end start_at from counts
  ), ids as (
    select id from keys where matched order by name collate "C" nulls last,id
      offset (select start_at from meta) limit page_size
  ), page as (
    select x from or_private.roster_details('{}',actor,array(select id from ids)) x
  )
  select jsonb_build_object('total',total,'offset',start_at,'limit',page_size,
    'rows',coalesce((select jsonb_agg(x - case when contacts then array['trainee_id','coach_id','attention','ending','active']
      else array['email','phone'] end order by (x->>'name') collate "C" nulls last,x->>'relationship_id') from page),'[]'))
    || case when contacts then '{}'::jsonb else jsonb_build_object('counts',
      jsonb_build_object('all',all_count,'attention',attention,'ending',ending,'inactive',inactive)) end from meta
$$;
revoke all on function or_private.roster_by_name(uuid,text,int,int,boolean) from public,anon,authenticated,service_role;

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
  return (with src as materialized (select x, or_private.quick_match(x,p_filters->>'quick') matched
      from or_private.roster_source(p_filters,actor) x),
    counts as (select count(*) filter(where matched) total, count(*) all_count,
      count(*) filter(where or_private.quick_match(x,'attention')) attention,
      count(*) filter(where or_private.quick_match(x,'ending')) ending,
      count(*) filter(where or_private.quick_match(x,'inactive')) inactive from src),
    meta as (select *,least(p_offset,greatest(0,(total-1)/p_limit*p_limit)) start_at from counts),
    page as (select x from src where matched order by
      case when p_sort='name' then x->>'name' end collate "C" nulls last,
      case when p_sort='last_activity' then (x->>'last_activity_at')::timestamptz end desc nulls last,
      case when p_sort='remaining_sessions' then (x->>'remaining_sessions')::int end nulls last,
      case when p_sort='expiry' then x->>'ends_on' end nulls last,
      x->>'relationship_id' offset (select start_at from meta) limit p_limit)
    select jsonb_build_object('total',total,'offset',start_at,'limit',p_limit,
      'counts',jsonb_build_object('all',all_count,'attention',attention,'ending',ending,'inactive',inactive),
      'rows',coalesce((select jsonb_agg(x - array['email','phone']) from page),'[]')) from meta);
end $$;
CREATE OR REPLACE FUNCTION or_private.owner_customers(p_filters jsonb, p_sort text, p_offset integer, p_limit integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  rows jsonb;
  total bigint;
begin
  perform or_private.require_owner(false);
  if p_sort is null or p_sort not in ('name','last_activity','remaining_sessions','expiry')
    or p_offset is null or p_offset < 0 or p_offset > 100000 or p_limit is null or p_limit not between 1 and 200 then
    raise exception using errcode = '22023', message = 'invalid_page';
  end if;

  if p_sort='name' and (coalesce(p_filters,'{}'::jsonb)-'quick')='{}'::jsonb then
    return or_private.roster_by_name(null,p_filters->>'quick',p_offset,p_limit,true);
  end if;
  with r as (
    select x
    from or_private.customer_rows_internal(coalesce(p_filters, '{}'::jsonb)) x
  ),
  c as (
    select count(*) as cnt from r
  ),
  paged as (
    select r.x
    from r
    order by
      case when p_sort = 'name' then r.x->>'name' end collate "C" asc nulls last,
      case when p_sort = 'last_activity' then r.x->>'last_activity_at' end desc nulls last,
      case when p_sort = 'remaining_sessions' then (r.x->>'remaining_sessions')::integer end asc nulls last,
      case when p_sort = 'expiry' then r.x->>'ends_on' end asc nulls last,
      r.x->>'relationship_id'
    offset p_offset limit p_limit
  )
  select (select c.cnt from c), coalesce(jsonb_agg(paged.x), '[]'::jsonb)
  into total, rows
  from paged;

  return jsonb_build_object(
    'total', coalesce(total, 0),
    'offset', p_offset,
    'limit', p_limit,
    'rows', coalesce(rows, '[]'::jsonb)
  );
end;
$function$;
