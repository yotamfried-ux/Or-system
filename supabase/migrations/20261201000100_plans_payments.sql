-- B05 plan catalog with immutable published price/term versions and membership
-- snapshots; B09 provider-neutral manual payment ledger (no card data, no
-- provider, no tax documents). Owner capability per ADR 0001. Amounts are
-- integer minor units with an ISO-4217 currency code.

-- ---------------------------------------------------------------- B05 catalog
create table public.plans (
  id uuid primary key,
  code text not null unique check (code ~ '^[a-z][a-z0-9_-]{1,63}$'),
  tier text not null check (tier in ('basic','premium','personal','group')),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  created_at timestamptz not null default now()
);

create table public.plan_versions (
  id uuid primary key,
  plan_id uuid not null references public.plans(id),
  version integer not null check (version > 0),
  state text not null default 'draft' check (state in ('draft','published','retired')),
  revision integer not null default 0 check (revision >= 0),
  price_minor bigint not null check (price_minor between 0 and 100000000),
  currency text not null default 'ILS' check (currency ~ '^[A-Z]{3}$'),
  contract_months integer not null check (contract_months in (3,6)),
  session_count integer check (session_count between 1 and 1000),
  renewal text not null default 'none' check (renewal in ('none','monthly')),
  freeze_allowed boolean not null default false,
  response_cadence text check (char_length(btrim(response_cadence)) between 1 and 500),
  entitlements jsonb not null default '{}'::jsonb
    check (jsonb_typeof(entitlements) = 'object' and pg_column_size(entitlements) <= 8192),
  available boolean not null default true,
  effective_from date not null,
  effective_until date check (effective_until is null or effective_until > effective_from),
  change_reason text check (char_length(btrim(change_reason)) between 1 and 1000),
  published_at timestamptz,
  published_by uuid references public.profiles(id),
  unique (plan_id, version),
  check ((state = 'draft') = (published_at is null)),
  check (state = 'draft' or change_reason is not null)
);
create index plan_versions_live on public.plan_versions(plan_id, effective_from desc) where state = 'published';

-- Published versions are immutable; only the one-way retirement transition is allowed.
create function or_private.lock_plan_version()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.state <> 'draft' then raise exception using errcode = '55000', message = 'published_plan_immutable'; end if;
    return old;
  end if;
  if old.state = 'retired' then
    raise exception using errcode = '55000', message = 'published_plan_immutable';
  end if;
  if old.state = 'published' and not (
    new.state = 'retired'
    and (to_jsonb(new) - array['state','revision','effective_until'])
      = (to_jsonb(old) - array['state','revision','effective_until'])
    and (new.effective_until is not distinct from old.effective_until
      or (old.effective_until is null and new.effective_until is not null))
  ) then
    raise exception using errcode = '55000', message = 'published_plan_immutable';
  end if;
  return new;
end;
$$;
create trigger plan_versions_immutable before update or delete on public.plan_versions
for each row execute function or_private.lock_plan_version();

alter table public.memberships
  add column plan_version_id uuid references public.plan_versions(id),
  add column price_minor bigint check (price_minor >= 0),
  add column currency text check (currency ~ '^[A-Z]{3}$'),
  add constraint memberships_price_snapshot check ((plan_version_id is null) = (price_minor is null) and (price_minor is null) = (currency is null));

create function or_private.plan_version_json(v public.plan_versions)
returns jsonb language sql stable set search_path = '' as $$
  select to_jsonb(v) - 'published_by' - case when coalesce(or_private.is_owner(), false) then '' else 'change_reason' end
    || jsonb_build_object(
    'code', p.code, 'tier', p.tier, 'title', p.title)
  from public.plans p where p.id = v.plan_id
$$;

