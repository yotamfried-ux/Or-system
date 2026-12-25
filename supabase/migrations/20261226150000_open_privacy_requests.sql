-- How many privacy requests wait for the owner. Only the number: reading them still needs a fresh code.
create function or_private.open_privacy_requests()
returns int language plpgsql stable security definer set search_path='' as $$
begin
  perform or_private.require_owner(false);
  return (select count(*) from public.privacy_requests where state in ('submitted','in_review','approved'));
end $$;
revoke all on function or_private.open_privacy_requests() from public,anon,service_role;
grant execute on function or_private.open_privacy_requests() to authenticated;
