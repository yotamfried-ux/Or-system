-- E08 medical clearance dates (L15), E09 minors gate and guardian record (L16),
-- E07 statutory membership rules registry (L13/L14). All policies ship
-- inactive; the existing 3-month certificate rule stays as-is until O02/O04.

-- --------------------------------------------------------------- E08
create table or_private.medical_policies (
  version integer primary key check (version > 0),
  certificate_max_age_months integer not null check (certificate_max_age_months between 1 and 24),
  renewal_interval_months integer not null check (renewal_interval_months between 1 and 36),
  declaration_interval_months integer not null check (declaration_interval_months between 1 and 60),
  basis text not null check (char_length(basis) between 3 and 500),
  approved_at timestamptz
);

-- Separate dates: issue (exists), submission (submitted_at), acceptance, renewal due,
-- optional stricter physician limit and the policy version that set them.
alter table public.medical_clearances
  add column accepted_on date,
  add column renewal_due_on date,
  add column physician_limit_on date,
  add column medical_policy_version integer references or_private.medical_policies(version);

create function or_private.active_medical_policy()
returns or_private.medical_policies language sql stable security definer set search_path = '' as $$
  select * from or_private.medical_policies where approved_at is not null and approved_at <= now()
  order by version desc limit 1
$$;

-- On approval: record acceptance; compute renewal due only under an approved policy.
create function or_private.stamp_medical_clearance()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  pol or_private.medical_policies;
begin
  if new.review_state = 'approved' and old.review_state is distinct from 'approved' then
    pol := or_private.active_medical_policy();
    new.accepted_on := or_private.today();
    if pol.version is not null then
      new.medical_policy_version := pol.version;
      new.renewal_due_on := least(
        (new.issued_on + make_interval(months => pol.renewal_interval_months))::date,
        coalesce(new.physician_limit_on, 'infinity'::date));
    end if;
  end if;
  return new;
end;
$$;
create trigger medical_clearance_stamp before update on public.medical_clearances
for each row execute function or_private.stamp_medical_clearance();

-- --------------------------------------------------------------- E09
create table or_private.minor_policies (
  version integer primary key check (version > 0),
  minimum_age integer not null check (minimum_age between 0 and 17),
  guardian_consent_required boolean not null default true,
  basis text not null check (char_length(basis) between 3 and 500),
  approved_at timestamptz
);

create table or_private.guardian_consents (
  relationship_id uuid primary key references public.coach_trainees(id),
  guardian_name text not null check (char_length(btrim(guardian_name)) between 3 and 200),
  guardian_relation text not null check (guardian_relation in ('parent','legal_guardian')),
  content_version_id uuid not null references public.content_versions(id),
  recorded_at timestamptz not null default clock_timestamp(),
  recorded_by uuid not null references public.profiles(id)
);

-- Conservative: if either self-declared field indicates a minor, treat as a minor.
create function or_private.onboarding_age(p_birth date, p_age integer)
returns integer language sql stable set search_path = '' as $$
  select least(extract(year from age(or_private.today(), p_birth))::integer, p_age)
$$;

-- Health and media collection for a minor also requires the guardian record when the policy demands it.
create function or_private.enforce_minor_guardian()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  years integer;
begin
  select or_private.onboarding_age(o.birth_date, o.age_years) into years from public.onboarding o where o.relationship_id = new.relationship_id;
  if years is not null and years < 18 and not exists (select 1 from or_private.guardian_consents g where g.relationship_id = new.relationship_id) then
    raise exception using errcode = '22023', message = 'guardian_consent_required';
  end if;
  return new;
end;
$$;

-- No minor onboarding without an approved minors policy (and, if it requires it, a guardian record).
create function or_private.enforce_minor_gate()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  years integer := or_private.onboarding_age(new.birth_date, new.age_years);
  pol or_private.minor_policies;
begin
  if years is null or years >= 18 then return new; end if;
  select * into pol from or_private.minor_policies where approved_at is not null and approved_at <= now()
    order by version desc limit 1;
  if pol.version is null then
    raise exception using errcode = '22023', message = 'minor_policy_not_approved';
  end if;
  if years < pol.minimum_age then
    raise exception using errcode = '22023', message = 'below_minimum_age';
  end if;
  if pol.guardian_consent_required and new.completed_at is not null
    and not exists (select 1 from or_private.guardian_consents g where g.relationship_id = new.relationship_id) then
    raise exception using errcode = '22023', message = 'guardian_consent_required';
  end if;
  return new;
