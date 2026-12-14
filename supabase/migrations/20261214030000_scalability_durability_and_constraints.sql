-- Scalability, Performance, Idempotency & Data Durability Migration
-- Addresses: missing composite/partial indexes, O(N) jsonb_agg pagination in owner_customers,
-- OOM-safe pre-count in generate_export_payload, technique_video weekly cap of 3 (concurrency-safe),
-- exercise optimistic concurrency revision, and ON DELETE RESTRICT on business-critical engagement tables.

-- 1. Composite & partial indexes for scale (S0-S3)
create index if not exists idx_calendar_workouts_scheduled_at
  on public.calendar_workouts (scheduled_at, id);

create index if not exists idx_notifications_rel_kind_unread
  on public.notifications (relationship_id, kind, created_at desc)
  where read_at is null;

create index if not exists idx_program_assignments_active
  on public.program_assignments (relationship_id, assigned_at desc)
  where ended_at is null;

create index if not exists idx_payment_records_membership_id
  on public.payment_records (membership_id)
  where membership_id is not null;

create index if not exists idx_memberships_dates
  on public.memberships (starts_on, ends_on);

create index if not exists idx_checkins_status_sched_open
  on public.checkins (status, scheduled_date)
  where status <> 'submitted';

create index if not exists idx_exercises_coach_active_name
  on public.exercises (coach_id, name)
  where archived_at is null;

create index if not exists idx_private_media_rel_state_kind_uploaded
  on public.private_media (relationship_id, state, kind, uploaded_at desc);

create index if not exists idx_chat_messages_rel_created_desc
  on public.chat_messages (relationship_id, created_at desc, id desc);

create index if not exists idx_progress_metrics_rel_measured_desc
  on public.progress_metrics (relationship_id, measured_on desc);

-- 2. Prevent accidental cascading deletion of business-critical engagement/health history
-- if a coach_trainees row were ever deleted directly. Authorized privacy erasure uses explicit
-- or_private erasure routines rather than raw coach_trainees CASCADE.
do $$
declare
  rec record;
begin
  for rec in
    select c.conname, t.relname as table_name
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    join pg_class rt on rt.oid = c.confrelid
    where n.nspname = 'public'
      and t.relname in ('checkin_schedules', 'checkins', 'pain_reports', 'chat_messages')
      and rt.relname = 'coach_trainees'
      and c.contype = 'f'
      and c.confdeltype = 'c'
  loop
    execute format('alter table public.%I drop constraint %I', rec.table_name, rec.conname);
    execute format(
      'alter table public.%I add constraint %I foreign key (relationship_id) references public.coach_trainees(id) on delete restrict',
      rec.table_name,
      rec.conname
    );
  end loop;
end $$;

-- 3. Exercise optimistic concurrency revision
alter table public.exercises
  add column if not exists revision integer not null default 1;

