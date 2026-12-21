-- Unfiltered contact pages return no quick-filter counters. Count relationships
-- directly and select the deterministic name window before reading any membership,
-- alert or activity history. Foreign keys guarantee a profile for every trainee.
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
