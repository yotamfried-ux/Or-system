-- B01 owner settings, B02 booking policy, B03 versioned publication with snapshot,
-- B04 scoped booking restrictions. Owner capability per ADR 0001.
-- Enforcement lives in triggers on calendar_workouts / group_session_participants
-- so every command path (existing or future) is covered. With no published
-- booking policy and no restriction, behaviour is unchanged.

create function or_private.business_time_zone()
returns text language sql stable set search_path = '' as $$ select 'Asia/Jerusalem'::text $$;

-- ------------------------------------------------------- B01/B03 versions
create table public.business_setting_versions (
  id uuid primary key,
  category text not null check (category in ('profile','notifications','booking')),
  version integer not null check (version > 0),
  state text not null default 'draft' check (state in ('draft','published')),
  revision integer not null default 0 check (revision >= 0),
  settings jsonb not null check (jsonb_typeof(settings) = 'object' and pg_column_size(settings) <= 16384),
  effective_from timestamptz,
  change_reason text check (char_length(btrim(change_reason)) between 1 and 1000),
  created_at timestamptz not null default now(),
  published_at timestamptz,
  published_by uuid references public.profiles(id),
  unique (category, version),
  check ((state = 'published') = (published_at is not null)),
  check (state = 'draft' or (effective_from is not null and change_reason is not null))
);
create index business_setting_versions_live on public.business_setting_versions(category, effective_from desc)
  where state = 'published';

create function or_private.lock_setting_version()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.state = 'published' then raise exception using errcode = '55000', message = 'published_setting_immutable'; end if;
    return old;
  end if;
  if old.state = 'published' then raise exception using errcode = '55000', message = 'published_setting_immutable'; end if;
  return new;
end;
$$;
create trigger business_setting_versions_immutable before update or delete on public.business_setting_versions
for each row execute function or_private.lock_setting_version();

