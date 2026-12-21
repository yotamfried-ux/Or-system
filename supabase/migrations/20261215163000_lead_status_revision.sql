-- Match the exact timestamptz from landing_leads_v1 without reducing it to JS milliseconds.
create function or_private.change_lead(p_id uuid,p_expected timestamptz,p_status text,p_reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  item public.landing_leads;
begin
  perform or_private.require_owner(false);
  select * into item from public.landing_leads where id=p_id for update;
  if not found then raise exception using errcode='42501',message='lead_unavailable'; end if;
  if item.status=p_status and item.close_reason is not distinct from p_reason then
    return jsonb_build_object('id',item.id,'status',item.status,'status_changed_at',item.status_changed_at);
  end if;
  if item.status_changed_at is distinct from p_expected then
    raise exception using errcode='40001',message='stale_revision';
  end if;
  return or_private.set_lead_status(p_id,p_status,p_reason);
end;
$$;
revoke all on function or_private.change_lead(uuid,timestamptz,text,text) from public,anon,authenticated,service_role;
grant execute on function or_private.change_lead(uuid,timestamptz,text,text) to authenticated;
