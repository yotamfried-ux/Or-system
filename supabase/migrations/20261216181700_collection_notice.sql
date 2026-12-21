-- Return only this session's outstanding notice. The receipt table stays
-- inaccessible, including to coaches and owners.
create function or_private.pending_collection_notice(point text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  notice jsonb;
begin
  if not coalesce(or_private.has_live_session(),false) then raise insufficient_privilege; end if;
  notice:=or_private.published_content('collection_notice',point);
  if notice is null or exists(
    select from public.notice_receipts r where r.profile_id=auth.uid()
      and r.content_version_id=(notice->>'id')::uuid and r.collection_point=point
  ) then return null; end if;
  return notice;
end;
$$;
revoke all on function or_private.pending_collection_notice(text) from public,anon;
grant execute on function or_private.pending_collection_notice(text) to authenticated;