-- Strict allowlist validation per category. Returns the normalized document.
create function or_private.validate_settings(p_category text, p_settings jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  mode text;
  m jsonb;
  k text;
  d text;
  lo numeric;
  hi numeric;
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
    if exists (select 1 from jsonb_object_keys(p_settings) x where x <> all(array['modes','exception_dates']))
      or jsonb_typeof(coalesce(p_settings->'modes','{}'::jsonb)) <> 'object' then
      raise exception using errcode = '22023', message = 'invalid_settings';
    end if;
    for mode, m in select * from jsonb_each(coalesce(p_settings->'modes','{}'::jsonb)) loop
      if mode not in ('personal','group','online') or jsonb_typeof(m) <> 'object' then
        raise exception using errcode = '22023', message = 'invalid_settings';
      end if;
      for k in select jsonb_object_keys(m) loop
        lo := 0;
        hi := 43200;
        if k in ('horizon_days','capacity') then lo := 1; end if;
        if k = 'horizon_days' then hi := 730; end if;
        if k = 'capacity' then hi := 40; end if;
        if k not in ('min_lead_minutes','reschedule_notice_minutes','cancel_notice_minutes','horizon_days','capacity')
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

create function or_private.effective_setting(p_category text, p_at timestamptz)
returns public.business_setting_versions language sql stable security definer set search_path = '' as $$
  select * from public.business_setting_versions
  where category = p_category and state = 'published' and effective_from <= p_at
  order by effective_from desc, version desc limit 1
$$;

create function or_private.save_setting_draft(p_version_id uuid, p_category text, p_expected_revision integer, p_settings jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.business_setting_versions;
  normalized jsonb;
begin
  perform or_private.require_owner(false);
  normalized := or_private.validate_settings(p_category, p_settings);
  perform pg_advisory_xact_lock(hashtextextended('setting:' || p_category, 0));
  select * into v from public.business_setting_versions where id = p_version_id for update;
  if found and p_expected_revision is null and v.state = 'draft' and v.revision = 0
    and v.category = p_category and v.settings = normalized then
    return to_jsonb(v) - 'published_by';
  end if;
  if not found then
    if p_expected_revision is not null or p_version_id is null then
      raise exception using errcode = '40001', message = 'stale_revision';
    end if;
    insert into public.business_setting_versions(id, category, version, settings)
      values (p_version_id, p_category,
        coalesce((select max(version) from public.business_setting_versions where category = p_category), 0) + 1, normalized)
      returning * into v;
  else
    if v.category <> p_category then raise exception using errcode = '42501', message = 'setting_unavailable'; end if;
    if v.state <> 'draft' then raise exception using errcode = '55000', message = 'published_setting_immutable'; end if;
    if p_expected_revision is distinct from v.revision then raise exception using errcode = '40001', message = 'stale_revision'; end if;
    update public.business_setting_versions set settings = normalized, revision = revision + 1
      where id = p_version_id returning * into v;
  end if;
  return to_jsonb(v) - 'published_by';
end;
$$;

-- B03 preview: future planned reservations and active memberships that the new
-- version would govern. Reservations keep their own snapshot; this is informational.
create function or_private.preview_setting(p_version_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v public.business_setting_versions;
  from_at timestamptz;
begin
  perform or_private.require_owner(false);
  select * into v from public.business_setting_versions where id = p_version_id;
  if not found then raise exception using errcode = '42501', message = 'setting_unavailable'; end if;
  from_at := greatest(coalesce(v.effective_from, now()), now());
  return jsonb_build_object(
    'category', v.category,
    'effective_from', from_at,
    'future_reservations_created_before', (select count(*) from public.calendar_workouts c
      where c.state = 'planned' and c.scheduled_at >= from_at),
    'active_memberships', (select count(*) from public.memberships m where m.status = 'active'),
    'note', 'existing_reservations_keep_their_policy_snapshot'
  );
end;
$$;

create function or_private.publish_setting(p_version_id uuid, p_expected_revision integer, p_effective_from timestamptz, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.business_setting_versions;
begin
  perform or_private.require_owner(false);
  if p_reason is null or char_length(btrim(p_reason)) not between 1 and 1000 then
    raise exception using errcode = '22023', message = 'change_reason_required';
  end if;
  select * into v from public.business_setting_versions where id = p_version_id for update;
  if not found then raise exception using errcode = '42501', message = 'setting_unavailable'; end if;
  if v.state = 'published' and v.change_reason = btrim(p_reason) then
    return to_jsonb(v) - 'published_by';
  end if;
  if v.state <> 'draft' then raise exception using errcode = '55000', message = 'published_setting_immutable'; end if;
  if p_expected_revision is distinct from v.revision then raise exception using errcode = '40001', message = 'stale_revision'; end if;
  if p_effective_from is null or not isfinite(p_effective_from) or p_effective_from < now() - interval '1 minute' then
    raise exception using errcode = '22023', message = 'no_retroactive_publication';
  end if;
  if exists (select 1 from public.business_setting_versions o where o.category = v.category and o.state = 'published'
      and o.effective_from > greatest(p_effective_from, now())) then
    raise exception using errcode = '22023', message = 'later_version_scheduled';
  end if;
  update public.business_setting_versions set state = 'published', published_at = clock_timestamp(),
    published_by = auth.uid(), effective_from = greatest(p_effective_from, now()),
    change_reason = btrim(p_reason), revision = revision + 1
  where id = p_version_id returning * into v;
  perform or_private.audit('business_setting_published', null, p_version_id);
  return to_jsonb(v) - 'published_by';
end;
$$;

-- Owner: full history. Coach/trainee in an active relationship: the version in force.
create function or_private.business_settings(p_category text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v public.business_setting_versions;
begin
  if p_category not in ('profile','notifications','booking') then
    raise exception using errcode = '22023', message = 'invalid_settings';
  end if;
  if coalesce(or_private.is_owner(), false) then
    return jsonb_build_object(
      'current', (select to_jsonb(e) - 'published_by' from or_private.effective_setting(p_category, now()) e where e.id is not null),
      'versions', coalesce((select jsonb_agg(to_jsonb(b) - 'published_by' order by b.version desc)
        from public.business_setting_versions b where b.category = p_category), '[]'::jsonb));
  end if;
  if not (coalesce(or_private.is_coach(), false) or exists (
    select 1 from public.coach_trainees r where r.trainee_id = auth.uid() and r.active and or_private.has_live_session())) then
    raise exception using errcode = '42501', message = 'relationship_unavailable';
  end if;
  if p_category = 'notifications' then raise exception using errcode = '42501', message = 'owner_required'; end if;
  v := or_private.effective_setting(p_category, now());
  return jsonb_build_object('current', case when v.id is null then null
    else jsonb_build_object('id', v.id, 'version', v.version, 'settings', v.settings, 'effective_from', v.effective_from) end);
end;
$$;

-- ------------------------------------------------------------ B04
create table public.booking_restrictions (
  id uuid primary key,
  relationship_id uuid not null references public.coach_trainees(id),
  actions text[] not null check (cardinality(actions) between 1 and 3 and array_ndims(actions) = 1
    and actions <@ array['schedule','group_enroll','move']),
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  starts_at timestamptz not null,
  ends_at timestamptz check (ends_at is null or ends_at > starts_at),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default clock_timestamp(),
  lifted_at timestamptz,
  lifted_by uuid references public.profiles(id),
  lift_reason text check (char_length(btrim(lift_reason)) between 1 and 500),
  check ((lifted_at is null) = (lifted_by is null) and (lifted_at is null) = (lift_reason is null))
);
create index booking_restrictions_relationship on public.booking_restrictions(relationship_id) where lifted_at is null;

create function or_private.restriction_applies(p_relationship_id uuid, p_action text, p_at timestamptz)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.booking_restrictions b
    where b.relationship_id = p_relationship_id and p_action = any(b.actions) and b.lifted_at is null
      and b.starts_at <= p_at and (b.ends_at is null or b.ends_at > p_at)
  )
$$;

create function or_private.restrict_bookings(
  p_id uuid, p_relationship_id uuid, p_actions text[], p_reason text, p_starts_at timestamptz, p_ends_at timestamptz
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  b public.booking_restrictions;
  trainee uuid;
begin
  perform or_private.require_owner(false);
  perform pg_advisory_xact_lock(hashtextextended('restriction:' || coalesce(p_id::text,''), 0));
  select * into b from public.booking_restrictions where id = p_id;
  if found then
    if b.relationship_id <> p_relationship_id
      or b.actions is distinct from (select array_agg(distinct a order by a) from unnest(p_actions) a)
      or b.reason <> btrim(coalesce(p_reason,'')) or b.ends_at is distinct from p_ends_at
      or (p_starts_at is not null and b.starts_at <> p_starts_at) then
      raise exception using errcode = '23505', message = 'restriction_request_conflict';
    end if;
    return to_jsonb(b) - 'created_by' - 'lifted_by';
  end if;
  -- FOR UPDATE serializes with the booking trigger's FOR SHARE on the same relationship.
  select trainee_id into trainee from public.coach_trainees where id = p_relationship_id and active for update;
  if not found then raise exception using errcode = '42501', message = 'relationship_unavailable'; end if;
  begin
    insert into public.booking_restrictions(id, relationship_id, actions, reason, starts_at, ends_at, created_by)
      values (p_id, p_relationship_id, (select array_agg(distinct a order by a) from unnest(p_actions) a),
        btrim(p_reason), coalesce(p_starts_at, now()), p_ends_at, auth.uid())
      returning * into b;
  exception when check_violation or not_null_violation then
    raise exception using errcode = '22023', message = 'invalid_restriction';
  end;
  perform or_private.audit('booking_restricted', p_relationship_id, p_id);
  perform or_private.notify(trainee, p_relationship_id, 'booking_restricted', p_id::text, 'attention');
  return to_jsonb(b) - 'created_by' - 'lifted_by';
end;
$$;

create function or_private.lift_booking_restriction(p_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  b public.booking_restrictions;
  trainee uuid;
begin
  perform or_private.require_owner(false);
  if p_reason is null or char_length(btrim(p_reason)) not between 1 and 500 then
    raise exception using errcode = '22023', message = 'invalid_restriction';
  end if;
  select * into b from public.booking_restrictions where id = p_id for update;
  if not found then raise exception using errcode = '42501', message = 'restriction_unavailable'; end if;
  if b.lifted_at is null then
    update public.booking_restrictions set lifted_at = clock_timestamp(), lifted_by = auth.uid(), lift_reason = btrim(p_reason)
      where id = p_id returning * into b;
    perform or_private.audit('booking_restriction_lifted', b.relationship_id, p_id);
    select trainee_id into trainee from public.coach_trainees where id = b.relationship_id;
    perform or_private.notify(trainee, b.relationship_id, 'booking_restriction_lifted', p_id::text, 'normal');
  end if;
  return to_jsonb(b) - 'created_by' - 'lifted_by';
end;
$$;

-- Owner: full list (optionally active only). Trainee: own active restriction scope, without the internal reason.
create function or_private.booking_restrictions_list(p_active_only boolean)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(or_private.is_owner(), false) then
    return coalesce((select jsonb_agg(to_jsonb(b) - 'created_by' - 'lifted_by' order by b.created_at desc)
      from public.booking_restrictions b
      where not coalesce(p_active_only, false)
        or (b.lifted_at is null and (b.ends_at is null or b.ends_at > now()))), '[]'::jsonb);
  end if;
  if not coalesce(or_private.has_live_session(), false) then
    raise exception using errcode = '42501', message = 'login_required';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'relationship_id', b.relationship_id,
      'actions', b.actions, 'starts_at', b.starts_at, 'ends_at', b.ends_at))
    from public.booking_restrictions b join public.coach_trainees r on r.id = b.relationship_id
    where r.trainee_id = auth.uid() and r.active and b.lifted_at is null and (b.ends_at is null or b.ends_at > now())), '[]'::jsonb);
end;
$$;

-- --------------------------------------------- B02/B03/B04 enforcement
alter table public.calendar_workouts add column booking_policy_version_id uuid references public.business_setting_versions(id);

create function or_private.booking_mode(p_relationship_id uuid, p_at timestamptz)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case m.tier when 'personal' then 'personal' when 'group' then 'group' else 'online' end
    from public.memberships m
    where m.relationship_id = p_relationship_id and m.status = 'active'
      and m.starts_on <= timezone('Asia/Jerusalem', p_at)::date and m.ends_on > timezone('Asia/Jerusalem', p_at)::date
    limit 1), 'online')
