-- OR V1 R02–R09, R30. Health material stays private, and all publication and
-- configurable membership enforcement require an explicitly approved version.

create table public.onboarding (
  relationship_id uuid primary key references public.coach_trainees(id),
  revision integer not null default 0 check (revision >= 0),
  full_name text check (char_length(btrim(full_name)) between 1 and 200),
  birth_date date,
  age_years integer check (age_years between 0 and 130),
  email text check (char_length(email) <= 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  phone text check (phone ~ '^[+0-9() .-]{5,35}$' and phone ~ '[0-9]'),
  preferred_address text check (char_length(btrim(preferred_address)) between 1 and 200),
  city text check (char_length(btrim(city)) between 1 and 200),
  tier text check (tier in ('basic','premium','personal','group')),
  motivation text check (char_length(motivation) <= 4000),
  daily_routine text check (char_length(daily_routine) <= 4000),
  previous_experience text check (char_length(previous_experience) <= 4000),
  training_levels text[] check (
    cardinality(training_levels) between 1 and 4
    and array_ndims(training_levels) = 1
    and training_levels <@ array['beginner','returning','intermediate','advanced']
  ),
  workouts_per_week integer check (workouts_per_week between 1 and 5),
  workout_minutes integer check (workout_minutes in (30,45,60,75)),
  training_location text check (training_location in ('studio','gym','home','hybrid')),
  equipment text[] check (cardinality(equipment) <= 100 and char_length(equipment::text) <= 4000),
  goals text[] check (
    cardinality(goals) between 1 and 4
    and array_ndims(goals) = 1
    and goals <@ array['body_composition','strength','endurance','health']
  ),
  exercise_preferences text check (char_length(exercise_preferences) <= 4000),
  preferred_training_times text check (char_length(preferred_training_times) <= 1000),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);

create table public.content_versions (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('health','terms')),
  tier text,
  version integer not null check (version > 0),
  content jsonb not null check (jsonb_typeof(content) = 'object' and pg_column_size(content) <= 262144),
  approved_at timestamptz,
  unique nulls not distinct(kind,tier,version),
  check (
    (kind = 'health' and tier is null)
    or (kind = 'terms' and coalesce(tier in ('basic','premium','personal','group'),false))
  )
);

create table public.membership_policies (
  id uuid primary key default gen_random_uuid(),
  terms_id uuid not null unique references public.content_versions(id),
  automatic_renewal boolean not null default false,
  freeze_max_days integer check (freeze_max_days between 1 and 365),
  freeze_notice_days integer check (freeze_notice_days between 0 and 365),
  freeze_extends_term boolean not null default false,
  response_window text check (char_length(btrim(response_window)) between 1 and 2000),
  operating_hours jsonb check (jsonb_typeof(operating_hours) = 'object' and pg_column_size(operating_hours) <= 4096),
  renewal_notice_days integer check (renewal_notice_days between 0 and 365),
  approved_at timestamptz
);

create table public.membership_business_days (
  day date primary key,
  is_business_day boolean not null
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  relationship_id uuid not null references public.coach_trainees(id),
  tier text not null check (tier in ('basic','premium','personal','group')),
  starts_on date not null,
  ends_on date not null check (ends_on > starts_on),
  initial_months integer not null check (initial_months in (3,6)),
  status text not null default 'active' check (status in ('active','cancelled','expired','changed')),
  revision integer not null default 0 check (revision >= 0),
  remaining_sessions integer check (remaining_sessions >= 0),
  initial_sessions integer check (initial_sessions >= 0),
  cancellation_requested_on date,
  cancellation_deadline date,
  policy_id uuid references public.membership_policies(id),
  unique (id,relationship_id)
);
create unique index memberships_live_relationship on public.memberships(relationship_id) where status = 'active';
create index memberships_relationship_history on public.memberships(relationship_id, starts_on desc);
create index memberships_due on public.memberships(ends_on) where status = 'active';

create table public.membership_events (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null,
  relationship_id uuid not null,
  request_id uuid,
  kind text not null check (kind in (
    'started','renewed','freeze_scheduled','freeze_revoked','cancellation_requested',
    'cancellation_withdrawn','cancelled','expired','changed','session_used','policy_adopted'
  )),
  occurred_at timestamptz not null default now(),
  data jsonb not null default '{}'::jsonb,
  request jsonb,
  result jsonb,
  foreign key (membership_id,relationship_id) references public.memberships(id,relationship_id)
);
create unique index membership_operation_receipt on public.membership_events(membership_id,request_id)
  where request_id is not null and kind <> 'session_used';
create unique index membership_training_receipt on public.membership_events(relationship_id,request_id)
  where kind = 'session_used';
create index membership_events_relationship_time on public.membership_events(relationship_id, occurred_at desc);

create table public.membership_freezes (
  id uuid primary key,
  membership_id uuid not null references public.memberships(id),
  starts_on date not null,
  ends_on date not null check (ends_on > starts_on),
  cancelled_at timestamptz
);
create index membership_freezes_membership on public.membership_freezes(membership_id, starts_on) where cancelled_at is null;

create table public.consents (
  relationship_id uuid not null references public.coach_trainees(id),
  content_version_id uuid not null references public.content_versions(id),
  signed_name text not null check (char_length(btrim(signed_name)) between 3 and 200),
  signed_at timestamptz not null default now(),
  primary key (relationship_id,content_version_id)
);

create table public.health_declarations (
  id uuid primary key default gen_random_uuid(),
  relationship_id uuid not null references public.coach_trainees(id),
  content_version_id uuid not null references public.content_versions(id),
  request_id uuid,
  signed_name text not null check (char_length(btrim(signed_name)) between 3 and 200),
  signed_at timestamptz not null default clock_timestamp(),
  expires_on date not null,
  answers jsonb not null check (jsonb_typeof(answers) = 'object' and pg_column_size(answers) <= 32768),
  clearance_required boolean not null,
  unique (relationship_id,request_id),
  unique (id,relationship_id)
);
create index health_declarations_relationship_time on public.health_declarations(relationship_id,signed_at desc,id desc);

create table public.medical_clearances (
  id uuid primary key default gen_random_uuid(),
  relationship_id uuid not null,
  declaration_id uuid not null,
  media_id uuid not null unique,
  issued_on date not null,
  submitted_at timestamptz not null default now(),
  review_state text not null default 'pending' check (review_state in ('pending','approved','rejected')),
  reviewed_at timestamptz,
  valid_until date,
  foreign key (declaration_id,relationship_id) references public.health_declarations(id,relationship_id),
  check (
    (review_state = 'pending' and reviewed_at is null and valid_until is null)
    or (review_state = 'rejected' and reviewed_at is not null and valid_until is null)
    or (review_state = 'approved' and reviewed_at is not null and valid_until > issued_on
      and valid_until <= (issued_on + interval '3 months')::date)
  )
);
create index medical_clearances_declaration on public.medical_clearances(declaration_id, valid_until);

