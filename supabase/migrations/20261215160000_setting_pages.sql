-- The active version and the draft must stay reachable independently of which
-- ten historical versions the owner is reviewing. Never return publisher IDs.
create function or_private.setting_page(p_category text,p_offset integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform or_private.require_owner(false);
  if p_category is null or p_category not in ('profile','notifications','booking')
     or p_offset is null or p_offset<0 or p_offset>10000000 then
    raise exception using errcode='22023', message='invalid_settings';
  end if;
  return jsonb_build_object(
    'current',(select to_jsonb(e)-'published_by' from or_private.effective_setting(p_category,now()) e where e.id is not null),
    'versions',coalesce((select jsonb_agg(to_jsonb(d)-'published_by') from (
       select * from public.business_setting_versions where category=p_category and state='draft'
       order by version desc limit 1
    ) d),'[]'::jsonb),
    'total',(select count(*) from public.business_setting_versions where category=p_category),
    'history',coalesce((select jsonb_agg(to_jsonb(h)-'published_by' order by h.version desc) from (
       select * from public.business_setting_versions where category=p_category
       order by version desc limit 10 offset p_offset
    ) h),'[]'::jsonb)
  );
end;
$$;
revoke all on function or_private.setting_page(text,integer) from public,anon,authenticated,service_role;
grant execute on function or_private.setting_page(text,integer) to authenticated;
