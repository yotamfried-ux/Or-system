-- Owners review version history and privacy decisions on separate, bounded pages.
create function or_private.catalog_page(p_offset int)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform or_private.require_owner(false);
  if p_offset is null or p_offset<0 then raise sqlstate '22023' using message='invalid_page'; end if;
  return jsonb_build_object('total',(select count(*) from public.plan_versions),
    'rows',coalesce((select jsonb_agg(or_private.plan_version_json(v) order by v.plan_id,v.version desc)
      from (select x.* from public.plan_versions x order by x.plan_id,x.version desc limit 10 offset p_offset) v),'[]'));
end $$;
revoke all on function or_private.catalog_page(int) from public,anon,service_role;
grant execute on function or_private.catalog_page(int) to authenticated;

create function or_private.privacy_page(p_offset int)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform or_private.require_owner(true);
  if p_offset is null or p_offset<0 then raise sqlstate '22023' using message='invalid_page'; end if;
  return jsonb_build_object('total',(select count(*) from public.privacy_requests),
    'rows',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'kind',r.kind,'details',r.details,
      'name',p.display_name,'state',r.state,'reason',r.decision_reason,'hold',r.legal_hold,'created',r.created_at)
      order by r.created_at desc,r.id)
      from (select x.* from public.privacy_requests x order by x.created_at desc,x.id limit 10 offset p_offset) r
      join public.profiles p on p.id=r.requester_id),'[]'));
end $$;
revoke all on function or_private.privacy_page(int) from public,anon,service_role;
grant execute on function or_private.privacy_page(int) to authenticated;
