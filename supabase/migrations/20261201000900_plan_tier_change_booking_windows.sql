-- B05: tier changes go through a published plan version so the replacement
-- membership carries a price/term snapshot. B02 remainder: weekly availability
-- windows, minimum interval between a trainee's bookings, approval-required
-- gate; no-show policy is stored but never applied automatically (B04: no
-- automatic sanction without an approved policy, O03).

-- ------------------------------------------------------- B05 tier change
create function or_private.change_membership_to_plan(
  p_membership_id uuid, p_request_id uuid, p_expected_revision integer, p_replacement_id uuid, p_plan_version_id uuid
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.plan_versions;
  plan_tier text;
  result jsonb;
begin
  select * into v from public.plan_versions where id = p_plan_version_id;
  if not found then raise exception using errcode = '42501', message = 'plan_unavailable'; end if;
  select tier into plan_tier from public.plans where id = v.plan_id;
  if not exists (select 1 from public.memberships where id = p_replacement_id) and (v.state not in ('published','retired')
      or not v.available or or_private.today() < v.effective_from
      or (v.effective_until is not null and or_private.today() >= v.effective_until)) then
    raise exception using errcode = '22023', message = 'plan_not_offered';
  end if;
  result := or_private.change_membership(p_membership_id, p_request_id, p_expected_revision, 'change_tier',
    jsonb_build_object('replacement_id', p_replacement_id, 'tier', plan_tier, 'term_months', v.contract_months, 'sessions', v.session_count));
  update public.memberships set plan_version_id = v.id, price_minor = v.price_minor, currency = v.currency
    where id = p_replacement_id and plan_version_id is null;
  return result;
end;
$$;

-- Once a catalog exists, a plan-less tier change is refused (same rule as start).
create or replace function public.change_membership_v1(
  p_membership_id uuid, p_request_id uuid, p_expected_revision integer, p_action text, p_payload jsonb default '{}'
)
returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  if p_action = 'change_tier' and or_private.catalog_active() and not exists (
      select 1 from public.memberships m where m.id = (p_payload->>'replacement_id')::uuid) then
    raise exception using errcode = '22023', message = 'plan_required';
  end if;
  return or_private.change_membership(p_membership_id, p_request_id, p_expected_revision, p_action, p_payload);
end;
$$;

create function public.change_membership_to_plan_v1(
  p_membership_id uuid, p_request_id uuid, p_expected_revision integer, p_replacement_id uuid, p_plan_version_id uuid
)
returns jsonb language sql security invoker set search_path = '' as $$
  select or_private.change_membership_to_plan(p_membership_id,p_request_id,p_expected_revision,p_replacement_id,p_plan_version_id) $$;
grant execute on function or_private.change_membership_to_plan(uuid,uuid,integer,uuid,uuid),
  public.change_membership_to_plan_v1(uuid,uuid,integer,uuid,uuid) to authenticated;

-- ------------------------------------------------- B02 booking settings
-- Extends the validated booking document with:
--   modes.<mode>.availability  {"0".."6": [["HH:MM","HH:MM"], ...]}  (0 = Sunday, local time)
--   modes.<mode>.min_interval_minutes  integer 0..10080
--   approval_required boolean (trainee moves become a gate until an approval flow exists)
--   no_show {"auto_restrict_after": integer} stored only; never applied automatically.
create or replace function or_private.validate_settings(p_category text, p_settings jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  mode text;
  m jsonb;
  k text;
  d text;
  lo numeric;
  hi numeric;
  day text;
  ranges jsonb;
  r jsonb;
begin
  if p_settings is null or jsonb_typeof(p_settings) <> 'object' then
    raise exception using errcode = '22023', message = 'invalid_settings';
  end if;
  if p_category = 'profile' then
    if exists (select 1 from jsonb_object_keys(p_settings) x where x <> all(array['business_name','contact_email','contact_phone','locale','time_zone']))
      or coalesce(char_length(btrim(p_settings->>'business_name')),0) not between 1 and 120
      or (p_settings ? 'contact_email' and (p_settings->>'contact_email') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')
      or (p_settings ? 'contact_phone' and (p_settings->>'contact_phone') !~ '^[+0-9() .-]{5,35}$')
      or coalesce(p_settings->>'locale','he-IL') <> 'he-IL'
      or coalesce(p_settings->>'time_zone','Asia/Jerusalem') <> 'Asia/Jerusalem' then
      raise exception using errcode = '22023', message = 'invalid_settings';
    end if;
    return p_settings || '{"locale":"he-IL","time_zone":"Asia/Jerusalem"}'::jsonb;
  elsif p_category = 'notifications' then
    if exists (select 1 from jsonb_object_keys(p_settings) x where x <> all(array['quiet_hours','reminder_lead_minutes']))
      or (p_settings ? 'quiet_hours' and (
        jsonb_typeof(p_settings->'quiet_hours') <> 'object'
        or exists (select 1 from jsonb_object_keys(p_settings->'quiet_hours') x where x <> all(array['start','end']))
        or coalesce(p_settings->'quiet_hours'->>'start','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or coalesce(p_settings->'quiet_hours'->>'end','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'))
      or (p_settings ? 'reminder_lead_minutes' and (jsonb_typeof(p_settings->'reminder_lead_minutes') <> 'number'
        or (p_settings->>'reminder_lead_minutes')::numeric not between 0 and 10080
        or (p_settings->>'reminder_lead_minutes')::numeric % 1 <> 0)) then
      raise exception using errcode = '22023', message = 'invalid_settings';
    end if;
    return p_settings;
  elsif p_category = 'booking' then
    if exists (select 1 from jsonb_object_keys(p_settings) x where x <> all(array['modes','exception_dates','approval_required','no_show']))
      or jsonb_typeof(coalesce(p_settings->'modes','{}'::jsonb)) <> 'object'
      or (p_settings ? 'approval_required' and jsonb_typeof(p_settings->'approval_required') <> 'boolean')
      or (p_settings ? 'no_show' and (jsonb_typeof(p_settings->'no_show') <> 'object'
        or exists (select 1 from jsonb_object_keys(p_settings->'no_show') x where x <> 'auto_restrict_after')
        or jsonb_typeof(p_settings->'no_show'->'auto_restrict_after') <> 'number'
        or (p_settings->'no_show'->>'auto_restrict_after')::numeric not between 1 and 20)) then
      raise exception using errcode = '22023', message = 'invalid_settings';
    end if;
    for mode, m in select * from jsonb_each(coalesce(p_settings->'modes','{}'::jsonb)) loop
      if mode not in ('personal','group','online') or jsonb_typeof(m) <> 'object' then
        raise exception using errcode = '22023', message = 'invalid_settings';
      end if;
      for k in select jsonb_object_keys(m) loop
        if k = 'availability' then
          if jsonb_typeof(m->k) <> 'object' then raise exception using errcode = '22023', message = 'invalid_settings'; end if;
          for day, ranges in select * from jsonb_each(m->k) loop
            if day !~ '^[0-6]$' or jsonb_typeof(ranges) <> 'array' or jsonb_array_length(ranges) > 6 then
              raise exception using errcode = '22023', message = 'invalid_settings';
            end if;
            for r in select * from jsonb_array_elements(ranges) loop
              if jsonb_typeof(r) <> 'array' or jsonb_array_length(r) <> 2
                or coalesce(r->>0,'') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(r->>1,'') !~ '^([01][0-9]|2[0-4]):[0-5][0-9]$'
                or (r->>0) >= (r->>1) then
                raise exception using errcode = '22023', message = 'invalid_settings';
              end if;
            end loop;
          end loop;
          continue;
        end if;
        lo := 0;
        hi := 43200;
        if k in ('horizon_days','capacity') then lo := 1; end if;
        if k = 'horizon_days' then hi := 730; end if;
        if k = 'capacity' then hi := 40; end if;
        if k = 'min_interval_minutes' then hi := 10080; end if;
        if k not in ('min_lead_minutes','reschedule_notice_minutes','cancel_notice_minutes','horizon_days','capacity','min_interval_minutes')
          or jsonb_typeof(m->k) <> 'number' or (m->>k)::numeric % 1 <> 0
          or (m->>k)::numeric < lo or (m->>k)::numeric > hi
          or (k = 'capacity' and mode <> 'group') then
          raise exception using errcode = '22023', message = 'invalid_settings';
        end if;
      end loop;
    end loop;
    if p_settings ? 'exception_dates' then
      if jsonb_typeof(p_settings->'exception_dates') <> 'array' or jsonb_array_length(p_settings->'exception_dates') > 366 then
        raise exception using errcode = '22023', message = 'invalid_settings';
      end if;
      for d in select jsonb_array_elements_text(p_settings->'exception_dates') loop
        if d !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception using errcode = '22023', message = 'invalid_settings'; end if;
        perform d::date;
      end loop;
    end if;
    return p_settings;
  end if;
  raise exception using errcode = '22023', message = 'invalid_settings';
exception
  when invalid_datetime_format or datetime_field_overflow or invalid_text_representation then
    raise exception using errcode = '22023', message = 'invalid_settings';
end;
$$;

-- Additional trainee-move checks on top of enforce_booking_policy (separate trigger,
-- same snapshot semantics: the reservation's own policy version governs).
create function or_private.enforce_booking_windows()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  policy public.business_setting_versions;
  mode_rules jsonb;
  local_ts timestamp;
  ranges jsonb;
  hhmm text;
  gap integer;
begin
  if tg_op <> 'UPDATE' or new.scheduled_at is not distinct from old.scheduled_at then return new; end if;
  if not exists (select 1 from public.coach_trainees r where r.id = new.relationship_id and r.trainee_id = auth.uid()) then
    return new;
  end if;
  select * into policy from public.business_setting_versions where id = old.booking_policy_version_id;
  if policy.id is null then return new; end if;
  if coalesce((policy.settings->>'approval_required')::boolean, false) then
    raise exception using errcode = 'PT409', message = 'approval_required';
  end if;
  mode_rules := policy.settings->'modes'->or_private.booking_mode(new.relationship_id, old.scheduled_at);
  if mode_rules is null then return new; end if;
  local_ts := timezone('Asia/Jerusalem', new.scheduled_at);
  if mode_rules ? 'availability' then
    ranges := mode_rules->'availability'->(extract(dow from local_ts)::int)::text;
    hhmm := to_char(local_ts, 'HH24:MI');
    if ranges is null or not exists (select 1 from jsonb_array_elements(ranges) x where hhmm >= x->>0 and hhmm < x->>1) then
      raise exception using errcode = 'PT409', message = 'outside_availability';
    end if;
  end if;
  gap := (mode_rules->>'min_interval_minutes')::integer;
  if gap is not null and exists (select 1 from public.calendar_workouts c
      where c.relationship_id = new.relationship_id and c.id <> new.id and c.state = 'planned'
        and c.scheduled_at > new.scheduled_at - make_interval(mins => gap)
        and c.scheduled_at < new.scheduled_at + make_interval(mins => gap)) then
    raise exception using errcode = 'PT409', message = 'booking_interval';
  end if;
  return new;
end;
$$;
create trigger calendar_workouts_booking_windows before update on public.calendar_workouts
for each row execute function or_private.enforce_booking_windows();
revoke all on function or_private.enforce_booking_windows() from public, anon, authenticated, service_role;
