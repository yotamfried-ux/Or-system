-- R18, R21: bounded domain values and dated observations, with relationship RLS.
create function or_private.valid_circumferences(p_values jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select case
    when pg_catalog.jsonb_typeof(p_values) <> 'object' or pg_catalog.pg_column_size(p_values) > 4096 then false
    else not exists (
      select 1 from pg_catalog.jsonb_each(p_values) as each
      where not case
        when pg_catalog.jsonb_typeof(each.value) = 'number'
          then char_length(each.key) between 1 and 60
            and each.value::numeric > 0 and each.value::numeric < 10000
        else false
      end
    )
  end;
$$;

create table public.progress_metrics (
  relationship_id uuid not null references public.coach_trainees(id) on delete restrict,
  measured_on date not null check (isfinite(measured_on)),
  weight_kg numeric(6, 2) check (weight_kg > 0 and weight_kg < 10000),
  steps integer check (steps >= 0),
  body_fat_percent numeric(5, 2) check (body_fat_percent between 0 and 100),
  circumferences_cm jsonb not null default '{}' check (or_private.valid_circumferences(circumferences_cm)),
  updated_at timestamptz not null default now(),
  primary key (relationship_id, measured_on),
  check (weight_kg is not null or steps is not null or body_fat_percent is not null or circumferences_cm <> '{}')
);

create table public.nutrition_preferences (
  relationship_id uuid primary key references public.coach_trainees(id) on delete restrict,
  optional_protein_enabled boolean not null default false,
  daily_protein_target_grams numeric(6, 2) check (daily_protein_target_grams > 0 and daily_protein_target_grams < 10000),
  menu_enabled boolean not null default false,
  technique_video_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.protein_entries (
  relationship_id uuid not null references public.coach_trainees(id) on delete restrict,
  consumed_on date not null check (isfinite(consumed_on)),
  grams numeric(6, 2) not null check (grams >= 0 and grams < 10000),
  target_grams numeric(6, 2) check (target_grams > 0 and target_grams < 10000),
  percent_of_target numeric generated always as (round(100 * grams / target_grams, 2)) stored,
  updated_at timestamptz not null default now(),
  primary key (relationship_id, consumed_on)
);

alter table public.progress_metrics enable row level security;
alter table public.nutrition_preferences enable row level security;
alter table public.protein_entries enable row level security;
revoke all on table public.progress_metrics, public.nutrition_preferences, public.protein_entries from public, anon, authenticated, service_role;
grant select on public.progress_metrics, public.nutrition_preferences, public.protein_entries to authenticated;
create policy metrics_related_read on public.progress_metrics for select to authenticated
  using (or_private.can_access(relationship_id));
create policy nutrition_related_read on public.nutrition_preferences for select to authenticated
  using (or_private.can_access(relationship_id));
create policy protein_related_read on public.protein_entries for select to authenticated
  using (or_private.can_access(relationship_id));

create function or_private.record_progress_metrics(
  p_relationship_id uuid, p_measured_on date, p_weight_kg numeric, p_steps integer,
  p_body_fat_percent numeric, p_circumferences_cm jsonb, p_replace boolean
)
returns public.progress_metrics language plpgsql security definer set search_path = '' as $$
declare
  saved public.progress_metrics;
begin
  if not coalesce(or_private.is_relationship_trainee(p_relationship_id), false) then
    raise insufficient_privilege using message = 'relationship_unavailable';
  end if;
  if p_measured_on is null or not isfinite(p_measured_on) or p_replace is null
    or (p_weight_kg is not null and not (p_weight_kg >= 0.01 and p_weight_kg < 9999.995))
    or (p_steps is not null and p_steps < 0)
    or (p_body_fat_percent is not null and not (p_body_fat_percent between 0 and 100))
    or not coalesce(or_private.valid_circumferences(p_circumferences_cm), false)
    or (p_weight_kg is null and p_steps is null and p_body_fat_percent is null and p_circumferences_cm = '{}')
  then
    raise invalid_parameter_value using message = 'invalid_measurement';
  end if;

  insert into public.progress_metrics as previous (
    relationship_id, measured_on, weight_kg, steps, body_fat_percent, circumferences_cm
  ) values (p_relationship_id, p_measured_on, p_weight_kg, p_steps, p_body_fat_percent, p_circumferences_cm)
  on conflict (relationship_id, measured_on) do update set
    weight_kg = case when p_replace then excluded.weight_kg else coalesce(excluded.weight_kg, previous.weight_kg) end,
    steps = case when p_replace then excluded.steps else coalesce(excluded.steps, previous.steps) end,
    body_fat_percent = case when p_replace then excluded.body_fat_percent
      else coalesce(excluded.body_fat_percent, previous.body_fat_percent) end,
    circumferences_cm = case when p_replace then excluded.circumferences_cm
      else previous.circumferences_cm || excluded.circumferences_cm end,
    updated_at = now()
  returning * into saved;
  return saved;
end;
$$;

create function public.record_progress_metrics_v1(
  p_relationship_id uuid, p_measured_on date, p_weight_kg numeric default null, p_steps integer default null,
  p_body_fat_percent numeric default null, p_circumferences_cm jsonb default '{}', p_replace boolean default false
)
returns public.progress_metrics language sql set search_path = '' as $$
  select or_private.record_progress_metrics(
    p_relationship_id, p_measured_on, p_weight_kg, p_steps, p_body_fat_percent, p_circumferences_cm, p_replace
  );
$$;

create function public.progress_period_summary_v1(p_relationship_id uuid, p_start date, p_end date)
returns table (
  measurement_count bigint, average_weight_kg numeric, average_steps numeric,
  average_body_fat_percent numeric, average_circumferences_cm jsonb
)
language plpgsql stable set search_path = '' as $$
begin
  if not coalesce(or_private.can_access(p_relationship_id), false) then
    raise insufficient_privilege using message = 'relationship_unavailable';
  end if;
  if p_start is null or p_end is null or not isfinite(p_start) or not isfinite(p_end) or p_end < p_start then
    raise invalid_parameter_value using message = 'invalid_measurement_period';
  end if;
  return query
  with observations as (
    select m.weight_kg, m.steps, m.body_fat_percent, m.circumferences_cm
    from public.progress_metrics m
    where m.relationship_id = p_relationship_id and m.measured_on between p_start and p_end
  ),
  circumference_averages as (
    select c.key, round(avg(c.value::numeric), 2) as average
    from observations o cross join lateral pg_catalog.jsonb_each(o.circumferences_cm) c
    group by c.key
  )
  select count(*), round(avg(o.weight_kg), 2), round(avg(o.steps), 2), round(avg(o.body_fat_percent), 2),
    coalesce((select jsonb_object_agg(c.key, c.average) from circumference_averages c), '{}'::jsonb)
  from observations o;
end;
$$;

create function or_private.protein_mode(p_relationship_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when not coalesce(or_private.can_access(p_relationship_id), false) then 'hidden'
    when access.tier = 'premium' then 'required'
    when access.tier is not null and coalesce(p.optional_protein_enabled, false) then 'optional'
    else 'hidden'
  end
  from (select or_private.current_tier(p_relationship_id) as tier) access
  left join public.nutrition_preferences p on p.relationship_id = p_relationship_id;
$$;

create function or_private.set_nutrition_preferences(
  p_relationship_id uuid, p_optional_protein_enabled boolean, p_target_grams numeric,
  p_menu_enabled boolean, p_technique_video_enabled boolean
)
returns public.nutrition_preferences language plpgsql security definer set search_path = '' as $$
declare
  saved public.nutrition_preferences;
begin
  if not coalesce(or_private.is_relationship_coach(p_relationship_id), false) then
    raise insufficient_privilege using message = 'relationship_unavailable';
  end if;
  if p_optional_protein_enabled is null or p_menu_enabled is null or p_technique_video_enabled is null
    or (p_target_grams is not null and not (p_target_grams >= 0.01 and p_target_grams < 9999.995))
  then
    raise invalid_parameter_value using message = 'invalid_nutrition_preferences';
  end if;

  insert into public.nutrition_preferences (
    relationship_id, optional_protein_enabled, daily_protein_target_grams, menu_enabled, technique_video_enabled
  ) values (p_relationship_id, p_optional_protein_enabled, p_target_grams, p_menu_enabled, p_technique_video_enabled)
  on conflict (relationship_id) do update set
    optional_protein_enabled = excluded.optional_protein_enabled,
    daily_protein_target_grams = excluded.daily_protein_target_grams,
    menu_enabled = excluded.menu_enabled,
    technique_video_enabled = excluded.technique_video_enabled,
    updated_at = now()
  returning * into saved;
  return saved;
end;
$$;

create function public.set_nutrition_preferences_v1(
  p_relationship_id uuid, p_optional_protein_enabled boolean, p_target_grams numeric,
  p_menu_enabled boolean default false, p_technique_video_enabled boolean default false
)
returns public.nutrition_preferences language sql set search_path = '' as $$
  select or_private.set_nutrition_preferences(
    p_relationship_id, p_optional_protein_enabled, p_target_grams, p_menu_enabled, p_technique_video_enabled
  );
$$;

create function or_private.nutrition_settings(p_relationship_id uuid)
returns table(protein_mode text, daily_protein_target_grams numeric, technique_video_available boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(or_private.can_access(p_relationship_id), false) then
    raise insufficient_privilege using message = 'relationship_unavailable';
  end if;
  return query
  select mode.value,
    case when mode.value <> 'hidden' then p.daily_protein_target_grams end,
    coalesce(tier.value = 'premium' or (tier.value is not null and p.technique_video_enabled), false)
  from (select or_private.protein_mode(p_relationship_id) as value) mode
  cross join (select or_private.current_tier(p_relationship_id) as value) tier
  left join public.nutrition_preferences p on p.relationship_id = p_relationship_id;
end;
$$;

create function public.nutrition_settings_v1(p_relationship_id uuid)
returns table(protein_mode text, daily_protein_target_grams numeric, technique_video_available boolean)
language sql stable set search_path = '' as $$
  select * from or_private.nutrition_settings(p_relationship_id);
$$;

create function or_private.record_protein(p_relationship_id uuid, p_consumed_on date, p_grams numeric)
returns public.protein_entries language plpgsql security definer set search_path = '' as $$
declare
  saved public.protein_entries;
  goal numeric;
begin
  if not coalesce(or_private.is_relationship_trainee(p_relationship_id), false) then
    raise insufficient_privilege using message = 'relationship_unavailable';
  end if;
  if or_private.protein_mode(p_relationship_id) = 'hidden' then
    raise insufficient_privilege using message = 'protein_tracking_unavailable';
  end if;
  if p_consumed_on is null or not isfinite(p_consumed_on) or p_grams is null or not (p_grams >= 0 and p_grams < 9999.995) then
    raise invalid_parameter_value using message = 'invalid_protein_entry';
  end if;

  select p.daily_protein_target_grams into goal
  from public.nutrition_preferences p where p.relationship_id = p_relationship_id;

  insert into public.protein_entries (relationship_id, consumed_on, grams, target_grams)
  values (p_relationship_id, p_consumed_on, p_grams, goal)
  on conflict (relationship_id, consumed_on) do update set grams = excluded.grams, updated_at = now()
  returning * into saved;
  return saved;
end;
$$;

create function public.record_protein_v1(p_relationship_id uuid, p_consumed_on date, p_grams numeric)
returns public.protein_entries language sql set search_path = '' as $$
  select or_private.record_protein(p_relationship_id, p_consumed_on, p_grams);
$$;

-- R20: reviewed versions are explicit operator data; the migration enables no templates.
create table or_private.menu_templates (
  id uuid primary key,
  approval_reference text not null check (length(btrim(approval_reference)) between 1 and 200),
  approved_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  weight_range numrange not null check (not isempty(weight_range)),
  disclaimer text not null check (length(btrim(disclaimer)) between 1 and 4000),
  menu jsonb not null check (
    case when jsonb_typeof(menu) = 'array' then jsonb_array_length(menu) between 1 and 100 else false end
    and pg_column_size(menu) <= 65536
  )
);

alter table or_private.menu_templates enable row level security;
revoke all on table or_private.menu_templates from public, anon, authenticated, service_role;

create function or_private.suggest_menu(p_relationship_id uuid, p_measured_on date)
returns table(status text, template_id uuid, disclaimer text, menu jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare
  measured_weight numeric;
begin
  if not coalesce(or_private.can_access(p_relationship_id), false) then
    raise insufficient_privilege using message = 'relationship_unavailable';
  end if;
  if p_measured_on is null or not isfinite(p_measured_on) then
    raise invalid_parameter_value using message = 'invalid_measurement_date';
  end if;
  if not exists (
    select 1 from public.nutrition_preferences p
    where p.relationship_id = p_relationship_id and p.menu_enabled
  ) or not exists (
    select 1 from or_private.menu_templates t where t.withdrawn_at is null
  ) then
    return query select 'disabled', null::uuid, null::text, null::jsonb;
    return;
  end if;

  select m.weight_kg into measured_weight from public.progress_metrics m
  where m.relationship_id = p_relationship_id and m.measured_on = p_measured_on;
  if measured_weight is null then
    return query select 'measurement_required', null::uuid, null::text, null::jsonb;
    return;
  end if;

  return query
  select 'ready', t.id, t.disclaimer, t.menu
  from or_private.menu_templates t
  where t.withdrawn_at is null and t.weight_range @> measured_weight
  order by t.approved_at desc, t.id
  limit 1;
  if not found then
    return query select 'no_matching_template', null::uuid, null::text, null::jsonb;
  end if;
end;
$$;

create function public.suggest_menu_v1(p_relationship_id uuid, p_measured_on date)
returns table(status text, template_id uuid, disclaimer text, menu jsonb)
language sql stable set search_path = '' as $$
  select * from or_private.suggest_menu(p_relationship_id, p_measured_on);
$$;

-- R19, R25, R06: exact reservation keys in dedicated private Storage buckets.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('or-progress-photos', 'or-progress-photos', false, 10485760, array['image/jpeg','image/png','image/webp','image/heic','image/heif']),
  ('or-technique-videos', 'or-technique-videos', false, 52428800, array['video/mp4','video/quicktime','video/webm']),
  ('or-medical-documents', 'or-medical-documents', false, 12582912, array['application/pdf','image/jpeg','image/png']);

create table public.private_media (
  id uuid primary key,
  relationship_id uuid not null references public.coach_trainees(id) on delete restrict,
  owner_id uuid not null references public.profiles(id) on delete restrict,
  kind text not null check (kind in ('progress_photo','technique_video','medical_document')),
  state text not null default 'reserved' check (state in ('reserved','ready','failed','superseded','deletion_pending','deleted')),
  bucket_id text generated always as (
    case kind
      when 'progress_photo' then 'or-progress-photos'
      when 'technique_video' then 'or-technique-videos'
      when 'medical_document' then 'or-medical-documents'
    end
  ) stored,
  object_name text generated always as (id::text) stored,
  photo_month date,
  photo_angle text,
  share_with_coach boolean not null default false,
  reserved_until timestamptz not null default (now() + interval '1 hour'),
  created_at timestamptz not null default now(),
  uploaded_at timestamptz,
  updated_at timestamptz not null default now(),
  check (
    (kind = 'progress_photo' and photo_month is not null and isfinite(photo_month)
      and extract(day from photo_month) = 1
      and photo_angle is not null and photo_angle in ('front','side','back'))
    or (kind <> 'progress_photo' and photo_month is null and photo_angle is null)
  ),
  check (kind <> 'medical_document' or not share_with_coach)
);
create index private_media_relationship_history on public.private_media (relationship_id, created_at desc);
create unique index private_media_ready_photo_slot on public.private_media (relationship_id, photo_month, photo_angle)
  where kind = 'progress_photo' and state = 'ready';
create unique index private_media_reserved_photo_slot on public.private_media (relationship_id, photo_month, photo_angle)
  where kind = 'progress_photo' and state = 'reserved';
create unique index private_media_object on public.private_media (bucket_id, object_name);

create table or_private.media_deletion_approvals (
  media_id uuid primary key references public.private_media(id) on delete restrict,
  approval_reference text not null check (length(btrim(approval_reference)) between 1 and 200),
  approved_at timestamptz not null default now(),
  next_attempt_at timestamptz default '-infinity'
);
create index media_deletion_due on or_private.media_deletion_approvals (next_attempt_at, approved_at, media_id)
  where next_attempt_at is not null;

alter table public.private_media enable row level security;
alter table or_private.media_deletion_approvals enable row level security;
revoke all on table public.private_media, or_private.media_deletion_approvals from public, anon, authenticated, service_role;
grant select on public.private_media to authenticated;

create policy media_related_read on public.private_media for select to authenticated
  using (
    or_private.can_access(relationship_id)
    and (
      owner_id = (select auth.uid()) or (
        state = 'ready' and share_with_coach and kind <> 'medical_document'
        and or_private.is_relationship_coach(relationship_id)
      )
    )
  );

create function or_private.can_read_private_media(p_media_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.private_media m
    where m.id = p_media_id and m.state = 'ready' and or_private.can_access(m.relationship_id)
      and (m.owner_id = (select auth.uid()) or (
        m.share_with_coach and m.kind <> 'medical_document' and or_private.is_relationship_coach(m.relationship_id)
      ))
  );
$$;

create function or_private.can_upload_private_media(p_bucket_id text, p_object_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.private_media m
    where m.bucket_id = p_bucket_id and m.object_name = p_object_name
      and m.owner_id = (select auth.uid()) and m.state = 'reserved'
      and m.reserved_until >= now() and or_private.is_relationship_trainee(m.relationship_id)
  );
$$;

create policy media_insert_reserved_object on storage.objects for insert to authenticated
  with check (
    bucket_id in ('or-progress-photos', 'or-technique-videos', 'or-medical-documents')
    and or_private.can_upload_private_media(bucket_id, name)
  );

-- Storage exposes no direct SELECT or upsert policy for these buckets.
-- A trusted server issues expiring URLs only after requesting an authorized locator.
create function or_private.private_media_download(p_media_id uuid)
returns table(bucket_id text, object_name text) language plpgsql security definer set search_path = '' as $$
declare
  media public.private_media;
begin
  select m.* into media from public.private_media m
  where m.id = p_media_id and m.state = 'ready'
    and (m.owner_id = (select auth.uid()) or (m.share_with_coach and m.kind <> 'medical_document'))
    and or_private.can_read_private_media(p_media_id)
  for share;
  if not found then
    raise insufficient_privilege using message = 'media_unavailable';
  end if;
  perform or_private.consume_rate('media_download', 90);
  perform or_private.audit('media_download_authorized', media.relationship_id, media.id);
  return query select media.bucket_id, media.object_name;
end;
$$;

create function public.private_media_download_v1(p_media_id uuid)
returns table(bucket_id text, object_name text) language sql set search_path = '' as $$
  select * from or_private.private_media_download(p_media_id);
$$;

create function or_private.reserve_private_media(
  p_media_id uuid, p_relationship_id uuid, p_kind text,
  p_photo_month date, p_photo_angle text, p_share_with_coach boolean
)
returns public.private_media language plpgsql security definer set search_path = '' as $$
declare
  saved public.private_media;
begin
  if not coalesce(or_private.is_relationship_trainee(p_relationship_id), false) then
    raise insufficient_privilege using message = 'relationship_unavailable';
  end if;
  perform or_private.consume_rate('media_reserve', 30);
  if p_media_id is null or p_kind is null or p_kind not in ('progress_photo','technique_video','medical_document')
    or p_share_with_coach is null or (p_kind = 'medical_document' and p_share_with_coach)
    or (
      p_kind = 'progress_photo' and (
        p_photo_month is null or not isfinite(p_photo_month) or extract(day from p_photo_month) <> 1
        or p_photo_angle is null or p_photo_angle not in ('front','side','back')
      )
    )
    or (p_kind <> 'progress_photo' and (p_photo_month is not null or p_photo_angle is not null))
  then
    raise invalid_parameter_value using message = 'invalid_media_reservation';
  end if;

  -- Serialize per relationship to bound reservations and reliably reopen an expired photo slot.
  perform 1 from public.coach_trainees r where r.id = p_relationship_id and r.active for update;
  if not found then
    raise insufficient_privilege using message = 'relationship_unavailable';
  end if;

  select m.* into saved from public.private_media m
  where m.id = p_media_id and m.owner_id = (select auth.uid()) and m.relationship_id = p_relationship_id;
  if found then
    if saved.kind = p_kind and saved.photo_month is not distinct from p_photo_month
      and saved.photo_angle is not distinct from p_photo_angle and saved.share_with_coach = p_share_with_coach
    then
      return saved;
    end if;
    raise sqlstate 'PT409' using message = 'media_reservation_conflict';
  end if;

  if p_kind = 'technique_video' and not (
    select s.technique_video_available from or_private.nutrition_settings(p_relationship_id) s
  ) then
    raise insufficient_privilege using message = 'technique_video_unavailable';
  end if;

  if (
    select count(*) from public.private_media m
    where m.relationship_id = p_relationship_id and m.created_at > now() - interval '1 hour'
  ) >= 30 then
    raise sqlstate 'PT429' using message = 'media_reservation_rate_limited';
  end if;

  if p_kind = 'progress_photo' then
    update public.private_media m set state = 'failed', updated_at = now()
    where m.relationship_id = p_relationship_id and m.photo_month = p_photo_month and m.photo_angle = p_photo_angle
      and m.state = 'reserved' and m.reserved_until < now();
  end if;

  begin
    insert into public.private_media (id, relationship_id, owner_id, kind, photo_month, photo_angle, share_with_coach)
    values (p_media_id, p_relationship_id, (select auth.uid()), p_kind, p_photo_month, p_photo_angle, p_share_with_coach)
    returning * into saved;
  exception when unique_violation then
    raise sqlstate 'PT409' using message = 'media_reservation_conflict';
  end;
  return saved;
end;
$$;

create function public.reserve_private_media_v1(
  p_media_id uuid, p_relationship_id uuid, p_kind text, p_photo_month date default null,
  p_photo_angle text default null, p_share_with_coach boolean default false
)
returns public.private_media language sql set search_path = '' as $$
  select or_private.reserve_private_media(
    p_media_id, p_relationship_id, p_kind, p_photo_month, p_photo_angle, p_share_with_coach
  );
$$;

create function or_private.lock_owned_media(p_media_id uuid)
returns public.private_media language plpgsql security definer set search_path = '' as $$
declare
  media public.private_media;
begin
  select m.* into media from public.private_media m
  where m.id = p_media_id and m.owner_id = (select auth.uid()) and or_private.is_relationship_trainee(m.relationship_id)
  for update;
  if not found then
    raise insufficient_privilege using message = 'media_unavailable';
  end if;
  return media;
end;
$$;

create function or_private.finalize_private_media(p_media_id uuid)
returns public.private_media language plpgsql security definer set search_path = '' as $$
declare
  media public.private_media := or_private.lock_owned_media(p_media_id);
begin
  if media.state = 'ready' then
    return media;
  end if;
  if media.state <> 'reserved' then
    raise sqlstate 'PT409' using message = 'media_reservation_closed';
  end if;
  if not exists (
    select 1 from storage.objects o where o.bucket_id = media.bucket_id and o.name = media.object_name
  ) then
    raise raise_exception using message = 'upload_not_found';
  end if;

  if media.kind = 'progress_photo' then
    update public.private_media m
    set state = 'superseded', updated_at = now()
    where m.relationship_id = media.relationship_id and m.photo_month = media.photo_month
      and m.photo_angle = media.photo_angle and m.state = 'ready';
  end if;
  update public.private_media m set state = 'ready', uploaded_at = now(), updated_at = now()
  where m.id = media.id returning * into media;
  perform or_private.audit('media_upload_finalized', media.relationship_id, media.id);
  return media;
end;
$$;

create function or_private.fail_private_media_upload(p_media_id uuid)
returns public.private_media language plpgsql security definer set search_path = '' as $$
declare
  media public.private_media := or_private.lock_owned_media(p_media_id);
begin
  if media.state = 'failed' then
    return media;
  end if;
  if media.state <> 'reserved' then
    raise sqlstate 'PT409' using message = 'media_reservation_closed';
  end if;
  update public.private_media m set state = 'failed', updated_at = now()
  where m.id = media.id returning * into media;
  return media;
end;
$$;

create function or_private.set_private_media_sharing(p_media_id uuid, p_shared boolean)
returns public.private_media language plpgsql security definer set search_path = '' as $$
declare
  media public.private_media := or_private.lock_owned_media(p_media_id);
begin
  if p_shared is null or (media.kind = 'medical_document' and p_shared) then
    raise invalid_parameter_value using message = 'media_sharing_unavailable';
  end if;
  if media.state <> 'ready' then
    raise sqlstate 'PT409' using message = 'media_unavailable';
  end if;
  if media.share_with_coach = p_shared then
    return media;
  end if;
  update public.private_media m set share_with_coach = p_shared, updated_at = now()
  where m.id = media.id returning * into media;
  perform or_private.audit('media_sharing_updated', media.relationship_id, media.id);
  return media;
end;
$$;

create function or_private.request_private_media_deletion(p_media_id uuid)
returns public.private_media language plpgsql security definer set search_path = '' as $$
declare
  media public.private_media := or_private.lock_owned_media(p_media_id);
begin
  if media.state in ('deletion_pending', 'deleted') then
    return media;
  end if;
  if media.state = 'reserved' then
    raise sqlstate 'PT409' using message = 'media_upload_pending';
  end if;
  update public.private_media m set state = 'deletion_pending', share_with_coach = false, updated_at = now()
  where m.id = media.id returning * into media;
  perform or_private.audit('media_deletion_requested', media.relationship_id, media.id);
  return media;
end;
$$;

create function public.finalize_private_media_v1(p_media_id uuid)
returns public.private_media language sql set search_path = '' as $$
  select or_private.finalize_private_media(p_media_id);
$$;

create function public.fail_private_media_upload_v1(p_media_id uuid)
returns public.private_media language sql set search_path = '' as $$
  select or_private.fail_private_media_upload(p_media_id);
$$;

create function public.set_private_media_sharing_v1(p_media_id uuid, p_shared boolean)
returns public.private_media language sql set search_path = '' as $$
  select or_private.set_private_media_sharing(p_media_id, p_shared);
$$;

create function public.request_private_media_deletion_v1(p_media_id uuid)
returns public.private_media language sql set search_path = '' as $$
  select or_private.request_private_media_deletion(p_media_id);
$$;

create or replace function or_private.medical_attachment_ready(p_relationship_id uuid, p_media_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.private_media m
    where m.id = p_media_id and m.relationship_id = p_relationship_id
      and m.kind = 'medical_document' and m.state = 'ready'
      and m.owner_id = (select auth.uid()) and or_private.is_relationship_trainee(p_relationship_id)
  );
$$;

alter table public.medical_clearances add constraint medical_clearances_private_media_fk
  foreign key (media_id) references public.private_media(id) on delete restrict;

create function or_private.approve_private_media_deletion(p_media_id uuid, p_approval_reference text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  relation uuid;
begin
  if p_approval_reference is null or length(btrim(p_approval_reference)) not between 1 and 200 then
    raise invalid_parameter_value using message = 'invalid_deletion_approval';
  end if;
  select m.relationship_id into relation from public.private_media m
  where m.id = p_media_id and m.state = 'deletion_pending';
  if not found then
    raise sqlstate 'PT409' using message = 'media_deletion_unavailable';
  end if;
  insert into or_private.media_deletion_approvals (media_id, approval_reference)
  values (p_media_id, p_approval_reference)
  on conflict (media_id) do nothing;
  if found then
    perform or_private.audit('media_deletion_approved', relation, p_media_id);
  end if;
end;
$$;

create function or_private.private_media_deletion_queue(p_limit integer)
returns table(media_id uuid, bucket_id text, object_name text) language sql security definer set search_path = '' as $$
  with due as (
    select a.media_id from or_private.media_deletion_approvals a
    join public.private_media m on m.id = a.media_id
    where m.state = 'deletion_pending' and a.next_attempt_at <= now()
    order by a.next_attempt_at, a.approved_at, a.media_id
    limit least(greatest(coalesce(p_limit, 50), 1), 100)
    for update of a skip locked
  ),
  claimed as (
    update or_private.media_deletion_approvals a
    set next_attempt_at = now() + interval '5 minutes'
    from due where due.media_id = a.media_id
    returning a.media_id
  )
  select m.id, m.bucket_id, m.object_name
  from claimed join public.private_media m on m.id = claimed.media_id;
$$;

create function or_private.confirm_private_media_deletion(p_media_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  media public.private_media;
begin
  select m.* into media from public.private_media m
  join or_private.media_deletion_approvals a on a.media_id = m.id
  where m.id = p_media_id and m.state in ('deletion_pending', 'deleted')
  for update of m;
  if not found then
    raise sqlstate 'PT409' using message = 'media_deletion_unavailable';
  end if;
  if media.state = 'deleted' then
    return;
  end if;
  if exists (select 1 from storage.objects o where o.bucket_id = media.bucket_id and o.name = media.object_name) then
    raise raise_exception using message = 'media_object_still_present';
  end if;
  update public.private_media m set state = 'deleted', updated_at = now() where m.id = media.id;
  update or_private.media_deletion_approvals a set next_attempt_at = null where a.media_id = media.id;
  perform or_private.audit('media_deletion_confirmed', media.relationship_id, media.id);
end;
$$;

create function public.approve_private_media_deletion_v1(p_media_id uuid, p_approval_reference text)
returns void language sql set search_path = '' as $$
  select or_private.approve_private_media_deletion(p_media_id, p_approval_reference);
$$;

create function public.private_media_deletion_queue_v1(p_limit integer default 50)
returns table(media_id uuid, bucket_id text, object_name text) language sql set search_path = '' as $$
  select * from or_private.private_media_deletion_queue(p_limit);
$$;

create function public.confirm_private_media_deletion_v1(p_media_id uuid)
returns void language sql set search_path = '' as $$
  select or_private.confirm_private_media_deletion(p_media_id);
$$;

revoke all on function
  or_private.valid_circumferences(jsonb),
  or_private.record_progress_metrics(uuid,date,numeric,integer,numeric,jsonb,boolean),
  or_private.protein_mode(uuid),
  or_private.set_nutrition_preferences(uuid,boolean,numeric,boolean,boolean),
  or_private.nutrition_settings(uuid),
  or_private.record_protein(uuid,date,numeric),
  or_private.suggest_menu(uuid,date),
  or_private.can_read_private_media(uuid),
  or_private.can_upload_private_media(text,text),
  or_private.reserve_private_media(uuid,uuid,text,date,text,boolean),
  or_private.lock_owned_media(uuid),
  or_private.finalize_private_media(uuid),
  or_private.fail_private_media_upload(uuid),
  or_private.set_private_media_sharing(uuid,boolean),
  or_private.request_private_media_deletion(uuid),
  or_private.medical_attachment_ready(uuid,uuid),
  or_private.approve_private_media_deletion(uuid,text),
  or_private.private_media_deletion_queue(integer),
  or_private.confirm_private_media_deletion(uuid),
  public.record_progress_metrics_v1(uuid,date,numeric,integer,numeric,jsonb,boolean),
  public.progress_period_summary_v1(uuid,date,date),
  public.set_nutrition_preferences_v1(uuid,boolean,numeric,boolean,boolean),
  public.nutrition_settings_v1(uuid),
  public.record_protein_v1(uuid,date,numeric),
  public.suggest_menu_v1(uuid,date),
  or_private.private_media_download(uuid),
  public.private_media_download_v1(uuid),
  public.reserve_private_media_v1(uuid,uuid,text,date,text,boolean),
  public.finalize_private_media_v1(uuid),
  public.fail_private_media_upload_v1(uuid),
  public.set_private_media_sharing_v1(uuid,boolean),
  public.request_private_media_deletion_v1(uuid),
  public.approve_private_media_deletion_v1(uuid,text),
  public.private_media_deletion_queue_v1(integer),
  public.confirm_private_media_deletion_v1(uuid)
from public, anon, authenticated, service_role;

grant execute on function
  or_private.record_progress_metrics(uuid,date,numeric,integer,numeric,jsonb,boolean),
  or_private.set_nutrition_preferences(uuid,boolean,numeric,boolean,boolean),
  or_private.nutrition_settings(uuid),
  or_private.record_protein(uuid,date,numeric),
  or_private.suggest_menu(uuid,date),
  or_private.can_read_private_media(uuid),
  or_private.can_upload_private_media(text,text),
  or_private.reserve_private_media(uuid,uuid,text,date,text,boolean),
  or_private.finalize_private_media(uuid),
  or_private.fail_private_media_upload(uuid),
  or_private.set_private_media_sharing(uuid,boolean),
  or_private.request_private_media_deletion(uuid),
  public.record_progress_metrics_v1(uuid,date,numeric,integer,numeric,jsonb,boolean),
  public.progress_period_summary_v1(uuid,date,date),
  public.set_nutrition_preferences_v1(uuid,boolean,numeric,boolean,boolean),
  public.nutrition_settings_v1(uuid),
  public.record_protein_v1(uuid,date,numeric),
  public.suggest_menu_v1(uuid,date),
  or_private.private_media_download(uuid),
  public.private_media_download_v1(uuid),
  public.reserve_private_media_v1(uuid,uuid,text,date,text,boolean),
  public.finalize_private_media_v1(uuid),
  public.fail_private_media_upload_v1(uuid),
  public.set_private_media_sharing_v1(uuid,boolean),
  public.request_private_media_deletion_v1(uuid)
to authenticated;

grant execute on function
  or_private.approve_private_media_deletion(uuid,text),
  or_private.private_media_deletion_queue(integer),
  or_private.confirm_private_media_deletion(uuid),
  public.approve_private_media_deletion_v1(uuid,text),
  public.private_media_deletion_queue_v1(integer),
  public.confirm_private_media_deletion_v1(uuid)
to service_role;