$$;

create function or_private.enforce_booking_policy()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  policy public.business_setting_versions;
  mode_rules jsonb;
  is_trainee boolean;
  local_day text;
  in_group boolean;
begin
  if tg_op = 'UPDATE' then
    new.booking_policy_version_id := old.booking_policy_version_id;
  end if;
  if tg_op = 'INSERT' or new.scheduled_at is distinct from old.scheduled_at then
    perform 1 from public.coach_trainees where id = new.relationship_id for share;
  end if;
  is_trainee := exists (select 1 from public.coach_trainees r where r.id = new.relationship_id and r.trainee_id = auth.uid());
  in_group := tg_op = 'UPDATE' and exists (select 1 from public.group_session_participants p
    where p.calendar_workout_id = new.id and p.removed_at is null);

  if tg_op = 'INSERT' then
    new.booking_policy_version_id := (or_private.effective_setting('booking', now())).id;
    if or_private.restriction_applies(new.relationship_id, 'schedule', now()) then
      raise exception using errcode = 'PT409', message = 'booking_restricted';
    end if;
  elsif new.scheduled_at is distinct from old.scheduled_at and not in_group then
    if or_private.restriction_applies(new.relationship_id, 'move', now()) then
      raise exception using errcode = 'PT409', message = 'booking_restricted';
    end if;
  end if;

  -- New reservations use the policy in force; changes use the reservation's own snapshot (B03).
  if tg_op = 'INSERT' then
    select * into policy from public.business_setting_versions where id = new.booking_policy_version_id;
  else
    select * into policy from public.business_setting_versions where id = old.booking_policy_version_id;
  end if;
  -- Closures are explicit business exceptions: both the reservation's snapshot and
  -- the policy in force are honoured for any new time.
  local_day := timezone('Asia/Jerusalem', new.scheduled_at)::date::text;
  if (tg_op = 'INSERT' or new.scheduled_at is distinct from old.scheduled_at) and (
      coalesce(policy.settings->'exception_dates','[]'::jsonb) ? local_day
      or coalesce((or_private.effective_setting('booking', now())).settings->'exception_dates','[]'::jsonb) ? local_day) then
    raise exception using errcode = 'PT409', message = 'booking_date_unavailable';
  end if;
  if policy.id is null then return new; end if;

  mode_rules := policy.settings->'modes'->or_private.booking_mode(new.relationship_id, coalesce(old.scheduled_at, new.scheduled_at));
  if mode_rules is null or not is_trainee then return new; end if;

  if tg_op = 'UPDATE' and new.scheduled_at is distinct from old.scheduled_at then
    if mode_rules ? 'reschedule_notice_minutes'
      and old.scheduled_at < now() + make_interval(mins => (mode_rules->>'reschedule_notice_minutes')::integer) then
      raise exception using errcode = 'PT409', message = 'reschedule_window_closed';
    end if;
    if mode_rules ? 'min_lead_minutes'
      and new.scheduled_at < now() + make_interval(mins => (mode_rules->>'min_lead_minutes')::integer) then
      raise exception using errcode = 'PT409', message = 'booking_lead_time';
    end if;
    if mode_rules ? 'horizon_days'
      and timezone('Asia/Jerusalem', new.scheduled_at)::date > or_private.today() + (mode_rules->>'horizon_days')::integer then
      raise exception using errcode = 'PT409', message = 'booking_horizon';
    end if;
  elsif tg_op = 'UPDATE' and new.state = 'cancelled' and old.state = 'planned' then
    if mode_rules ? 'cancel_notice_minutes'
      and old.scheduled_at < now() + make_interval(mins => (mode_rules->>'cancel_notice_minutes')::integer) then
      raise exception using errcode = 'PT409', message = 'cancel_window_closed';
    end if;
  end if;
  return new;