create function or_private.create_plan(p_plan_id uuid, p_code text, p_tier text, p_title text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  existing public.plans;
begin
  perform or_private.require_owner(false);
  if p_plan_id is null or p_code is null or p_code !~ '^[a-z][a-z0-9_-]{1,63}$'
    or p_tier is null or p_tier not in ('basic','premium','personal','group')
    or p_title is null or char_length(btrim(p_title)) not between 1 and 120 then
    raise exception using errcode = '22023', message = 'invalid_plan_input';
  end if;
  select * into existing from public.plans where id = p_plan_id;
  if found then
    if existing.code <> p_code or existing.tier <> p_tier or existing.title <> btrim(p_title) then
      raise exception using errcode = '23505', message = 'plan_request_conflict';
    end if;
    return to_jsonb(existing);
  end if;
  insert into public.plans(id, code, tier, title) values (p_plan_id, p_code, p_tier, btrim(p_title))
    returning * into existing;
  perform or_private.audit('plan_created', null, p_plan_id);
  return to_jsonb(existing);
end;
$$;

-- Create (expected_revision null) or update a draft version. Published history is untouched.
create function or_private.save_plan_draft(p_version_id uuid, p_plan_id uuid, p_expected_revision integer, p_draft jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.plan_versions;
  allowed text[] := array['price_minor','currency','contract_months','session_count','renewal','freeze_allowed',
    'response_cadence','entitlements','available','effective_from','effective_until'];
  plan_tier text;
begin
  perform or_private.require_owner(false);
  if p_version_id is null or p_draft is null or jsonb_typeof(p_draft) <> 'object'
    or exists (select 1 from jsonb_object_keys(p_draft) k where k <> all(allowed)) then
    raise exception using errcode = '22023', message = 'invalid_plan_input';
  end if;
  select tier into plan_tier from public.plans where id = p_plan_id;
  if not found then raise exception using errcode = '42501', message = 'plan_unavailable'; end if;
  if (p_draft ? 'session_count') and jsonb_typeof(p_draft->'session_count') <> 'null' and plan_tier not in ('personal','group') then
    raise exception using errcode = '22023', message = 'sessions_not_applicable';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('plan_version:' || p_version_id::text, 0));
  perform 1 from public.plans where id = p_plan_id for update;
  select * into v from public.plan_versions where id = p_version_id for update;
  if found and p_expected_revision is null and v.state = 'draft' and v.revision = 0 and v.plan_id = p_plan_id
    and not exists (select 1 from jsonb_each(p_draft) e where to_jsonb(v)->e.key is distinct from e.value) then
    return or_private.plan_version_json(v);
  end if;
  begin
    if not found then
      if p_expected_revision is not null then raise exception using errcode = '40001', message = 'stale_revision'; end if;
      insert into public.plan_versions(id, plan_id, version, price_minor, currency, contract_months, session_count, renewal,
        freeze_allowed, response_cadence, entitlements, available, effective_from, effective_until)
      values (p_version_id, p_plan_id,
        coalesce((select max(version) from public.plan_versions where plan_id = p_plan_id), 0) + 1,
        (p_draft->>'price_minor')::bigint, coalesce(p_draft->>'currency','ILS'), (p_draft->>'contract_months')::integer,
        (p_draft->>'session_count')::integer, coalesce(p_draft->>'renewal','none'),
        coalesce((p_draft->>'freeze_allowed')::boolean, false), p_draft->>'response_cadence',
        coalesce(p_draft->'entitlements','{}'::jsonb), coalesce((p_draft->>'available')::boolean, true),
        (p_draft->>'effective_from')::date, (p_draft->>'effective_until')::date)
      returning * into v;
    else
      if v.plan_id <> p_plan_id then raise exception using errcode = '42501', message = 'plan_unavailable'; end if;
      if v.state <> 'draft' then raise exception using errcode = '55000', message = 'published_plan_immutable'; end if;
      if p_expected_revision is distinct from v.revision then raise exception using errcode = '40001', message = 'stale_revision'; end if;
      update public.plan_versions set
        price_minor = case when p_draft ? 'price_minor' then (p_draft->>'price_minor')::bigint else price_minor end,
        currency = case when p_draft ? 'currency' then p_draft->>'currency' else currency end,
        contract_months = case when p_draft ? 'contract_months' then (p_draft->>'contract_months')::integer else contract_months end,
        session_count = case when p_draft ? 'session_count' then (p_draft->>'session_count')::integer else session_count end,
        renewal = case when p_draft ? 'renewal' then p_draft->>'renewal' else renewal end,
        freeze_allowed = case when p_draft ? 'freeze_allowed' then (p_draft->>'freeze_allowed')::boolean else freeze_allowed end,
        response_cadence = case when p_draft ? 'response_cadence' then p_draft->>'response_cadence' else response_cadence end,
        entitlements = case when p_draft ? 'entitlements' then p_draft->'entitlements' else entitlements end,
        available = case when p_draft ? 'available' then (p_draft->>'available')::boolean else available end,
        effective_from = case when p_draft ? 'effective_from' then (p_draft->>'effective_from')::date else effective_from end,
        effective_until = case when p_draft ? 'effective_until' then (p_draft->>'effective_until')::date else effective_until end,
        revision = revision + 1
      where id = p_version_id returning * into v;
    end if;
  exception
    when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow or invalid_datetime_format
      or not_null_violation or check_violation then
      raise exception using errcode = '22023', message = 'invalid_plan_input';
  end;
  if plan_tier not in ('personal','group') and v.session_count is not null then
    raise exception using errcode = '22023', message = 'sessions_not_applicable';
  end if;
  return or_private.plan_version_json(v);
end;
$$;

create function or_private.publish_plan_version(p_version_id uuid, p_expected_revision integer, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.plan_versions;
begin
  perform or_private.require_owner(false);
  if p_reason is null or char_length(btrim(p_reason)) not between 1 and 1000 then
    raise exception using errcode = '22023', message = 'change_reason_required';
  end if;
  select * into v from public.plan_versions where id = p_version_id for update;
  if not found then raise exception using errcode = '42501', message = 'plan_unavailable'; end if;
  if v.state = 'published' and v.change_reason = btrim(p_reason) then return or_private.plan_version_json(v); end if;
  if v.state <> 'draft' then raise exception using errcode = '55000', message = 'published_plan_immutable'; end if;
  if p_expected_revision is distinct from v.revision then raise exception using errcode = '40001', message = 'stale_revision'; end if;
  if v.effective_from < or_private.today() then
    raise exception using errcode = '22023', message = 'no_retroactive_publication';
  end if;
  update public.plan_versions set state = 'published', published_at = clock_timestamp(), published_by = auth.uid(),
    change_reason = btrim(p_reason), revision = revision + 1
  where id = p_version_id returning * into v;
  perform or_private.audit('plan_version_published', null, p_version_id);
  return or_private.plan_version_json(v);
end;
$$;

create function or_private.retire_plan_version(p_version_id uuid, p_effective_until date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.plan_versions;
begin
  perform or_private.require_owner(false);
  select * into v from public.plan_versions where id = p_version_id for update;
  if not found or v.state = 'draft' then raise exception using errcode = '42501', message = 'plan_unavailable'; end if;
  if v.state = 'retired' then return or_private.plan_version_json(v); end if;
  if p_effective_until is null or p_effective_until < or_private.today() or p_effective_until <= v.effective_from
    or (v.effective_until is not null and p_effective_until > v.effective_until) then
    raise exception using errcode = '22023', message = 'invalid_retirement_date';
  end if;
  update public.plan_versions set state = 'retired', effective_until = p_effective_until, revision = revision + 1
  where id = p_version_id returning * into v;
  perform or_private.audit('plan_version_retired', null, p_version_id);
  return or_private.plan_version_json(v);
end;
$$;

-- Owner: every version. Coach: published versions offered on the given date.
create function or_private.list_plans(p_on date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(or_private.is_owner(), false) then
    return coalesce((select jsonb_agg(or_private.plan_version_json(v) order by p.code, v.version)
      from public.plan_versions v join public.plans p on p.id = v.plan_id), '[]'::jsonb);
  end if;
  if coalesce(or_private.is_coach(), false) then
    return coalesce((select jsonb_agg(or_private.plan_version_json(v) order by p.code, v.version)
      from public.plan_versions v join public.plans p on p.id = v.plan_id
      where v.state in ('published','retired') and v.available
        and v.effective_from <= coalesce(p_on, or_private.today())
        and (v.effective_until is null or v.effective_until > coalesce(p_on, or_private.today()))), '[]'::jsonb);
  end if;
  raise exception using errcode = '42501', message = 'coach_required';
end;
$$;

-- Starts a membership from a published plan version through the existing
-- start_membership state machine, then records the signed price/term snapshot.
create function or_private.catalog_active()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.plan_versions where state in ('published','retired'))
$$;

create or replace function public.start_membership_v1(
  p_relationship_id uuid,p_membership_id uuid,p_tier text,p_starts_on date,p_initial_months integer,p_sessions integer default null
)
returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  if or_private.catalog_active() and not exists (
    select 1 from public.memberships m where m.id = p_membership_id and m.relationship_id = p_relationship_id) then
    raise exception using errcode = '22023', message = 'plan_required';
  end if;
  return or_private.start_membership(p_relationship_id,p_membership_id,p_tier,p_starts_on,p_initial_months,p_sessions);
end;
$$;

create function or_private.start_membership_from_plan(
  p_relationship_id uuid, p_membership_id uuid, p_plan_version_id uuid, p_starts_on date
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.plan_versions;
  plan_tier text;
  enrollment public.memberships;
begin
  if not coalesce(or_private.is_relationship_coach(p_relationship_id), false) then
    raise exception using errcode = '42501', message = 'relationship_unavailable';
  end if;
  select * into v from public.plan_versions where id = p_plan_version_id;
  if not found then raise exception using errcode = '42501', message = 'plan_unavailable'; end if;
  select tier into plan_tier from public.plans where id = v.plan_id;

  select * into enrollment from public.memberships where id = p_membership_id and relationship_id = p_relationship_id;
  if found then
    if enrollment.plan_version_id is distinct from p_plan_version_id then
      raise exception using errcode = '23505', message = 'membership_request_conflict';
    end if;
  elsif v.state not in ('published','retired') or not v.available or p_starts_on is null
    or p_starts_on < v.effective_from or (v.effective_until is not null and p_starts_on >= v.effective_until) then
    raise exception using errcode = '22023', message = 'plan_not_offered';
  end if;

  perform or_private.start_membership(p_relationship_id, p_membership_id, plan_tier, p_starts_on,
    v.contract_months, v.session_count);
  update public.memberships set plan_version_id = v.id, price_minor = v.price_minor, currency = v.currency
    where id = p_membership_id and plan_version_id is null;
  select * into enrollment from public.memberships where id = p_membership_id;
  return or_private.membership_result(enrollment);
end;
$$;

-- ------------------------------------------------------------ B09 ledger
create table public.payment_records (
  id uuid primary key,
  relationship_id uuid not null references public.coach_trainees(id),
  membership_id uuid,
  amount_minor bigint not null check (amount_minor between 1 and 100000000),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  method text not null check (method in ('cash','bank_transfer','bit','paybox','check','card_external','other')),
  external_reference text check (char_length(btrim(external_reference)) between 1 and 120
    and external_reference !~ '(^|[^0-9])[0-9]{13,19}([^0-9]|$)'),
  received_on date not null,
  note text check (char_length(note) <= 500),
  recorded_at timestamptz not null default clock_timestamp(),
  recorded_by uuid not null references public.profiles(id),
  request jsonb not null,
  reversed_at timestamptz,
  reversed_by uuid references public.profiles(id),
  reversal_reason text check (char_length(btrim(reversal_reason)) between 1 and 500),
  foreign key (membership_id, relationship_id) references public.memberships(id, relationship_id),
  check ((reversed_at is null) = (reversed_by is null) and (reversed_at is null) = (reversal_reason is null))
);
create unique index payment_records_external_receipt on public.payment_records(method, lower(external_reference))
  where external_reference is not null and reversed_at is null;
create index payment_records_received on public.payment_records(received_on, id);
create index payment_records_relationship on public.payment_records(relationship_id, received_on desc);

create table public.payment_refunds (
  id uuid primary key,
  payment_id uuid not null references public.payment_records(id),
  amount_minor bigint not null check (amount_minor between 1 and 100000000),
  refunded_on date not null,
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  recorded_at timestamptz not null default clock_timestamp(),
  recorded_by uuid not null references public.profiles(id),
  request jsonb not null,
  reversed_at timestamptz,
  reversed_by uuid references public.profiles(id),
  reversal_reason text check (char_length(btrim(reversal_reason)) between 1 and 500),
  check ((reversed_at is null) = (reversed_by is null) and (reversed_at is null) = (reversal_reason is null))
);
create index payment_refunds_payment on public.payment_refunds(payment_id);
create index payment_refunds_date on public.payment_refunds(refunded_on, id);

-- No payment provider exists in this release: checkout, webhooks and documents are
-- absent (not merely disabled) until a provider is selected and O14 approved.

-- Ledger rows are append-only; the only allowed update is the one-way reversal.
create function or_private.lock_ledger_row()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' or old.reversed_at is not null
    or (to_jsonb(new) - array['reversed_at','reversed_by','reversal_reason'])
      <> (to_jsonb(old) - array['reversed_at','reversed_by','reversal_reason']) then
    raise exception using errcode = '55000', message = 'ledger_immutable';
  end if;
  return new;
end;
$$;
create trigger payment_records_append_only before update or delete on public.payment_records
for each row execute function or_private.lock_ledger_row();
create trigger payment_refunds_append_only before update or delete on public.payment_refunds
for each row execute function or_private.lock_ledger_row();

create function or_private.payment_json(p public.payment_records)
returns jsonb language sql stable set search_path = '' as $$
  select (to_jsonb(p) - 'request' - 'recorded_by' - 'reversed_by') || jsonb_build_object(
    'refunded_minor', coalesce((select sum(r.amount_minor) from public.payment_refunds r
      where r.payment_id = p.id and r.reversed_at is null), 0),
    'status', case when p.reversed_at is not null then 'reversed' else 'confirmed' end)
$$;

create function or_private.record_payment(
  p_payment_id uuid, p_relationship_id uuid, p_membership_id uuid, p_amount_minor bigint, p_currency text,
  p_method text, p_external_reference text, p_received_on date, p_note text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  input_data jsonb := jsonb_build_object('relationship_id', p_relationship_id, 'membership_id', p_membership_id,
    'amount_minor', p_amount_minor, 'currency', p_currency, 'method', p_method,
    'external_reference', p_external_reference, 'received_on', p_received_on, 'note', p_note);
  p public.payment_records;
  conflict_name text;
begin
  perform or_private.require_owner(true);
  perform pg_advisory_xact_lock(hashtextextended('payment:' || coalesce(p_payment_id::text,''), 0));
  select * into p from public.payment_records where id = p_payment_id;
  if found then
    if p.request <> input_data then raise exception using errcode = '23505', message = 'payment_request_conflict'; end if;
    return or_private.payment_json(p);
  end if;
  if p_payment_id is null or p_received_on is null or not isfinite(p_received_on)
    or p_received_on > or_private.today() then
    raise exception using errcode = '22023', message = 'invalid_payment_input';
  end if;
  if not exists (select 1 from public.coach_trainees where id = p_relationship_id) then
    raise exception using errcode = '42501', message = 'relationship_unavailable';
  end if;
  if p_membership_id is not null and not exists (
    select 1 from public.memberships m where m.id = p_membership_id and m.relationship_id = p_relationship_id
      and (m.currency is null or m.currency = p_currency)) then
    raise exception using errcode = '22023', message = 'membership_mismatch';
  end if;
  begin
    insert into public.payment_records(id, relationship_id, membership_id, amount_minor, currency, method,
      external_reference, received_on, note, recorded_by, request)
    values (p_payment_id, p_relationship_id, p_membership_id, p_amount_minor, p_currency, p_method,
      nullif(btrim(p_external_reference), ''), p_received_on, p_note, auth.uid(), input_data)
    returning * into p;
  exception
    when unique_violation then
      get stacked diagnostics conflict_name = constraint_name;
      if conflict_name = 'payment_records_external_receipt' then
        raise exception using errcode = '23505', message = 'duplicate_external_receipt';
      end if;
      raise exception using errcode = '23505', message = 'payment_request_conflict';
    when check_violation or not_null_violation then raise exception using errcode = '22023', message = 'invalid_payment_input';
  end;
  perform or_private.audit('payment_recorded', p_relationship_id, p_payment_id);
  return or_private.payment_json(p);
end;
$$;

create function or_private.record_refund(
  p_refund_id uuid, p_payment_id uuid, p_amount_minor bigint, p_refunded_on date, p_reason text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  input_data jsonb := jsonb_build_object('payment_id', p_payment_id, 'amount_minor', p_amount_minor,
    'refunded_on', p_refunded_on, 'reason', p_reason);
  p public.payment_records;
  existing public.payment_refunds;
  already bigint;
begin
  perform or_private.require_owner(true);
  perform pg_advisory_xact_lock(hashtextextended('refund:' || coalesce(p_refund_id::text,''), 0));
  select * into existing from public.payment_refunds where id = p_refund_id;
  if found then
    if existing.request <> input_data then raise exception using errcode = '23505', message = 'refund_request_conflict'; end if;
    select * into p from public.payment_records where id = existing.payment_id;
    return or_private.payment_json(p);
  end if;
  select * into p from public.payment_records where id = p_payment_id for update;
  if not found then raise exception using errcode = '42501', message = 'payment_unavailable'; end if;
  if p.reversed_at is not null then raise exception using errcode = '55000', message = 'payment_reversed'; end if;
  if p_refund_id is null or p_amount_minor is null or p_amount_minor < 1 or p_refunded_on is null
    or not isfinite(p_refunded_on) or p_refunded_on < p.received_on or p_refunded_on > or_private.today()
    or p_reason is null or char_length(btrim(p_reason)) not between 1 and 500 then
    raise exception using errcode = '22023', message = 'invalid_refund_input';
  end if;
  select coalesce(sum(amount_minor), 0) into already from public.payment_refunds
    where payment_id = p_payment_id and reversed_at is null;
  if already + p_amount_minor > p.amount_minor then
    raise exception using errcode = '22023', message = 'refund_exceeds_payment';
  end if;
  insert into public.payment_refunds(id, payment_id, amount_minor, refunded_on, reason, recorded_by, request)
    values (p_refund_id, p_payment_id, p_amount_minor, p_refunded_on, btrim(p_reason), auth.uid(), input_data);
  perform or_private.audit('payment_refunded', p.relationship_id, p_refund_id);
  return or_private.payment_json(p);
end;
$$;

-- Corrections never overwrite: the entry is reversed (one-way) and a new entry is recorded.
create function or_private.reverse_ledger_entry(p_kind text, p_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  p public.payment_records;
  r public.payment_refunds;
begin
  perform or_private.require_owner(true);
  if p_reason is null or char_length(btrim(p_reason)) not between 1 and 500 then
    raise exception using errcode = '22023', message = 'reversal_reason_required';
  end if;
  if p_kind = 'payment' then
    select * into p from public.payment_records where id = p_id for update;
    if not found then raise exception using errcode = '42501', message = 'payment_unavailable'; end if;
    if p.reversed_at is null then
      if exists (select 1 from public.payment_refunds where payment_id = p_id and reversed_at is null) then
        raise exception using errcode = '55000', message = 'reverse_refunds_first';
      end if;
      update public.payment_records set reversed_at = clock_timestamp(), reversed_by = auth.uid(),
        reversal_reason = btrim(p_reason) where id = p_id returning * into p;
      perform or_private.audit('payment_reversed', p.relationship_id, p_id);
    end if;
    return or_private.payment_json(p);
  elsif p_kind = 'refund' then
    select * into r from public.payment_refunds where id = p_id for update;
    if not found then raise exception using errcode = '42501', message = 'payment_unavailable'; end if;
    select * into p from public.payment_records where id = r.payment_id;
    if r.reversed_at is null then
      update public.payment_refunds set reversed_at = clock_timestamp(), reversed_by = auth.uid(),
        reversal_reason = btrim(p_reason) where id = p_id;
      perform or_private.audit('refund_reversed', p.relationship_id, p_id);
    end if;
    return or_private.payment_json(p);
  end if;
  raise exception using errcode = '22023', message = 'invalid_ledger_kind';
end;
$$;

-- -------------------------------------------------------------- wrappers
create function public.create_plan_v1(p_plan_id uuid, p_code text, p_tier text, p_title text)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.create_plan(p_plan_id,p_code,p_tier,p_title) $$;
create function public.save_plan_draft_v1(p_version_id uuid, p_plan_id uuid, p_expected_revision integer, p_draft jsonb)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.save_plan_draft(p_version_id,p_plan_id,p_expected_revision,p_draft) $$;
create function public.publish_plan_version_v1(p_version_id uuid, p_expected_revision integer, p_reason text)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.publish_plan_version(p_version_id,p_expected_revision,p_reason) $$;
create function public.retire_plan_version_v1(p_version_id uuid, p_effective_until date)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.retire_plan_version(p_version_id,p_effective_until) $$;
create function public.list_plans_v1(p_on date default null)
returns jsonb language sql stable security invoker set search_path = '' as $$ select or_private.list_plans(p_on) $$;
create function public.start_membership_from_plan_v1(p_relationship_id uuid, p_membership_id uuid, p_plan_version_id uuid, p_starts_on date)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.start_membership_from_plan(p_relationship_id,p_membership_id,p_plan_version_id,p_starts_on) $$;
create function public.record_payment_v1(p_payment_id uuid, p_relationship_id uuid, p_membership_id uuid, p_amount_minor bigint,
  p_currency text, p_method text, p_external_reference text, p_received_on date, p_note text default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select or_private.record_payment(p_payment_id,p_relationship_id,p_membership_id,p_amount_minor,p_currency,p_method,p_external_reference,p_received_on,p_note) $$;
create function public.record_refund_v1(p_refund_id uuid, p_payment_id uuid, p_amount_minor bigint, p_refunded_on date, p_reason text)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.record_refund(p_refund_id,p_payment_id,p_amount_minor,p_refunded_on,p_reason) $$;
create function public.reverse_ledger_entry_v1(p_kind text, p_id uuid, p_reason text)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.reverse_ledger_entry(p_kind,p_id,p_reason) $$;

alter table public.plans enable row level security;
alter table public.plan_versions enable row level security;
alter table public.payment_records enable row level security;
alter table public.payment_refunds enable row level security;
revoke all on public.plans, public.plan_versions, public.payment_records, public.payment_refunds from public, anon, authenticated;

revoke all on function or_private.lock_plan_version(), or_private.lock_ledger_row(), or_private.plan_version_json(public.plan_versions),
  or_private.payment_json(public.payment_records) from public, anon, authenticated, service_role;
grant execute on function or_private.catalog_active() to authenticated;
grant execute on function
  or_private.create_plan(uuid,text,text,text), or_private.save_plan_draft(uuid,uuid,integer,jsonb),
  or_private.publish_plan_version(uuid,integer,text), or_private.retire_plan_version(uuid,date), or_private.list_plans(date),
  or_private.start_membership_from_plan(uuid,uuid,uuid,date),
  or_private.record_payment(uuid,uuid,uuid,bigint,text,text,text,date,text),
  or_private.record_refund(uuid,uuid,bigint,date,text), or_private.reverse_ledger_entry(text,uuid,text),
  public.create_plan_v1(uuid,text,text,text), public.save_plan_draft_v1(uuid,uuid,integer,jsonb),
  public.publish_plan_version_v1(uuid,integer,text), public.retire_plan_version_v1(uuid,date), public.list_plans_v1(date),
  public.start_membership_from_plan_v1(uuid,uuid,uuid,date),
  public.record_payment_v1(uuid,uuid,uuid,bigint,text,text,text,date,text),
  public.record_refund_v1(uuid,uuid,bigint,date,text), public.reverse_ledger_entry_v1(text,uuid,text)
to authenticated;
