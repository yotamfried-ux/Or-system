create or replace function or_private.submit_lead(p_lead_id uuid, p_name text, p_contact_kind text, p_contact text,
  p_plan_code text, p_message text, p_notice_version integer, p_source_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  l public.landing_leads; live integer; recent integer; snapshot jsonb;
begin
  if p_lead_id is null or p_name is null or char_length(btrim(p_name)) not between 2 and 80
    or p_contact_kind is null or p_contact_kind not in ('phone','email') or p_contact is null
    or (p_contact_kind = 'phone' and p_contact !~ '^\+?[0-9 -]{7,20}$')
    or (p_contact_kind = 'email' and (p_contact !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(p_contact) > 254))
    or (p_message is not null and char_length(p_message) > 1000)
    or p_notice_version is null or p_notice_version < 1
    or p_source_hash is null or p_source_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'invalid_lead';
  end if;
  -- Serialize equal receipts first, then competing new submissions for one
  -- source. Two separate lock namespaces avoid cycles across these checks.
  perform pg_advisory_xact_lock(17501,hashtext(p_lead_id::text));
  select * into l from public.landing_leads where id = p_lead_id;
  if found then
    if l.name <> btrim(p_name) or l.contact <> btrim(p_contact) or l.contact_kind <> p_contact_kind
      or l.notice_version <> p_notice_version or l.plan_code is distinct from nullif(p_plan_code, '') or l.message is distinct from nullif(btrim(p_message), '') then
      raise exception using errcode = '23505', message = 'lead_request_conflict';
    end if;
    return jsonb_build_object('id', l.id, 'received_at', l.created_at, 'replayed', true);
  end if;
  perform pg_advisory_xact_lock(17502,hashtext(p_source_hash));
  perform 1 from public.landing_state where id=1 for share;
  snapshot:=or_private.landing_page();
  live:=(snapshot->>'version')::integer;
  if live is null or ((snapshot->'content') ? 'sections' and not (snapshot->'content'->'sections' ? 'contact')) then raise exception using errcode = '42501', message = 'landing_unpublished'; end if;
  if nullif(p_plan_code,'') is not null and not exists(
    select 1 from jsonb_array_elements(snapshot->'plans') p where p->>'code'=p_plan_code
  ) then raise exception using errcode='22023', message='invalid_lead_plan'; end if;
  select count(*) into recent from public.landing_leads where source_hash = p_source_hash and created_at > now() - interval '1 hour';
  if recent >= 5 then raise exception using errcode = 'PT429', message = 'rate_limited'; end if;
  insert into public.landing_leads(id, name, contact_kind, contact, plan_code, message, notice_version, landing_version, source_hash)
    values (p_lead_id, btrim(p_name), p_contact_kind, btrim(p_contact), nullif(p_plan_code, ''), nullif(btrim(p_message), ''),
      p_notice_version, live, p_source_hash)
    returning * into l;
  return jsonb_build_object('id', l.id, 'received_at', l.created_at, 'replayed', false);
end;
$$;