end;
$$;
create trigger calendar_workouts_booking_policy before insert or update on public.calendar_workouts
for each row execute function or_private.enforce_booking_policy();

create function or_private.enforce_group_booking()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  policy public.business_setting_versions;
  cap integer;
begin
  if or_private.restriction_applies(new.relationship_id, 'group_enroll', now()) then
    raise exception using errcode = 'PT409', message = 'booking_restricted';
  end if;
  policy := or_private.effective_setting('booking', now());
  cap := (policy.settings->'modes'->'group'->>'capacity')::integer;
  if cap is not null and (select count(*) from public.group_session_participants p
      where p.group_session_id = new.group_session_id and p.removed_at is null) >= cap then
    raise exception using errcode = 'PT409', message = 'group_capacity_reached';
  end if;
  return new;
end;
$$;
create trigger group_session_participants_booking before insert on public.group_session_participants
for each row execute function or_private.enforce_group_booking();

create function or_private.enforce_group_session_dates()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (tg_op = 'INSERT' or new.scheduled_at is distinct from old.scheduled_at)
    and coalesce((or_private.effective_setting('booking', now())).settings->'exception_dates','[]'::jsonb)
      ? timezone('Asia/Jerusalem', new.scheduled_at)::date::text then
    raise exception using errcode = 'PT409', message = 'booking_date_unavailable';
  end if;
  return new;