create function or_private.today()
returns date
language sql stable set search_path = ''
as $$ select timezone('Asia/Jerusalem',current_timestamp)::date $$;

create function or_private.is_relationship_trainee(p_relationship_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select or_private.has_live_session() and exists (
    select 1 from public.coach_trainees r
    where r.id = p_relationship_id and r.trainee_id = auth.uid() and r.active
  )
$$;

create function or_private.current_tier(p_relationship_id uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select m.tier
  from public.memberships m
  where m.relationship_id = p_relationship_id and m.status = 'active'
    and or_private.today() >= m.starts_on and or_private.today() < m.ends_on
    and not exists (
      select 1 from public.membership_freezes f where f.membership_id = m.id
        and f.cancelled_at is null and or_private.today() >= f.starts_on and or_private.today() < f.ends_on
    )
$$;

create function or_private.can_read_or_content(p_kind text,p_tier text,p_content_version_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select or_private.has_live_session() and (
    (p_kind = 'health' and exists (
      select 1 from public.coach_trainees r where r.trainee_id = auth.uid() and r.active
    ))
    or (p_kind = 'terms' and (
      or_private.is_coach()
      or exists (
        select 1 from public.coach_trainees r
        where r.trainee_id = auth.uid() and r.active and (
          exists (select 1 from public.memberships m where m.relationship_id = r.id and m.status = 'active' and m.tier = p_tier)
          or exists (select 1 from public.onboarding o where o.relationship_id = r.id and o.tier = p_tier
            and not exists (select 1 from public.memberships m where m.relationship_id = r.id and m.status = 'active'))
          or exists (select 1 from public.consents c where c.relationship_id = r.id and c.content_version_id = p_content_version_id)
        )
      )
    ))
  )
$$;

create function or_private.lock_reviewed_version()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op <> 'INSERT' and old.approved_at is not null then
    raise exception using errcode = '55000', message = 'published_content_immutable';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  if new.approved_at is null then
    return new;
  end if;

  if tg_table_name = 'content_versions' then
    if new.kind = 'health' then
      if jsonb_typeof(new.content->'questions') is distinct from 'array' then
        raise exception using errcode = '22023', message = 'invalid_health_content';
      end if;
      if jsonb_array_length(new.content->'questions') not between 1 and 100
        or exists (
          select 1 from jsonb_array_elements(new.content->'questions') as q
          where jsonb_typeof(q) is distinct from 'object'
            or jsonb_typeof(q->'id') is distinct from 'string'
            or coalesce(q->>'id','') !~ '^[a-zA-Z0-9_-]{1,64}$'
            or coalesce(char_length(btrim(q->>'text')),0) not between 1 and 2000
            or jsonb_typeof(q->'text') is distinct from 'string'
        )
        or (select count(distinct q->>'id') from jsonb_array_elements(new.content->'questions') q)
          <> jsonb_array_length(new.content->'questions')
      then
        raise exception using errcode = '22023', message = 'invalid_health_content';
      end if;
    elsif jsonb_typeof(new.content->'text') is distinct from 'string'
       or jsonb_typeof(new.content->'disclaimer') is distinct from 'string'
       or coalesce(char_length(btrim(new.content->>'text')),0) < 1
       or coalesce(char_length(btrim(new.content->>'disclaimer')),0) < 1 then
      raise exception using errcode = '22023', message = 'invalid_terms_content';
    end if;
  else
    if not exists (
      select 1 from public.content_versions c where c.id = new.terms_id
        and c.kind = 'terms' and c.approved_at is not null and c.approved_at <= now()
        and (c.tier <> 'basic' or new.freeze_max_days is null)
        and (c.tier <> 'personal' or new.freeze_max_days is null or new.freeze_max_days <= 7)
        and (not new.automatic_renewal or c.tier in ('basic','premium'))
    ) then
      raise exception using errcode = '22023', message = 'invalid_membership_policy';
    end if;
  end if;
  return new;
end;
$$;

create trigger content_lock_reviewed
before insert or update or delete on public.content_versions
for each row execute function or_private.lock_reviewed_version();

create trigger membership_policy_lock_reviewed
before insert or update or delete on public.membership_policies
for each row execute function or_private.lock_reviewed_version();

create function or_private.business_deadline(p_renewal date,p_business_days integer)
returns date
language sql stable set search_path = ''
as $$
  with deadline as (
    select day from public.membership_business_days
    where day < p_renewal and is_business_day
    order by day desc
    offset (p_business_days - 1) limit 1
  )
  select day from deadline
  where (select count(*) from public.membership_business_days where day >= deadline.day and day < p_renewal)
    = p_renewal - deadline.day
$$;

create function or_private.active_content(p_kind text,p_tier text)
returns uuid
language sql stable set search_path = ''
as $$
  select c.id from public.content_versions c
  where c.kind = p_kind and c.tier is not distinct from p_tier
    and c.approved_at is not null and c.approved_at <= now()
  order by c.version desc limit 1
$$;

create function or_private.membership_result(p_membership public.memberships)
returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb(p_membership) || jsonb_build_object(
    'remaining_days', case when p_membership.status = 'active'
      then greatest(p_membership.ends_on - greatest(or_private.today(),p_membership.starts_on),0)
      else 0 end,
    'freeze_active', exists (
      select 1 from public.membership_freezes f where f.membership_id = p_membership.id
        and f.cancelled_at is null and or_private.today() >= f.starts_on and or_private.today() < f.ends_on
    )
  )
$$;

create function or_private.save_onboarding(
  p_relationship_id uuid,p_expected_revision integer,p_patch jsonb,p_complete boolean
)
returns public.onboarding
language plpgsql security definer set search_path = ''
as $$
declare
  draft public.onboarding;
  existing public.onboarding;
  assigned_tier text;
begin
  if not coalesce(or_private.is_relationship_trainee(p_relationship_id),false) then
    raise exception using errcode = '42501', message = 'relationship_unavailable';
  end if;
  if p_expected_revision is null or p_expected_revision < 0 or p_complete is null
    or jsonb_typeof(p_patch) is distinct from 'object' or pg_column_size(p_patch)>32768 then
    raise exception using errcode = '22023', message = 'invalid_onboarding_input';
  end if;
  if exists (
    select 1 from jsonb_each(p_patch) e
    where e.key not in (
      'full_name','birth_date','age_years','email','phone','preferred_address','city','tier',
      'motivation','daily_routine','previous_experience','training_levels','workouts_per_week',
      'workout_minutes','training_location','equipment','goals','exercise_preferences','preferred_training_times'
    )
    or (jsonb_typeof(e.value) <> 'null' and jsonb_typeof(e.value) <> case
      when e.key in ('age_years','workouts_per_week','workout_minutes') then 'number'
      when e.key in ('training_levels','equipment','goals') then 'array'
      else 'string' end)
  ) then
    raise exception using errcode = '22023', message = 'invalid_onboarding_input';
  end if;
  if exists (
    select 1 from jsonb_each(p_patch) e
    cross join lateral jsonb_array_elements(case when jsonb_typeof(e.value) = 'array' then e.value else '[]'::jsonb end) as option(item)
    where jsonb_typeof(option.item) <> 'string'
  ) then
    raise exception using errcode = '22023', message = 'invalid_onboarding_options';
  end if;

  perform 1 from public.coach_trainees r where r.id = p_relationship_id and r.active for update;
  if not found then raise exception using errcode = '42501', message = 'relationship_unavailable'; end if;

  select * into existing from public.onboarding o where o.relationship_id = p_relationship_id;
  if coalesce(existing.revision,0) <> p_expected_revision then
    raise exception using errcode = '40001', message = 'stale_onboarding_revision';
  end if;
  draft := jsonb_populate_record(existing,p_patch);
  draft.relationship_id := p_relationship_id;
  draft.revision := p_expected_revision + 1;
  draft.updated_at := now();
  draft.completed_at := existing.completed_at;
  draft.full_name := btrim(draft.full_name);

  select m.tier into assigned_tier from public.memberships m
  where m.relationship_id = p_relationship_id and m.status = 'active';

  if draft.birth_date > or_private.today() or draft.birth_date < (or_private.today() - interval '130 years')::date
    or (assigned_tier is not null and draft.tier is not null and draft.tier <> assigned_tier) then
    raise exception using errcode = '22023', message = 'invalid_onboarding_input';
  end if;

  if p_complete or existing.completed_at is not null then
    if draft.full_name is null or (draft.birth_date is null and draft.age_years is null)
      or draft.email is null or draft.phone is null or draft.preferred_address is null or draft.city is null
      or draft.tier is null or nullif(btrim(draft.motivation),'') is null
      or nullif(btrim(draft.daily_routine),'') is null or nullif(btrim(draft.previous_experience),'') is null
      or draft.training_levels is null or draft.workouts_per_week is null or draft.workout_minutes is null
      or draft.training_location is null or draft.goals is null then
      raise exception using errcode = '22023', message = 'onboarding_fields_required';
    end if;

    if p_complete and (
      not exists (
        select 1 from public.health_declarations h where h.relationship_id = p_relationship_id
          and h.expires_on > or_private.today()
          and h.content_version_id = or_private.active_content('health',null)
      ) or not exists (
        select 1 from public.consents c where c.relationship_id = p_relationship_id
          and c.content_version_id = or_private.active_content('terms',draft.tier)
      )
    ) then
      raise exception using errcode = '22023', message = 'onboarding_consents_required';
    end if;
    draft.completed_at := coalesce(existing.completed_at,now());
  end if;

  insert into public.onboarding select (draft).*
  on conflict (relationship_id) do update set
    revision = excluded.revision, full_name = excluded.full_name, birth_date = excluded.birth_date,
    age_years = excluded.age_years, email = excluded.email, phone = excluded.phone,
    preferred_address = excluded.preferred_address, city = excluded.city, tier = excluded.tier,
    motivation = excluded.motivation, daily_routine = excluded.daily_routine,
    previous_experience = excluded.previous_experience, training_levels = excluded.training_levels,
    workouts_per_week = excluded.workouts_per_week, workout_minutes = excluded.workout_minutes,
    training_location = excluded.training_location, equipment = excluded.equipment, goals = excluded.goals,
    exercise_preferences = excluded.exercise_preferences, preferred_training_times = excluded.preferred_training_times,
    updated_at = excluded.updated_at, completed_at = excluded.completed_at;
  return draft;
end;
$$;

create function or_private.accept_terms(p_relationship_id uuid,p_content_version_id uuid,p_signed_name text)
returns public.consents
language plpgsql security definer set search_path = ''
as $$
declare
  accepted public.consents;
  assigned_tier text;
begin
  if not coalesce(or_private.is_relationship_trainee(p_relationship_id),false) then
    raise exception using errcode = '42501', message = 'relationship_unavailable';
  end if;
  perform 1 from public.coach_trainees where id = p_relationship_id and active for update;
  if not found then raise exception using errcode = '42501', message = 'relationship_unavailable'; end if;

  select * into accepted from public.consents c
  where c.relationship_id = p_relationship_id and c.content_version_id = p_content_version_id;
  if found then
    if accepted.signed_name is distinct from btrim(p_signed_name) then
      raise exception using errcode = '23505', message = 'consent_signature_conflict';
    end if;
    return accepted;
  end if;

  select coalesce(
    (select m.tier from public.memberships m where m.relationship_id = p_relationship_id and m.status = 'active'),
    (select o.tier from public.onboarding o where o.relationship_id = p_relationship_id)
  ) into assigned_tier;
  if p_content_version_id is null or p_content_version_id is distinct from or_private.active_content('terms',assigned_tier) then
    raise exception using errcode = '22023', message = 'terms_not_available';
  end if;

  insert into public.consents(relationship_id,content_version_id,signed_name)
  values (p_relationship_id,p_content_version_id,btrim(p_signed_name))
  returning * into accepted;
  perform or_private.audit('terms_signed',p_relationship_id,p_content_version_id);
  return accepted;
end;
$$;

create function or_private.submit_health(
  p_relationship_id uuid,p_content_version_id uuid,p_signed_name text,p_answers jsonb,p_request_id uuid
)
returns public.health_declarations
language plpgsql security definer set search_path = ''
as $$
declare
  declaration public.health_declarations;
  questions jsonb;
  needs_clearance boolean;
begin
  if not coalesce(or_private.is_relationship_trainee(p_relationship_id),false) then
    raise exception using errcode = '42501', message = 'relationship_unavailable';
  end if;
  perform 1 from public.coach_trainees where id = p_relationship_id and active for update;
  if not found then raise exception using errcode = '42501', message = 'relationship_unavailable'; end if;
  if p_request_id is not null then
    select * into declaration from public.health_declarations h
    where h.relationship_id = p_relationship_id and h.request_id = p_request_id;
    if found then
      if declaration.content_version_id is distinct from p_content_version_id
        or declaration.signed_name is distinct from btrim(p_signed_name)
        or declaration.answers is distinct from p_answers then
        raise exception using errcode = '23505', message = 'health_request_conflict';
      end if;
      return declaration;
    end if;
  end if;

  if p_content_version_id is null or p_content_version_id is distinct from or_private.active_content('health',null) then
    raise exception using errcode = '22023', message = 'health_content_not_available';
  end if;
  select c.content->'questions' into questions from public.content_versions c where c.id = p_content_version_id;
  if jsonb_typeof(p_answers) is distinct from 'object' or pg_column_size(p_answers) > 32768 then
    raise exception using errcode = '22023', message = 'invalid_health_answers';
  end if;
  if (select count(*) from jsonb_object_keys(p_answers)) <> jsonb_array_length(questions)
    or exists (select 1 from jsonb_array_elements(questions) q
      where jsonb_typeof(p_answers -> (q->>'id')) is distinct from 'boolean') then
    raise exception using errcode = '22023', message = 'invalid_health_answers';
  end if;
  select exists (
    select 1 from jsonb_array_elements(questions) q
    where (p_answers->>(q->>'id'))::boolean
  ) into needs_clearance;

  insert into public.health_declarations(
    relationship_id,content_version_id,request_id,signed_name,expires_on,answers,clearance_required
  )
  values (
    p_relationship_id,p_content_version_id,p_request_id,btrim(p_signed_name),
    (or_private.today() + interval '2 years')::date,p_answers,needs_clearance
  )
  returning * into declaration;
  perform or_private.audit('health_declaration_submitted',p_relationship_id,declaration.id);
  if needs_clearance then
    perform or_private.notify(auth.uid(),p_relationship_id,'health_clearance_required','health-clearance:' || declaration.id);
  end if;
  return declaration;
end;
$$;

create function or_private.medical_attachment_ready(p_relationship_id uuid,p_media_id uuid)
returns boolean
language sql stable set search_path = ''
as $$ select false $$;

create function or_private.submit_medical_clearance(
  p_relationship_id uuid,p_declaration_id uuid,p_media_id uuid,p_issued_on date
)
returns public.medical_clearances
language plpgsql security definer set search_path = ''
as $$
declare
  clearance public.medical_clearances;
begin
  if not coalesce(or_private.is_relationship_trainee(p_relationship_id),false) then
    raise exception using errcode = '42501', message = 'relationship_unavailable';
  end if;
  perform 1 from public.coach_trainees where id = p_relationship_id and active for update;
  if not found then raise exception using errcode = '42501', message = 'relationship_unavailable'; end if;
  select * into clearance from public.medical_clearances c where c.media_id = p_media_id and c.relationship_id = p_relationship_id;
  if found then
    if clearance.declaration_id is distinct from p_declaration_id or clearance.issued_on is distinct from p_issued_on then
      raise exception using errcode = '23505', message = 'clearance_request_conflict';
    end if;
    return clearance;
  end if;
  if p_issued_on is null or not isfinite(p_issued_on) or p_issued_on > or_private.today()
    or not coalesce(or_private.medical_attachment_ready(p_relationship_id,p_media_id),false)
    or not exists (
      select 1 from public.health_declarations d where d.relationship_id = p_relationship_id
        and d.id = p_declaration_id and d.expires_on > or_private.today() and d.clearance_required
    ) then
    raise exception using errcode = '22023', message = 'medical_clearance_unavailable';
  end if;

  insert into public.medical_clearances(relationship_id,declaration_id,media_id,issued_on)
  values (p_relationship_id,p_declaration_id,p_media_id,p_issued_on) returning * into clearance;
  perform or_private.audit('medical_clearance_submitted',p_relationship_id,clearance.id);
  return clearance;
end;
$$;

create function or_private.review_medical_clearance(p_clearance_id uuid,p_approved boolean,p_valid_until date)
returns public.medical_clearances
language plpgsql security definer set search_path = ''
as $$
declare
  clearance public.medical_clearances;
  result_state text := case when p_approved then 'approved' else 'rejected' end;
begin
  select * into clearance from public.medical_clearances where id = p_clearance_id for update;
  if not found then raise exception using errcode = '22023', message = 'medical_clearance_unavailable'; end if;
  if p_approved is null or (p_approved and p_valid_until is null) or (not p_approved and p_valid_until is not null) then
    raise exception using errcode = '22023', message = 'invalid_medical_decision';
  end if;
  if clearance.review_state <> 'pending' then
    if clearance.review_state = result_state and clearance.valid_until is not distinct from p_valid_until then
      return clearance;
    end if;
    raise exception using errcode = '55000', message = 'clearance_review_final';
  end if;
  if p_approved and (p_valid_until <= clearance.issued_on or p_valid_until <= or_private.today()
    or p_valid_until > (clearance.issued_on + interval '3 months')::date) then
    raise exception using errcode = '22023', message = 'invalid_clearance_validity';
  end if;
  update public.medical_clearances set review_state = result_state, reviewed_at = now(), valid_until = p_valid_until
  where id = clearance.id returning * into clearance;
  perform or_private.audit('medical_clearance_reviewed',clearance.relationship_id,clearance.id);
  return clearance;
end;
$$;

create function or_private.health_status(p_relationship_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  declaration public.health_declarations;
  status text;
begin
  if not coalesce(or_private.is_relationship_trainee(p_relationship_id),false) then
    raise exception using errcode = '42501', message = 'relationship_unavailable';
  end if;
  select * into declaration from public.health_declarations d where d.relationship_id = p_relationship_id
  order by d.signed_at desc,d.id desc limit 1;
  status := case
    when declaration.id is null then 'declaration_required'
    when declaration.expires_on <= or_private.today() then 'declaration_expired'
    when not declaration.clearance_required then 'current'
    when exists (select 1 from public.medical_clearances c where c.declaration_id = declaration.id
        and c.review_state = 'approved' and c.valid_until > or_private.today()
        and or_private.medical_attachment_ready(p_relationship_id,c.media_id)) then 'current'
    when exists (select 1 from public.medical_clearances c where c.declaration_id = declaration.id
        and c.review_state = 'pending'
        and or_private.medical_attachment_ready(p_relationship_id,c.media_id)) then 'clearance_under_review'
    when exists (select 1 from public.medical_clearances c where c.declaration_id = declaration.id
        and c.review_state = 'approved' and c.valid_until <= or_private.today()
        and or_private.medical_attachment_ready(p_relationship_id,c.media_id)) then 'clearance_expired'
    else 'clearance_required'
  end;
  return jsonb_build_object('state',status,'declaration_id',declaration.id,'expires_on',declaration.expires_on);
end;
$$;

create function or_private.start_membership(
  p_relationship_id uuid,p_membership_id uuid,p_tier text,p_starts_on date,p_initial_months integer,p_sessions integer
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  enrollment public.memberships;
  approved_policy_id uuid;
  original_request jsonb;
  input_data jsonb := jsonb_build_object(
    'tier',p_tier,'starts_on',p_starts_on,'initial_months',p_initial_months,'sessions',p_sessions
  );
  response jsonb;
begin
  if not coalesce(or_private.is_relationship_coach(p_relationship_id),false) then
    raise exception using errcode = '42501', message = 'relationship_unavailable';
  end if;
  if p_membership_id is null or p_tier is null or p_tier not in ('basic','premium','personal','group')
    or p_starts_on is null or not isfinite(p_starts_on) or p_initial_months is null or p_initial_months not in (3,6)
    or (p_sessions is not null and (p_tier not in ('personal','group') or p_sessions < 0)) then
    raise exception using errcode = '22023', message = 'invalid_membership_input';
  end if;
  perform 1 from public.coach_trainees where id = p_relationship_id and active for update;
  if not found then raise exception using errcode = '42501', message = 'relationship_unavailable'; end if;

  select e.request,e.result into original_request,response
  from public.membership_events e
  where e.membership_id = p_membership_id and e.relationship_id = p_relationship_id and e.kind = 'started';
  if found then
    if original_request is distinct from input_data then
      raise exception using errcode = '23505', message = 'membership_request_conflict';
    end if;
    return response;
  end if;
  if exists (select 1 from public.memberships m where m.relationship_id = p_relationship_id and m.status = 'active') then
    raise exception using errcode = '23505', message = 'active_membership_exists';
  end if;

  select p.id into approved_policy_id from public.membership_policies p
  where p.terms_id = or_private.active_content('terms',p_tier)
    and p.approved_at is not null and p.approved_at <= now();

  insert into public.memberships(
    id,relationship_id,tier,starts_on,ends_on,initial_months,remaining_sessions,initial_sessions,policy_id
  )
  values (
    p_membership_id,p_relationship_id,p_tier,p_starts_on,
    (p_starts_on + make_interval(months => p_initial_months))::date,
    p_initial_months,p_sessions,p_sessions,approved_policy_id
  )
  returning * into enrollment;
  response := or_private.membership_result(enrollment);
  insert into public.membership_events(membership_id,relationship_id,kind,data,request,result)
  values (enrollment.id,p_relationship_id,'started',input_data,input_data,response);
  perform or_private.audit('membership_started',p_relationship_id,enrollment.id);
  return response;
end;
$$;

create function or_private.change_membership(
  p_membership_id uuid,p_request_id uuid,p_expected_revision integer,p_action text,p_payload jsonb
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  enrollment public.memberships;
  membership_policy public.membership_policies;
  existing_event public.membership_events;
  prior_freeze public.membership_freezes;
  is_coach boolean;
  input_data jsonb;
  result jsonb;
  event_kind text;
  start_day date;
  end_day date;
  deadline date;
  notice_days integer;
  renewal_months integer;
  replacement_id uuid;
  replacement_tier text;
  replacement_sessions integer;
begin
  select * into enrollment from public.memberships m where m.id = p_membership_id;
  if not found or not coalesce(or_private.can_access(enrollment.relationship_id),false) then
    raise exception using errcode = '42501', message = 'membership_unavailable';
  end if;
  is_coach := coalesce(or_private.is_relationship_coach(enrollment.relationship_id),false);
  if p_action is null or p_action not in ('freeze','revoke_freeze','request_cancellation','withdraw_cancellation','renew','cancel','change_tier','adopt_policy')
    or p_request_id is null or p_expected_revision is null or p_expected_revision < 0
    or jsonb_typeof(p_payload) is distinct from 'object' or pg_column_size(p_payload)>4096 then
    raise exception using errcode = '22023', message = 'invalid_membership_input';
  end if;
  if not is_coach and p_action not in ('request_cancellation','withdraw_cancellation') then
    raise exception using errcode = '42501', message = 'membership_unavailable';
  end if;
  if exists (
    select 1 from jsonb_object_keys(p_payload) k
    where not (k = any(case p_action
      when 'freeze' then array['starts_on','ends_on','exception_approved']
      when 'revoke_freeze' then array['freeze_id']
      when 'renew' then array['term_months']
      when 'change_tier' then array['replacement_id','tier','term_months','sessions']
      when 'adopt_policy' then array['policy_id']
      else array[]::text[] end))
  ) then
    raise exception using errcode = '22023', message = 'invalid_membership_input';
  end if;
  input_data := jsonb_build_object('action',p_action,'payload',p_payload);

  perform 1 from public.coach_trainees where id = enrollment.relationship_id and active for update;
  if not found then raise exception using errcode = '42501', message = 'membership_unavailable'; end if;
  select * into enrollment from public.memberships m where m.id = p_membership_id for update;
  select * into existing_event from public.membership_events e
    where e.membership_id = enrollment.id and e.request_id = p_request_id and e.kind <> 'session_used';
  if found then
    if existing_event.request is distinct from input_data then
      raise exception using errcode = '23505', message = 'membership_request_conflict';
    end if;
    return existing_event.result;
  end if;
  if enrollment.revision <> p_expected_revision then
    raise exception using errcode = '40001', message = 'stale_membership_revision';
  end if;
  if enrollment.status <> 'active' and (p_action not in ('renew','cancel') or enrollment.status <> 'expired') then
    raise exception using errcode = '55000', message = 'membership_inactive';
  end if;

  select * into membership_policy from public.membership_policies p
  where p.id = enrollment.policy_id and p.approved_at is not null and p.approved_at <= now();
  case p_action
  when 'freeze' then
    if enrollment.tier = 'basic' or membership_policy.freeze_max_days is null or membership_policy.freeze_notice_days is null
      or (enrollment.tier = 'personal' and p_payload->'exception_approved' is distinct from 'true'::jsonb) then
      raise exception using errcode = '22023', message = 'freeze_not_available';
    end if;
    start_day := (p_payload->>'starts_on')::date;
    end_day := (p_payload->>'ends_on')::date;
    if start_day is null or end_day is null or not isfinite(start_day) or not isfinite(end_day)
      or end_day <= start_day
      or start_day < greatest(enrollment.starts_on,or_private.today() + membership_policy.freeze_notice_days)
      or end_day > enrollment.ends_on or enrollment.cancellation_requested_on is not null
      or exists (
        select 1 from public.membership_freezes f where f.membership_id = enrollment.id and f.cancelled_at is null
          and f.starts_on < end_day and f.ends_on > start_day
      )
      or (end_day - start_day) + coalesce((
        select sum(f.ends_on-f.starts_on) from public.membership_freezes f
        where f.membership_id = enrollment.id and f.cancelled_at is null
      ),0) > membership_policy.freeze_max_days then
      raise exception using errcode = '22023', message = 'invalid_freeze_dates';
    end if;
    insert into public.membership_freezes(id,membership_id,starts_on,ends_on)
    values (p_request_id,enrollment.id,start_day,end_day);
    if membership_policy.freeze_extends_term then
      enrollment.ends_on := enrollment.ends_on + (end_day - start_day);
    end if;
    event_kind := 'freeze_scheduled';
  when 'revoke_freeze' then
    select * into prior_freeze from public.membership_freezes f
    where f.id = (p_payload->>'freeze_id')::uuid and f.membership_id = enrollment.id
      and f.cancelled_at is null and f.starts_on > or_private.today() for update;
    if not found then raise exception using errcode = '22023', message = 'freeze_not_revocable'; end if;
    if membership_policy.freeze_extends_term then
      end_day := enrollment.ends_on - (prior_freeze.ends_on - prior_freeze.starts_on);
      if exists (
        select 1 from public.membership_freezes f where f.membership_id = enrollment.id
          and f.id <> prior_freeze.id and f.cancelled_at is null and f.ends_on > end_day
      ) then
        raise exception using errcode = '22023', message = 'freeze_revocation_conflict';
      end if;
      enrollment.ends_on := end_day;
    end if;
    update public.membership_freezes set cancelled_at = now() where id = prior_freeze.id;
    event_kind := 'freeze_revoked';
  when 'request_cancellation' then
    if enrollment.cancellation_requested_on is not null or or_private.today() >= enrollment.ends_on then
      raise exception using errcode = '55000', message = 'cancellation_already_pending_or_lapsed';
    end if;
    notice_days := case enrollment.tier when 'personal' then 14 when 'group' then null else 10 end;
    deadline := case when notice_days is not null then or_private.business_deadline(enrollment.ends_on,notice_days) end;
    enrollment.cancellation_requested_on := or_private.today();
    enrollment.cancellation_deadline := deadline;
    event_kind := 'cancellation_requested';
  when 'withdraw_cancellation' then
    if enrollment.cancellation_requested_on is null or or_private.today() >= enrollment.ends_on then
      raise exception using errcode = '55000', message = 'cancellation_not_pending';
    end if;
    enrollment.cancellation_requested_on := null;
    enrollment.cancellation_deadline := null;
    event_kind := 'cancellation_withdrawn';
  when 'renew' then
    renewal_months := coalesce((p_payload->>'term_months')::integer,
      case when enrollment.tier in ('basic','premium') then 1 else enrollment.initial_months end);
    if (enrollment.tier in ('basic','premium') and renewal_months <> 1)
      or (enrollment.tier in ('personal','group') and renewal_months not in (3,6))
      or enrollment.cancellation_requested_on is not null
      or exists (select 1 from public.memberships m where m.relationship_id = enrollment.relationship_id
        and m.status = 'active' and m.id <> enrollment.id) then
      raise exception using errcode = '22023', message = 'invalid_renewal';
    end if;
    enrollment.status := 'active';
    enrollment.ends_on := (greatest(enrollment.ends_on,or_private.today()) + make_interval(months => renewal_months))::date;
    if enrollment.initial_sessions is not null then
      enrollment.remaining_sessions := enrollment.initial_sessions;
    end if;
    event_kind := 'renewed';
  when 'cancel' then
    if enrollment.cancellation_requested_on is null then
      raise exception using errcode = '55000', message = 'cancellation_not_pending';
    end if;
    if or_private.today() < enrollment.ends_on then
      raise exception using errcode = '22023', message = 'early_cancellation_unavailable';
    end if;
    enrollment.status := 'cancelled';
    event_kind := 'cancelled';
  when 'change_tier' then
    replacement_id := (p_payload->>'replacement_id')::uuid;
    replacement_tier := p_payload->>'tier';
    replacement_sessions := (p_payload->>'sessions')::integer;
    renewal_months := (p_payload->>'term_months')::integer;
    if replacement_id is null or replacement_tier is null or replacement_tier = enrollment.tier
      or renewal_months is null then
      raise exception using errcode = '22023', message = 'invalid_replacement_enrollment';
    end if;
    enrollment.status := 'changed';
    event_kind := 'changed';
  when 'adopt_policy' then
    select * into membership_policy from public.membership_policies p
    where p.id = (p_payload->>'policy_id')::uuid
      and p.approved_at is not null and p.approved_at <= now()
      and p.terms_id = or_private.active_content('terms',enrollment.tier)
      and exists (
        select 1 from public.consents c where c.relationship_id = enrollment.relationship_id
          and c.content_version_id = p.terms_id
      );
    if not found or membership_policy.id = enrollment.policy_id
      or exists (
        select 1 from public.membership_freezes f where f.membership_id = enrollment.id and f.cancelled_at is null
      ) then raise exception using errcode = '22023', message = 'membership_policy_unavailable'; end if;
    enrollment.policy_id := membership_policy.id;
    event_kind := 'policy_adopted';
  end case;

  update public.memberships set
    ends_on = enrollment.ends_on, status = enrollment.status, revision = enrollment.revision + 1,
    cancellation_requested_on = enrollment.cancellation_requested_on, cancellation_deadline = enrollment.cancellation_deadline,
    remaining_sessions = enrollment.remaining_sessions, policy_id = enrollment.policy_id
  where id = enrollment.id returning * into enrollment;

  result := or_private.membership_result(enrollment);
  if p_action = 'request_cancellation' then
    result := result || jsonb_build_object('notice_deadline',deadline,
      'notice_state', case when deadline is null then 'unconfigured'
        when or_private.today() > deadline then 'review_required' else 'on_time' end);
  elsif p_action = 'change_tier' then
    result := result || jsonb_build_object('replacement',or_private.start_membership(
      enrollment.relationship_id,replacement_id,replacement_tier,or_private.today(),renewal_months,replacement_sessions
    ));
    update public.onboarding set tier = replacement_tier, revision = revision + 1, updated_at = now()
    where relationship_id = enrollment.relationship_id;
  end if;

  insert into public.membership_events(membership_id,relationship_id,request_id,kind,data,request,result)
  values (enrollment.id,enrollment.relationship_id,p_request_id,event_kind,p_payload,input_data,result);
  perform or_private.audit('membership_' || event_kind,enrollment.relationship_id,enrollment.id);
  if event_kind = 'renewed' then
    perform or_private.notify(
      (select coach_id from public.coach_trainees where id = enrollment.relationship_id),
      enrollment.relationship_id,'membership_renewed','membership-renewal:' || enrollment.id || ':' || enrollment.ends_on
    );
  end if;
  return result;
end;
$$;

create function or_private.require_reschedule_notice(p_relationship_id uuid,p_scheduled_at timestamptz)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not coalesce(or_private.can_access(p_relationship_id),false) then
    raise exception using errcode = '42501', message = 'relationship_unavailable';
  end if;
  if p_scheduled_at < now() + interval '24 hours' and exists (
    select 1 from public.memberships m where m.relationship_id = p_relationship_id and m.tier = 'personal'
      and m.status = 'active' and timezone('Asia/Jerusalem',p_scheduled_at)::date >= m.starts_on
      and timezone('Asia/Jerusalem',p_scheduled_at)::date < m.ends_on
  ) then
    raise exception using errcode = '22023', message = 'reschedule_notice_required';
  end if;
end;
$$;

create function or_private.use_membership_session(p_relationship_id uuid,p_workout_id uuid)
returns void
language plpgsql set search_path = ''
as $$
declare
  enrollment public.memberships;
  was_covered boolean;
begin
  select * into enrollment from public.memberships m
  where m.relationship_id = p_relationship_id and m.status = 'active'
    and m.tier in ('personal','group') and m.remaining_sessions is not null
    and m.starts_on <= or_private.today() and m.ends_on > or_private.today()
  for update;
  if not found or exists (
    select 1 from public.membership_events e where e.relationship_id = p_relationship_id and e.kind = 'session_used'
      and e.request_id = p_workout_id
  ) then
    return;
  end if;
  was_covered := enrollment.remaining_sessions > 0 and not exists (
    select 1 from public.membership_freezes f where f.membership_id = enrollment.id
      and f.cancelled_at is null and f.starts_on <= or_private.today() and f.ends_on > or_private.today()
  );
  if was_covered then
    update public.memberships set remaining_sessions = remaining_sessions - 1, revision = revision + 1 where id = enrollment.id;
  end if;
  insert into public.membership_events(membership_id,relationship_id,request_id,kind,data)
  values (enrollment.id,p_relationship_id,p_workout_id,'session_used',jsonb_build_object('covered',was_covered));
end;
$$;

create function or_private.get_membership_summary(p_relationship_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  enrollment public.memberships;
  membership_policy public.membership_policies;
  notice_days integer;
begin
  if not coalesce(or_private.can_access(p_relationship_id),false) then
    raise exception using errcode = '42501', message = 'relationship_unavailable';
  end if;
  select * into enrollment from public.memberships m where m.relationship_id = p_relationship_id
  order by (m.status = 'active') desc,m.starts_on desc,m.id desc limit 1;
  if not found then return null; end if;
  select * into membership_policy from public.membership_policies p
  where p.id = enrollment.policy_id and p.approved_at is not null and p.approved_at <= now();
  notice_days := case enrollment.tier when 'personal' then 14 when 'group' then null else 10 end;
  return or_private.membership_result(enrollment) || jsonb_build_object(
    'current_tier',or_private.current_tier(p_relationship_id),
    'notice_business_days',notice_days,
    'notice_deadline',coalesce(enrollment.cancellation_deadline,
      case when notice_days is not null then or_private.business_deadline(enrollment.ends_on,notice_days) end),
    'reschedule_notice_hours',case when enrollment.tier = 'personal' then 24 end,
    'terms_id',coalesce(membership_policy.terms_id,or_private.active_content('terms',enrollment.tier)),
    'response_window',membership_policy.response_window,
    'operating_hours',membership_policy.operating_hours,
    'freeze_max_days',membership_policy.freeze_max_days,
    'freeze_notice_days',membership_policy.freeze_notice_days
  );
end;
$$;

create function or_private.run_membership_jobs(p_limit integer)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  due record;
  enrollment public.memberships;
  event_kind text;
  date_today date := or_private.today();
  affected integer := 0;
  renewal_notices integer := 0;
  health_notices integer := 0;
  deadline date;
begin
  if p_limit is null or p_limit < 1 or p_limit > 500 then
    raise exception using errcode = '22023', message = 'invalid_job_batch_size';
  end if;

  for due in
    select m.*, r.coach_id, p.terms_id, coalesce(p.automatic_renewal,false) auto_renew
    from public.memberships m
    join public.coach_trainees r on r.id = m.relationship_id and r.active
    left join public.membership_policies p on p.id = m.policy_id and p.approved_at <= now()
    where m.status = 'active' and m.ends_on <= date_today
    order by m.ends_on,m.id
    for update of m skip locked limit p_limit
  loop
    deadline := coalesce(due.cancellation_deadline,
      or_private.business_deadline(due.ends_on,case due.tier when 'personal' then 14 else 10 end));
    if due.cancellation_requested_on is not null and deadline is not null and due.tier <> 'group'
        and due.cancellation_requested_on <= deadline then
      event_kind := 'cancelled';
      update public.memberships set status = 'cancelled', revision = revision + 1
      where id = due.id returning * into enrollment;
    elsif due.cancellation_requested_on is null and due.auto_renew and due.tier in ('basic','premium')
        and deadline is not null and exists (
          select 1 from public.consents c where c.relationship_id = due.relationship_id and c.content_version_id = due.terms_id
        ) then
      event_kind := 'renewed';
      update public.memberships set
        ends_on = (due.ends_on + interval '1 month')::date, revision = revision + 1
      where id = due.id returning * into enrollment;
    else
      event_kind := 'expired';
      update public.memberships set status = 'expired', revision = revision + 1
      where id = due.id returning * into enrollment;
    end if;

    insert into public.membership_events(membership_id,relationship_id,kind,data)
    values (enrollment.id,enrollment.relationship_id,event_kind,
      jsonb_build_object('previous_ends_on',due.ends_on,'ends_on',enrollment.ends_on,'deadline',deadline));
    perform or_private.audit('membership_' || event_kind,enrollment.relationship_id,enrollment.id);
    perform or_private.notify(
      due.coach_id,enrollment.relationship_id,
      case
        when event_kind = 'renewed' then 'membership_renewed'
        when event_kind = 'expired' and due.cancellation_requested_on is not null then 'membership_review_required'
        else 'membership_ended'
      end,
      'membership-job:' || enrollment.id || ':' || due.ends_on,
      case when event_kind = 'expired' and due.cancellation_requested_on is not null then 'attention' else 'normal' end
    );
    affected := affected + 1;
  end loop;

  for due in
    select m.id,m.relationship_id,m.ends_on,r.coach_id,r.trainee_id
    from public.memberships m
    join public.coach_trainees r on r.id = m.relationship_id and r.active
    join public.membership_policies p on p.id = m.policy_id and p.approved_at <= now()
    where m.status = 'active' and m.ends_on > date_today and p.renewal_notice_days is not null
      and m.ends_on <= date_today + p.renewal_notice_days
      and not exists (
        select 1 from public.notifications n where n.recipient_id = r.trainee_id
          and n.relationship_id = m.relationship_id and n.kind = 'membership_renewal_due'
          and n.dedupe_key = 'membership-due:' || m.id || ':' || m.ends_on
      )
    order by m.ends_on,m.id
    for update of m skip locked limit p_limit
  loop
    perform or_private.notify(due.trainee_id,due.relationship_id,'membership_renewal_due','membership-due:' || due.id || ':' || due.ends_on);
    perform or_private.notify(due.coach_id,due.relationship_id,'membership_renewal_due','membership-due:' || due.id || ':' || due.ends_on);
    renewal_notices := renewal_notices + 1;
  end loop;

  for due in
    with latest_declarations as (
      select distinct on (d.relationship_id) d.id,d.relationship_id,d.expires_on,d.clearance_required
      from public.health_declarations d
      order by d.relationship_id,d.signed_at desc,d.id desc
    )
    select candidates.*
    from (
      select d.id,d.relationship_id,r.trainee_id,'health_declaration_expired' as kind,d.expires_on as cutoff
      from latest_declarations d
      join public.coach_trainees r on r.id = d.relationship_id and r.active
      where d.expires_on <= date_today
      union all
      select d.id,d.relationship_id,r.trainee_id,'health_clearance_expired',max(c.valid_until)
      from latest_declarations d
      join public.coach_trainees r on r.id = d.relationship_id and r.active
      join public.medical_clearances c on c.declaration_id = d.id and c.review_state = 'approved'
      where d.expires_on > date_today and d.clearance_required
      group by d.id,d.relationship_id,r.trainee_id
      having max(c.valid_until) <= date_today
    ) candidates
    where not exists (
      select 1 from public.notifications n where n.recipient_id = candidates.trainee_id
        and n.relationship_id = candidates.relationship_id and n.kind = candidates.kind
        and n.dedupe_key = 'health-expiry:' || candidates.id || ':' || candidates.cutoff
    )
    order by candidates.cutoff,candidates.id limit p_limit
  loop
    perform or_private.notify(due.trainee_id,due.relationship_id,due.kind,'health-expiry:' || due.id || ':' || due.cutoff,'attention');
    health_notices := health_notices + 1;
  end loop;

  return jsonb_build_object('memberships_changed',affected,'renewal_notices',renewal_notices,'health_notices',health_notices);
end;
$$;

alter table public.onboarding enable row level security;
alter table public.content_versions enable row level security;
alter table public.membership_policies enable row level security;
alter table public.membership_business_days enable row level security;
alter table public.memberships enable row level security;
alter table public.membership_events enable row level security;
alter table public.membership_freezes enable row level security;
alter table public.consents enable row level security;
alter table public.health_declarations enable row level security;
alter table public.medical_clearances enable row level security;

create policy read_onboarding on public.onboarding for select to authenticated
  using (or_private.can_access(relationship_id));
create policy read_content on public.content_versions for select to authenticated
  using (approved_at is not null and approved_at <= now() and or_private.can_read_or_content(kind,tier,id));
create policy read_membership_policy on public.membership_policies for select to authenticated
  using (approved_at is not null and approved_at <= now()
    and exists (select 1 from public.content_versions c where c.id = terms_id));
create policy read_memberships on public.memberships for select to authenticated
  using (or_private.can_access(relationship_id));
create policy read_membership_history on public.membership_events for select to authenticated
  using (or_private.can_access(relationship_id));
create policy read_membership_freeze on public.membership_freezes for select to authenticated
  using (exists (select 1 from public.memberships m where m.id = membership_id));
create policy read_consents on public.consents for select to authenticated
  using (or_private.can_access(relationship_id));
create policy read_health_declarations on public.health_declarations for select to authenticated
  using (or_private.is_relationship_trainee(relationship_id));
create policy read_medical_clearance on public.medical_clearances for select to authenticated
  using (or_private.is_relationship_trainee(relationship_id));

grant select on public.onboarding, public.content_versions, public.membership_policies,
  public.memberships, public.membership_events, public.membership_freezes, public.consents,
  public.health_declarations, public.medical_clearances to authenticated;

create function public.save_onboarding_v1(
  p_relationship_id uuid,p_expected_revision integer,p_patch jsonb,p_complete boolean default false
)
returns public.onboarding
language sql security invoker set search_path = ''
as $$ select or_private.save_onboarding(p_relationship_id,p_expected_revision,p_patch,p_complete) $$;

create function public.accept_terms_v1(p_relationship_id uuid,p_content_version_id uuid,p_signed_name text)
returns public.consents
language sql security invoker set search_path = ''
as $$ select or_private.accept_terms(p_relationship_id,p_content_version_id,p_signed_name) $$;

create function public.submit_health_v1(
  p_relationship_id uuid,p_content_version_id uuid,p_signed_name text,p_answers jsonb,p_request_id uuid default null
)
returns public.health_declarations
language sql security invoker set search_path = ''
as $$ select or_private.submit_health(p_relationship_id,p_content_version_id,p_signed_name,p_answers,p_request_id) $$;

create function public.submit_medical_clearance_v1(
  p_relationship_id uuid,p_declaration_id uuid,p_media_id uuid,p_issued_on date
)
returns public.medical_clearances
language sql security invoker set search_path = ''
as $$ select or_private.submit_medical_clearance(p_relationship_id,p_declaration_id,p_media_id,p_issued_on) $$;

create function public.review_medical_clearance_v1(
  p_clearance_id uuid,p_approved boolean,p_valid_until date default null
)
returns public.medical_clearances
language sql security invoker set search_path = ''
as $$ select or_private.review_medical_clearance(p_clearance_id,p_approved,p_valid_until) $$;

create function public.health_status_v1(p_relationship_id uuid)
returns jsonb
language sql stable security invoker set search_path = ''
as $$ select or_private.health_status(p_relationship_id) $$;

create function public.start_membership_v1(
  p_relationship_id uuid,p_membership_id uuid,p_tier text,p_starts_on date,p_initial_months integer,p_sessions integer default null
)
returns jsonb
language sql security invoker set search_path = ''
as $$ select or_private.start_membership(p_relationship_id,p_membership_id,p_tier,p_starts_on,p_initial_months,p_sessions) $$;

create function public.change_membership_v1(
  p_membership_id uuid,p_request_id uuid,p_expected_revision integer,p_action text,p_payload jsonb default '{}'::jsonb
)
returns jsonb
language sql security invoker set search_path = ''
as $$ select or_private.change_membership(p_membership_id,p_request_id,p_expected_revision,p_action,p_payload) $$;

create function public.membership_summary_v1(p_relationship_id uuid)
returns jsonb
language sql stable security invoker set search_path = ''
as $$ select or_private.get_membership_summary(p_relationship_id) $$;

create function public.run_membership_jobs(p_limit integer default 100)
returns jsonb
language sql security invoker set search_path = ''
as $$ select or_private.run_membership_jobs(p_limit) $$;

grant execute on function or_private.is_relationship_trainee(uuid),
  or_private.can_read_or_content(text,text,uuid), or_private.save_onboarding(uuid,integer,jsonb,boolean),
  or_private.accept_terms(uuid,uuid,text), or_private.submit_health(uuid,uuid,text,jsonb,uuid),
  or_private.submit_medical_clearance(uuid,uuid,uuid,date), or_private.health_status(uuid),
  or_private.start_membership(uuid,uuid,text,date,integer,integer),
  or_private.change_membership(uuid,uuid,integer,text,jsonb),
  or_private.get_membership_summary(uuid)
  to authenticated;

grant execute on function public.save_onboarding_v1(uuid,integer,jsonb,boolean),
  public.accept_terms_v1(uuid,uuid,text), public.submit_health_v1(uuid,uuid,text,jsonb,uuid),
  public.submit_medical_clearance_v1(uuid,uuid,uuid,date), public.health_status_v1(uuid),
  public.start_membership_v1(uuid,uuid,text,date,integer,integer),
  public.change_membership_v1(uuid,uuid,integer,text,jsonb), public.membership_summary_v1(uuid)
  to authenticated;

grant execute on function or_private.review_medical_clearance(uuid,boolean,date),
  public.review_medical_clearance_v1(uuid,boolean,date),
  or_private.run_membership_jobs(integer), public.run_membership_jobs(integer) to service_role;