create or replace function or_private.save_exercise_v3(
  p_id uuid,
  p_name text,
  p_category text,
  p_equipment text[],
  p_instructions text,
  p_common_mistakes text,
  p_name_en text default '',
  p_key_points text default '',
  p_notes text default '',
  p_expected_revision integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_rev integer;
begin
  if v_uid is null or not exists (
    select 1 from public.profiles p where p.id = v_uid and p.role = 'coach'
  ) then
    raise insufficient_privilege using message = 'coach_required';
  end if;

  if p_expected_revision is not null then
    update public.exercises e
    set
      name = p_name,
      category = p_category,
      equipment = coalesce(p_equipment, '{}'),
      instructions = coalesce(p_instructions, ''),
      common_mistakes = coalesce(p_common_mistakes, ''),
      name_en = coalesce(p_name_en, ''),
      key_points = coalesce(p_key_points, ''),
      notes = coalesce(p_notes, ''),
      revision = e.revision + 1
    where e.id = p_id
      and e.coach_id = v_uid
      and e.revision = p_expected_revision
    returning e.revision into v_rev;

    if not found then
      raise sqlstate 'PT409' using message = 'exercise_revision_conflict';
    end if;
  else
    insert into public.exercises (
      id, coach_id, name, category, equipment, instructions, common_mistakes,
      name_en, key_points, notes, revision
    )
    values (
      coalesce(p_id, gen_random_uuid()),
      v_uid,
      p_name,
      p_category,
      coalesce(p_equipment, '{}'),
      coalesce(p_instructions, ''),
      coalesce(p_common_mistakes, ''),
      coalesce(p_name_en, ''),
      coalesce(p_key_points, ''),
      coalesce(p_notes, ''),
      1
    )
    on conflict (id) do update
      set name = excluded.name,
          category = excluded.category,
          equipment = excluded.equipment,
          instructions = excluded.instructions,
          common_mistakes = excluded.common_mistakes,
          name_en = excluded.name_en,
          key_points = excluded.key_points,
          notes = excluded.notes,
          revision = public.exercises.revision + 1
      where public.exercises.coach_id = v_uid
    returning revision into v_rev;

    if not found then
      raise insufficient_privilege using message = 'exercise_forbidden';
    end if;
  end if;

  return jsonb_build_object('id', p_id, 'revision', v_rev);
end;
$$;

create or replace function public.save_exercise_v3(
  p_id uuid,
  p_name text,
  p_category text,
  p_equipment text[],
  p_instructions text,
  p_common_mistakes text,
  p_name_en text default '',
  p_key_points text default '',
  p_notes text default '',
  p_expected_revision integer default null
)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select or_private.save_exercise_v3(
    p_id, p_name, p_category, p_equipment, p_instructions, p_common_mistakes,
    p_name_en, p_key_points, p_notes, p_expected_revision
  );
$$;

grant execute on function public.save_exercise_v3(uuid, text, text, text[], text, text, text, text, text, integer) to authenticated;

-- 4. Fix owner_customers pagination (avoid aggregating all rows into jsonb_agg before slicing)
create or replace function or_private.owner_customers(p_filters jsonb, p_sort text, p_offset integer, p_limit integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  rows jsonb;
  total bigint;
begin
  perform or_private.require_owner(false);
  if p_sort is null or p_sort not in ('name','last_activity','remaining_sessions','expiry')
    or p_offset is null or p_offset < 0 or p_offset > 100000 or p_limit is null or p_limit not between 1 and 200 then
    raise exception using errcode = '22023', message = 'invalid_page';
  end if;

  with r as (
    select x
    from or_private.customer_rows_internal(coalesce(p_filters, '{}'::jsonb)) x
  ),
  c as (
    select count(*) as cnt from r
  ),
  paged as (
    select r.x
    from r
    order by
      case when p_sort = 'name' then r.x->>'name' end collate "C" asc nulls last,
      case when p_sort = 'last_activity' then r.x->>'last_activity_at' end desc nulls last,
      case when p_sort = 'remaining_sessions' then (r.x->>'remaining_sessions')::integer end asc nulls last,
      case when p_sort = 'expiry' then r.x->>'ends_on' end asc nulls last,
      r.x->>'relationship_id'
    offset p_offset limit p_limit
  )
  select (select c.cnt from c), coalesce(jsonb_agg(paged.x), '[]'::jsonb)
  into total, rows
  from paged;

  return jsonb_build_object(
    'total', coalesce(total, 0),
    'offset', p_offset,
    'limit', p_limit,
    'rows', coalesce(rows, '[]'::jsonb)
  );
end;
$$;

-- Exact filtered count helper for export preview & selector pagination
create or replace function or_private.owner_customers_count(p_filters jsonb default '{}'::jsonb)
returns bigint
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform or_private.require_owner(false);
  return (select count(*) from or_private.customer_rows_internal(coalesce(p_filters, '{}'::jsonb)));
end;
$$;

create or replace function public.owner_customers_count_v1(p_filters jsonb default '{}'::jsonb)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select or_private.owner_customers_count(p_filters);
$$;

grant execute on function public.owner_customers_count_v1(jsonb) to authenticated;

-- 5. Fix generate_export_payload to count BEFORE building jsonb_agg (OOM prevention)
create or replace function or_private.generate_export_payload(p_job_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  j or_private.export_jobs;
  rows jsonb;
  row_count bigint;
begin
  select * into j from or_private.export_jobs where id = p_job_id;
  if not found or j.state <> 'generating' then raise exception using errcode = '42501', message = 'export_unavailable'; end if;
  if not exists (select 1 from or_private.owner_grants g where g.profile_id = j.owner_id and g.revoked_at is null) then
    raise exception using errcode = '42501', message = 'export_unavailable';
  end if;
  if j.kind = 'customers' then
    select count(*) into row_count from or_private.customer_rows_internal(j.filters);
    if row_count > 20000 then raise exception using errcode = '22023', message = 'export_too_large'; end if;
    select coalesce(jsonb_agg(x - 'email' - 'phone' - 'relationship_id' - 'membership_id' order by x->>'name' collate "C", x->>'relationship_id'), '[]'::jsonb)
      into rows from or_private.customer_rows_internal(j.filters) x;
    return jsonb_build_object('kind', j.kind, 'columns', to_jsonb(j.columns), 'filters', j.filters,
      'snapshot_at', now(), 'rows', rows);
  end if;
  return jsonb_build_object(
    'kind', j.kind,
    'columns', to_jsonb(j.columns),
    'filters', j.filters,
    'snapshot_at', now(),
    'report', or_private.financial_report_internal(
      nullif(j.filters->>'from', '')::date,
      nullif(j.filters->>'to', '')::date,
      nullif(j.filters->>'plan_id', '')::uuid,
      nullif(j.filters->>'currency', '')
    )
  );
end;
$$;

-- 6. Enforce weekly technique_video limit of 3 atomically in reserve_private_media
-- Failed/expired reservations do not permanently consume the allowance.
drop function if exists or_private.reserve_private_media(uuid, uuid, text, boolean, text, date);

create or replace function or_private.reserve_private_media(
  p_media_id uuid,
  p_relationship_id uuid,
  p_kind text,
  p_photo_month date default null,
  p_photo_angle text default null,
  p_share_with_coach boolean default false
)
returns public.private_media
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved public.private_media;
  week_start timestamptz;
begin
  if p_media_id is null or p_relationship_id is null or p_kind not in ('progress_photo', 'technique_video') then
    raise exception using errcode = '22023', message = 'invalid_media_reservation';
  end if;

  if p_kind = 'progress_photo' then
    if p_photo_angle not in ('front', 'side', 'back')
      or p_photo_month is null
      or p_photo_month <> date_trunc('month', p_photo_month)::date then
      raise exception using errcode = '22023', message = 'invalid_photo_slot';
    end if;
  elsif p_photo_angle is not null or p_photo_month is not null then
    raise exception using errcode = '22023', message = 'unexpected_photo_slot';
  end if;

  -- Serialize per relationship to bound reservations, enforce weekly caps, and reliably reopen expired slots.
  perform 1 from public.coach_trainees r where r.id = p_relationship_id and r.active for update;
  if not found then
    raise insufficient_privilege using message = 'relationship_unavailable';
  end if;

  select m.* into saved from public.private_media m
  where m.id = p_media_id and m.owner_id = (select auth.uid()) and m.relationship_id = p_relationship_id;
  if found then
    if saved.kind = p_kind and saved.photo_month is not distinct from p_photo_month
      and saved.photo_angle is not distinct from p_photo_angle
      and saved.state = 'reserved' and saved.expires_at > now() then
      return saved;
    end if;
    raise sqlstate 'PT409' using message = 'media_id_conflict';
  end if;

  if p_kind = 'technique_video' then
    if not (select s.technique_video_available from or_private.nutrition_settings(p_relationship_id) s) then
      raise insufficient_privilege using message = 'technique_video_unavailable';
    end if;

    -- Israel week starts Sunday 00:00 Asia/Jerusalem.
    week_start := (date_trunc('week', timezone('Asia/Jerusalem', now()) + interval '1 day') - interval '1 day') at time zone 'Asia/Jerusalem';
    if (
      select count(*) from public.private_media m
      where m.relationship_id = p_relationship_id
        and m.kind = 'technique_video'
        and (m.state = 'ready' or (m.state = 'reserved' and m.expires_at > now()))
        and m.created_at >= week_start
    ) >= 3 then
      raise sqlstate 'PT409' using message = 'technique_video_limit_reached';
    end if;
  end if;

  if (
    select count(*) from public.private_media m
    where m.relationship_id = p_relationship_id and m.created_at > now() - interval '1 hour'
  ) >= 30 then
    raise sqlstate 'PT429' using message = 'media_reservation_rate_limited';
  end if;

  if p_kind = 'progress_photo' then
    update public.private_media m set state = 'failed', updated_at = now()
    where m.relationship_id = p_relationship_id and m.kind = 'progress_photo'
      and m.photo_month = p_photo_month and m.photo_angle = p_photo_angle
      and m.state = 'reserved' and m.expires_at <= now();

    if exists (
      select 1 from public.private_media m
      where m.relationship_id = p_relationship_id and m.kind = 'progress_photo'
        and m.photo_month = p_photo_month and m.photo_angle = p_photo_angle
        and m.state in ('reserved', 'ready')
    ) then
      raise sqlstate 'PT409' using message = 'media_reservation_conflict';
    end if;
  end if;

  insert into public.private_media (
    id, owner_id, relationship_id, kind, state, share_with_coach,
    photo_angle, photo_month, expires_at
  ) values (
    p_media_id, (select auth.uid()), p_relationship_id, p_kind, 'reserved', coalesce(p_share_with_coach, false),
    p_photo_angle, p_photo_month, now() + interval '15 minutes'
  )
  returning * into saved;

  return saved;
end;
$$;