end;
$$;
create trigger group_sessions_booking_dates before insert or update on public.group_sessions
for each row execute function or_private.enforce_group_session_dates();

-- R08/B02: a trainee may cancel their own individual planned workout; the
-- reservation's cancellation window (if any) is enforced by the trigger.
create function or_private.trainee_cancel_workout(p_id uuid, p_expected_revision bigint)
returns public.calendar_workouts language plpgsql security definer set search_path = '' as $$
declare
  v_calendar public.calendar_workouts;
begin
  select * into v_calendar from public.calendar_workouts
  where id = p_id and or_private.is_relationship_trainee(relationship_id) for update;
  if not found or exists (select 1 from public.group_session_participants p
      where p.calendar_workout_id = p_id and p.removed_at is null) then
    raise exception using errcode = 'PT404', message = 'calendar_workout_not_found';
  end if;
  if v_calendar.state = 'cancelled' then return v_calendar; end if;
  if v_calendar.revision is distinct from p_expected_revision or v_calendar.state <> 'planned' then
    raise exception using errcode = 'PT409', message = 'calendar_revision_or_state_conflict';
  end if;
  perform or_private.consume_rate('workout_cancel', 30);
  update public.calendar_workouts set state = 'cancelled', revision = revision + 1
    where id = p_id returning * into v_calendar;
  perform or_private.audit('workout_cancelled_by_trainee', v_calendar.relationship_id, p_id);
  return v_calendar;