end;
$$;
create trigger onboarding_minor_gate before insert or update of birth_date, age_years, completed_at on public.onboarding
for each row execute function or_private.enforce_minor_gate();
create trigger health_minor_guardian before insert on public.health_declarations
for each row execute function or_private.enforce_minor_guardian();
create trigger media_minor_guardian before insert on public.private_media
for each row execute function or_private.enforce_minor_guardian();

-- The relationship coach records a guardian's consent after in-person verification (audited).
create function or_private.record_guardian_consent(p_relationship_id uuid, p_guardian_name text, p_relation text, p_content_version_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(or_private.is_relationship_coach(p_relationship_id), false) then
    raise exception using errcode = '42501', message = 'relationship_unavailable';
  end if;
  if not exists (select 1 from or_private.minor_policies where approved_at is not null and approved_at <= now()) then
    raise exception using errcode = '22023', message = 'minor_policy_not_approved';
  end if;
  if not exists (select 1 from public.content_versions c where c.id = p_content_version_id and c.approved_at is not null and c.approved_at <= now()) then
    raise exception using errcode = '22023', message = 'stale_or_unknown_notice';
  end if;
  insert into or_private.guardian_consents(relationship_id, guardian_name, guardian_relation, content_version_id, recorded_by)
    values (p_relationship_id, btrim(p_guardian_name), p_relation, p_content_version_id, auth.uid())
    on conflict (relationship_id) do nothing;
  perform or_private.audit_details(auth.uid(), 'guardian_consent_recorded', p_relationship_id, '{}'::jsonb);
  return jsonb_build_object('relationship_id', p_relationship_id, 'recorded', true);
exception when check_violation or not_null_violation then
  raise exception using errcode = '22023', message = 'invalid_guardian_consent';
end;
$$;
create function public.record_guardian_consent_v1(p_relationship_id uuid, p_guardian_name text, p_relation text, p_content_version_id uuid)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.record_guardian_consent(p_relationship_id,p_guardian_name,p_relation,p_content_version_id) $$;

-- --------------------------------------------------------------- E07
-- Reviewed statutory consumer rules per transaction type. Contract examples in V1
-- (10/14 business days, 24h) are not statutory and are not stored here.
create table or_private.statutory_rules (
  id uuid primary key,
  transaction_type text not null check (transaction_type in ('online_remote','personal_studio','group_studio','continuing_service')),
  rule jsonb not null check (jsonb_typeof(rule) = 'object' and pg_column_size(rule) <= 8192),
  effective_from date not null,
  basis text not null check (char_length(basis) between 3 and 1000),
  approved_at timestamptz
);

create function or_private.membership_rights(p_membership_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  m public.memberships;
  ttype text;
begin
  select * into m from public.memberships where id = p_membership_id;
  if not found or not (coalesce(or_private.can_access(m.relationship_id), false) or coalesce(or_private.is_owner(), false)) then
    raise exception using errcode = '42501', message = 'membership_unavailable';
  end if;
  ttype := case m.tier when 'personal' then 'personal_studio' when 'group' then 'group_studio' else 'online_remote' end;
  return jsonb_build_object('membership_id', m.id, 'transaction_type', ttype,
    'statutory_rules', (select jsonb_agg(r.rule order by r.effective_from desc) from or_private.statutory_rules r
      where r.transaction_type = ttype and r.approved_at is not null and r.approved_at <= now() and r.effective_from <= m.starts_on),
    'status', case when exists (select 1 from or_private.statutory_rules r where r.transaction_type = ttype
      and r.approved_at is not null and r.approved_at <= now()) then 'approved_rules' else 'policy_pending' end);
end;
$$;

create function public.membership_rights_v1(p_membership_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$ select or_private.membership_rights(p_membership_id) $$;

alter table or_private.medical_policies enable row level security;
alter table or_private.minor_policies enable row level security;
alter table or_private.guardian_consents enable row level security;
alter table or_private.statutory_rules enable row level security;
revoke all on or_private.medical_policies, or_private.minor_policies, or_private.guardian_consents, or_private.statutory_rules
  from public, anon, authenticated;
revoke all on function or_private.active_medical_policy(), or_private.stamp_medical_clearance(), or_private.onboarding_age(date,integer),
  or_private.enforce_minor_gate() from public, anon, authenticated, service_role;
revoke all on function or_private.enforce_minor_guardian() from public, anon, authenticated, service_role;
grant execute on function or_private.membership_rights(uuid), public.membership_rights_v1(uuid),
  or_private.record_guardian_consent(uuid,text,text,uuid), public.record_guardian_consent_v1(uuid,text,text,uuid) to authenticated;
