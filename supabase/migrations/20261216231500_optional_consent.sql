-- Keep old decisions available in the audit trail. An updated notice
-- requires a new grant before a purpose can be used again.
create or replace function or_private.current_consent(p_profile_id uuid,p_purpose text)
returns text language sql stable security definer set search_path='' as $$
  select coalesce((select case when c.decision='granted' and c.notice_version_id is distinct from
    (or_private.published_content('purpose_notice',p_purpose)->>'id')::uuid then 'outdated'
    else c.decision end from public.purpose_consents c where c.profile_id=p_profile_id and c.purpose=p_purpose
    order by c.recorded_at desc,c.id desc limit 1),'none')
$$;

create or replace function or_private.set_purpose_consent(p_request_id uuid, p_purpose text, p_granted boolean, p_notice_version_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  purpose_row or_private.processing_purposes;
  existing public.purpose_consents;
  wanted text;
begin
  wanted := 'withdrawn';
  if p_granted then wanted := 'granted'; end if;
  if not coalesce(or_private.has_live_session(), false) then
    raise exception using errcode = '42501', message = 'login_required';
  end if;
  -- Serialize the decision with an event or another decision for this account.
  perform 1 from public.profiles where id=auth.uid() for update;
  select * into existing from public.purpose_consents where id = p_request_id;
  if found then
    if existing.profile_id <> auth.uid() or existing.purpose <> p_purpose or existing.decision <> wanted
      or p_granted is null or (p_granted and existing.notice_version_id is distinct from p_notice_version_id) then
      raise exception using errcode = '23505', message = 'consent_request_conflict';
    end if;
    return jsonb_build_object('purpose', p_purpose, 'decision', existing.decision, 'recorded_at', existing.recorded_at);
  end if;
  select * into purpose_row from or_private.processing_purposes where code = p_purpose;
  if not found or purpose_row.category <> 'optional' or p_request_id is null or p_granted is null then
    raise exception using errcode = '22023', message = 'invalid_consent_purpose';
  end if;
  if p_granted then
    if not purpose_row.active then
      raise exception using errcode = '22023', message = 'purpose_not_active';
    end if;
    if p_notice_version_id is null or p_notice_version_id is distinct from
        (or_private.published_content('purpose_notice', p_purpose)->>'id')::uuid then
      raise exception using errcode = '22023', message = 'stale_or_unknown_notice';
    end if;
  end if;
  perform or_private.consume_rate('purpose_consent', 30);
  insert into public.purpose_consents(id, profile_id, purpose, decision, notice_version_id)
    values (p_request_id, auth.uid(), p_purpose, wanted, case when p_granted then p_notice_version_id end)
    returning * into existing;
  if purpose_row.channel in ('email','sms','whatsapp','push') then
    if p_granted then
      -- A new opt-in lifts only the suppression created by a previous withdrawal.
      delete from or_private.contact_suppressions where profile_id = auth.uid() and channel = purpose_row.channel and source = 'withdrawal';
    else
      insert into or_private.contact_suppressions(profile_id, channel) values (auth.uid(), purpose_row.channel)
        on conflict do nothing;
    end if;
  end if;
  perform or_private.audit_details(auth.uid(), 'purpose_consent_' || existing.decision, p_request_id,
    jsonb_build_object('purpose', p_purpose));
  return jsonb_build_object('purpose', p_purpose, 'decision', existing.decision, 'recorded_at', existing.recorded_at);
end;
$$;

create or replace function or_private.my_consents()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(or_private.has_live_session(), false) then
    raise exception using errcode = '42501', message = 'login_required';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('purpose', p.code, 'category', p.category, 'active', p.active,
      'decision', case when p.category = 'essential' then 'contract' else or_private.current_consent(auth.uid(), p.code) end,
      'published', case when p.active and p.category='optional' then or_private.published_content('purpose_notice',p.code) end,
      'notice', or_private.published_content('purpose_notice', p.code)->>'id') order by p.code)
    from or_private.processing_purposes p), '[]'::jsonb);
end;
$$;

create or replace function or_private.record_ux_event(p_id uuid, p_event_type text, p_props jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  t or_private.pi_event_types;
  k text;
begin
  if not coalesce(or_private.has_live_session(), false) then
    raise exception using errcode = '42501', message = 'login_required';
  end if;
  perform 1 from public.profiles where id=auth.uid() for share;
  if not exists(select from or_private.pi_settings where local_measurement_enabled and measurement_approved_at<=now())
    or not exists(select from or_private.processing_purposes where code='local_measurement' and active)
    or or_private.current_consent(auth.uid(), 'local_measurement') <> 'granted' then
    return jsonb_build_object('recorded', false, 'reason', 'measurement_off');
  end if;
  select * into t from or_private.pi_event_types where code = p_event_type and source = 'client';
  if not found or p_props is null or jsonb_typeof(p_props) <> 'object' then
    raise exception using errcode = '22023', message = 'unknown_event';
  end if;
  for k in select jsonb_object_keys(p_props) loop
    if not (t.properties ? k) or jsonb_typeof(p_props->k) <> 'string' or not (t.properties->k ? (p_props->>k)) then
      raise exception using errcode = '22023', message = 'invalid_event_property';
    end if;
  end loop;
  perform or_private.consume_rate('ux_event', 120);
  insert into or_private.pi_events(id, event_type, subject_id, props) values (p_id, p_event_type, auth.uid(), p_props)
    on conflict (id) do nothing;
  return jsonb_build_object('recorded', found);
end;
$$;