end;
$$;

-- -------------------------------------------------------------- wrappers
create function public.trainee_cancel_workout_v1(p_id uuid, p_expected_revision bigint)
returns public.calendar_workouts language sql security invoker set search_path = '' as $$ select or_private.trainee_cancel_workout(p_id,p_expected_revision) $$;
create function public.save_business_setting_draft_v1(p_version_id uuid, p_category text, p_expected_revision integer, p_settings jsonb)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.save_setting_draft(p_version_id,p_category,p_expected_revision,p_settings) $$;
create function public.preview_business_setting_v1(p_version_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$ select or_private.preview_setting(p_version_id) $$;
create function public.publish_business_setting_v1(p_version_id uuid, p_expected_revision integer, p_effective_from timestamptz, p_reason text)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.publish_setting(p_version_id,p_expected_revision,p_effective_from,p_reason) $$;
create function public.business_settings_v1(p_category text)
returns jsonb language sql stable security invoker set search_path = '' as $$ select or_private.business_settings(p_category) $$;
create function public.restrict_bookings_v1(p_id uuid, p_relationship_id uuid, p_actions text[], p_reason text,
  p_starts_at timestamptz default null, p_ends_at timestamptz default null)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.restrict_bookings(p_id,p_relationship_id,p_actions,p_reason,p_starts_at,p_ends_at) $$;
create function public.lift_booking_restriction_v1(p_id uuid, p_reason text)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.lift_booking_restriction(p_id,p_reason) $$;
create function public.booking_restrictions_v1(p_active_only boolean default true)
returns jsonb language sql stable security invoker set search_path = '' as $$ select or_private.booking_restrictions_list(p_active_only) $$;

alter table public.business_setting_versions enable row level security;
alter table public.booking_restrictions enable row level security;
revoke all on public.business_setting_versions, public.booking_restrictions from public, anon, authenticated;

revoke all on function or_private.lock_setting_version(), or_private.validate_settings(text,jsonb),
  or_private.effective_setting(text,timestamptz), or_private.restriction_applies(uuid,text,timestamptz),
  or_private.booking_mode(uuid,timestamptz), or_private.enforce_booking_policy(), or_private.enforce_group_booking(),
  or_private.business_time_zone(), or_private.enforce_group_session_dates()
  from public, anon, authenticated, service_role;
grant execute on function or_private.trainee_cancel_workout(uuid,bigint), public.trainee_cancel_workout_v1(uuid,bigint) to authenticated;
grant execute on function
  or_private.save_setting_draft(uuid,text,integer,jsonb), or_private.preview_setting(uuid),
  or_private.publish_setting(uuid,integer,timestamptz,text), or_private.business_settings(text),
  or_private.restrict_bookings(uuid,uuid,text[],text,timestamptz,timestamptz), or_private.lift_booking_restriction(uuid,text),
  or_private.booking_restrictions_list(boolean),
  public.save_business_setting_draft_v1(uuid,text,integer,jsonb), public.preview_business_setting_v1(uuid),
  public.publish_business_setting_v1(uuid,integer,timestamptz,text), public.business_settings_v1(text),
  public.restrict_bookings_v1(uuid,uuid,text[],text,timestamptz,timestamptz), public.lift_booking_restriction_v1(uuid,text),
  public.booking_restrictions_v1(boolean)
to authenticated;
