-- The client list can also be filtered by the way of training: face to face (personal and group plans) or online (Basic and Premium).
-- Both functions are the newest definitions, with only the tier filter widened.
CREATE OR REPLACE FUNCTION or_private.validate_roster_filters(p_filters jsonb)
 RETURNS void
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  q text := nullif(btrim(coalesce(p_filters->>'query','')), '');
  st text := p_filters->>'status';
  tier_filter text := p_filters->>'tier';
  expiry integer := (p_filters->>'expiring_within_days')::integer;
begin
  if st is not null and st not in ('active','frozen','onboarding','ended') then
    raise exception using errcode = '22023', message = 'invalid_filter';
  end if;
  if tier_filter is not null and tier_filter not in ('basic','premium','personal','group','frontal','online') then
    raise exception using errcode = '22023', message = 'invalid_filter';
  end if;
  if expiry is not null and expiry not between 0 and 366 then
    raise exception using errcode = '22023', message = 'invalid_filter';
  end if;
  if q is not null and char_length(q) > 100 then
    raise exception using errcode = '22023', message = 'invalid_filter';
  end if;
end $function$
;
CREATE OR REPLACE FUNCTION or_private.roster_candidates(p_filters jsonb, p_coach uuid, p_ids uuid[], today date)
 RETURNS TABLE(relationship_id uuid, trainee_id uuid, coach_id uuid, active boolean, attention boolean, ending boolean, name text, email text, phone text, status text, restricted boolean, tier text, plan_title text, plan_code text, membership_id uuid, starts_on date, ends_on date, days_to_expiry integer, remaining_sessions integer, last_activity_at timestamp with time zone, joined_at timestamp with time zone, ended_at timestamp with time zone)
 LANGUAGE sql
 STABLE
AS $function$
  with base as (
    select r.id as relationship_id, r.trainee_id,r.coach_id, r.active, r.created_at, r.closed_at,
      coalesce(o.full_name, p.display_name) as name, o.email, o.phone,
      m.id as membership_id, m.tier, m.status as membership_status, m.starts_on, m.ends_on, m.remaining_sessions,
      coalesce(pv.title, pl.title) as plan_title, pl.code as plan_code,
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
        when b.membership_id is null or (b.membership_status = 'active' and b.starts_on > today) then 'onboarding'
        when b.membership_status = 'active' and b.frozen then 'frozen'
        when b.membership_status = 'active' and b.ends_on > today then 'active'
        else 'ended'
      end as status,
      case when b.membership_status = 'active' then b.ends_on - today end as days_to_expiry
    from base b
  )
  select c.relationship_id,c.trainee_id,c.coach_id,c.active,
    c.active and (coalesce(p_filters #> '{attention,ids}' ? c.relationship_id::text, false)
      or p_filters #>> '{attention,coach}' is distinct from c.coach_id::text and exists(select from public.notifications n where n.relationship_id=c.relationship_id
      and n.recipient_id=c.coach_id and n.read_at is null and n.kind in ('pain_reported','checkin_pain','checkin_low_score'))),
    coalesce(c.active and c.membership_status='active' and c.starts_on<=today and c.ends_on>today and (c.ends_on<=today+14 or c.remaining_sessions<=2),false),
    c.name,c.email,c.phone,c.status,c.restricted,c.tier,c.plan_title,c.plan_code,
    c.membership_id,c.starts_on,c.ends_on,c.days_to_expiry,c.remaining_sessions,
    c.last_activity_at,c.created_at,c.closed_at
  from classified c
  cross join (select nullif(btrim(p_filters->>'query'),'') q, p_filters->>'status' st,
    p_filters->>'tier' tier_filter, p_filters->>'plan_code' plan_filter,
    (p_filters->>'expiring_within_days')::int expiry) filters
  where (st is null or c.status = st)
    and (tier_filter is null or c.tier = tier_filter or (tier_filter = 'frontal' and c.tier in ('personal','group'))
      or (tier_filter = 'online' and c.tier in ('basic','premium')))
    and (plan_filter is null or c.plan_code = plan_filter)
    and (expiry is null or (c.days_to_expiry is not null and c.days_to_expiry between 0 and expiry))
    and (q is null or c.name ilike '%' || replace(replace(replace(q,'\','\\'),'%','\%'),'_','\_') || '%'
      or c.email ilike '%' || replace(replace(replace(q,'\','\\'),'%','\%'),'_','\_') || '%'
      or regexp_replace(coalesce(c.phone,''),'[^0-9]','','g') like '%' || case when q ~ '^[0-9+() -]+$' then nullif(regexp_replace(q,'[^0-9]','','g'),'') end || '%');
$function$
;
