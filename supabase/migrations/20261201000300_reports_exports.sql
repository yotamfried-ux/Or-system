-- B06 membership dashboard, B07 business report, B08 financial report,
-- B11/B12 customer management, B13–B15 private export jobs.
-- Each metric has one internal definition (*_internal) used by both the owner
-- read RPC and the export payload, so screen and workbook cannot diverge.
-- Health answers, measurements, media, chat, notes and auth identifiers are
-- never selected here (ADR 0001, B13).

-- --------------------------------------------------------------- helpers
create function or_private.validate_period(p_from date, p_to date)
returns void language plpgsql immutable set search_path = '' as $$
begin
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to)
    or p_to < p_from or p_to - p_from > 366 then
    raise exception using errcode = '22023', message = 'invalid_period';
  end if;
end;
$$;

create function or_private.local_bounds(p_from date, p_to date, out from_at timestamptz, out to_at timestamptz)
language sql immutable set search_path = '' as $$
  select (p_from::timestamp at time zone 'Asia/Jerusalem'), ((p_to + 1)::timestamp at time zone 'Asia/Jerusalem')
$$;

-- ------------------------------------------------------------- B11 rows
create function or_private.customer_rows_internal(p_filters jsonb)
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  q text := nullif(btrim(coalesce(p_filters->>'query','')), '');
  st text := p_filters->>'status';
  tier_filter text := p_filters->>'tier';
  expiry integer := (p_filters->>'expiring_within_days')::integer;
  today date := or_private.today();
begin
  if st is not null and st not in ('active','frozen','onboarding','ended') then
    raise exception using errcode = '22023', message = 'invalid_filter';
  end if;
  if tier_filter is not null and tier_filter not in ('basic','premium','personal','group') then
    raise exception using errcode = '22023', message = 'invalid_filter';
  end if;
  if expiry is not null and expiry not between 0 and 366 then
    raise exception using errcode = '22023', message = 'invalid_filter';
  end if;
  if q is not null and char_length(q) > 100 then
    raise exception using errcode = '22023', message = 'invalid_filter';
  end if;
  return query
  with base as (
    select r.id as relationship_id, r.active, r.created_at, r.closed_at,
      coalesce(o.full_name, p.display_name) as name, o.email, o.phone,
      m.id as membership_id, m.tier, m.status as membership_status, m.starts_on, m.ends_on, m.remaining_sessions,
      m.initial_sessions, pl.title as plan_title,
      exists (select 1 from public.membership_freezes f where f.membership_id = m.id and f.cancelled_at is null
        and f.starts_on <= today and f.ends_on > today) as frozen,
      exists (select 1 from public.booking_restrictions b where b.relationship_id = r.id and b.lifted_at is null
        and b.starts_at <= now() and (b.ends_at is null or b.ends_at > now())) as restricted,
      greatest(
        (select max(s.finished_at) from public.workout_sessions s where s.relationship_id = r.id),
        (select max(c.submitted_at) from public.checkins c where c.relationship_id = r.id)) as last_activity_at
    from public.coach_trainees r
    join public.profiles p on p.id = r.trainee_id
    left join public.onboarding o on o.relationship_id = r.id
    left join lateral (
      select * from public.memberships mm where mm.relationship_id = r.id
      order by (mm.status = 'active') desc, mm.starts_on desc, mm.id desc limit 1
    ) m on true
    left join public.plan_versions pv on pv.id = m.plan_version_id
    left join public.plans pl on pl.id = pv.plan_id
  ), classified as (
    select b.*,
      case
        when not b.active then 'ended'
        when b.membership_id is null then 'onboarding'
        when b.membership_status = 'active' and b.frozen then 'frozen'
        when b.membership_status = 'active' and b.ends_on > today then 'active'
        else 'ended'
      end as status,
      case when b.membership_status = 'active' then b.ends_on - today end as days_to_expiry
    from base b
  )
  select jsonb_build_object(
    'relationship_id', c.relationship_id, 'name', c.name, 'email', c.email, 'phone', c.phone,
    'status', c.status, 'restricted', c.restricted, 'tier', c.tier, 'plan_title', c.plan_title,
    'membership_id', c.membership_id, 'starts_on', c.starts_on, 'ends_on', c.ends_on,
    'days_to_expiry', c.days_to_expiry, 'remaining_sessions', c.remaining_sessions,
    'last_activity_at', c.last_activity_at, 'joined_at', c.created_at, 'ended_at', c.closed_at)
  from classified c
  where (st is null or c.status = st)
    and (tier_filter is null or c.tier = tier_filter)
    and (expiry is null or (c.days_to_expiry is not null and c.days_to_expiry between 0 and expiry))
    and (q is null or c.name ilike '%' || replace(replace(replace(q,'\','\\'),'%','\%'),'_','\_') || '%'
      or c.email ilike '%' || replace(replace(replace(q,'\','\\'),'%','\%'),'_','\_') || '%'
      or regexp_replace(coalesce(c.phone,''),'[^0-9]','','g') like '%' || nullif(regexp_replace(q,'[^0-9]','','g'),'') || '%');
end;
$$;

create function or_private.owner_customers(p_filters jsonb, p_sort text, p_offset integer, p_limit integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  rows jsonb;
  total bigint;
begin
  perform or_private.require_owner(false);
  if p_sort is null or p_sort not in ('name','last_activity','remaining_sessions','expiry')
    or p_offset is null or p_offset < 0 or p_offset > 100000 or p_limit is null or p_limit not between 1 and 100 then
    raise exception using errcode = '22023', message = 'invalid_page';
  end if;
  with r as (select x from or_private.customer_rows_internal(coalesce(p_filters,'{}'::jsonb)) x)
  select count(*), coalesce(jsonb_agg(x order by
      case when p_sort = 'name' then x->>'name' end collate "C" asc nulls last,
      case when p_sort = 'last_activity' then x->>'last_activity_at' end desc nulls last,
      case when p_sort = 'remaining_sessions' then (x->>'remaining_sessions')::integer end asc nulls last,
      case when p_sort = 'expiry' then x->>'ends_on' end asc nulls last,
      x->>'relationship_id') filter (where true), '[]'::jsonb)
  into total, rows from r;
  return jsonb_build_object('total', total, 'offset', p_offset, 'limit', p_limit,
    'rows', coalesce((select jsonb_agg(e order by i) from jsonb_array_elements(rows) with ordinality t(e,i)
      where i > p_offset and i <= p_offset + p_limit), '[]'::jsonb),
    'pending_invitations', (select count(*) from or_private.invitations i where i.accepted_by is null and i.expires_at > now()));
end;
$$;

-- ---------------------------------------------------------- B08 ledger math
create function or_private.membership_balances_internal(p_as_of date)
returns table(relationship_id uuid, membership_id uuid, tier text, currency text, contracted_minor bigint,
  paid_minor bigint, refunded_minor bigint, outstanding_minor bigint, credit_minor bigint)
language sql stable security definer set search_path = '' as $$
  with alloc as (
    select p.membership_id,
      sum(p.amount_minor) as paid,
      coalesce(sum((select coalesce(sum(r.amount_minor),0) from public.payment_refunds r
        where r.payment_id = p.id and r.reversed_at is null and r.refunded_on <= p_as_of)),0) as refunded
    from public.payment_records p
    where p.reversed_at is null and p.membership_id is not null and p.received_on <= p_as_of
    group by p.membership_id
  )
  select m.relationship_id, m.id, m.tier, m.currency, m.price_minor,
    coalesce(a.paid,0)::bigint, coalesce(a.refunded,0)::bigint,
    greatest(m.price_minor - (coalesce(a.paid,0) - coalesce(a.refunded,0)), 0)::bigint,
    greatest((coalesce(a.paid,0) - coalesce(a.refunded,0)) - m.price_minor, 0)::bigint
  from public.memberships m left join alloc a on a.membership_id = m.id
  where m.price_minor is not null and m.starts_on <= p_as_of and m.status <> 'changed'
$$;

create function or_private.customer_detail(p_relationship_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  row jsonb;
begin
  perform or_private.require_owner(false);
  select x into row from or_private.customer_rows_internal('{}'::jsonb) x where (x->>'relationship_id')::uuid = p_relationship_id;
  if row is null then raise exception using errcode = '42501', message = 'customer_unavailable'; end if;
  return row || jsonb_build_object(
    'memberships', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'tier', m.tier, 'status', m.status,
        'starts_on', m.starts_on, 'ends_on', m.ends_on, 'remaining_sessions', m.remaining_sessions,
        'initial_sessions', m.initial_sessions, 'price_minor', m.price_minor, 'currency', m.currency) order by m.starts_on desc)
      from public.memberships m where m.relationship_id = p_relationship_id), '[]'::jsonb),
    'balances', coalesce((select jsonb_agg(to_jsonb(b)) from or_private.membership_balances_internal(or_private.today()) b
      where b.relationship_id = p_relationship_id), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(or_private.payment_json(p) order by p.received_on desc, p.id)
      from public.payment_records p where p.relationship_id = p_relationship_id), '[]'::jsonb),
    'unallocated_received', coalesce((select jsonb_object_agg(currency, total) from (
      select p.currency, sum(p.amount_minor) - coalesce(sum((select sum(r.amount_minor) from public.payment_refunds r
        where r.payment_id = p.id and r.reversed_at is null)),0) as total
      from public.payment_records p where p.relationship_id = p_relationship_id and p.membership_id is null
        and p.reversed_at is null group by p.currency) u), '{}'::jsonb),
    'restrictions', coalesce((select jsonb_agg(to_jsonb(b) - 'created_by' - 'lifted_by' order by b.created_at desc)
      from public.booking_restrictions b where b.relationship_id = p_relationship_id), '[]'::jsonb),
    'recent_sessions', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'scheduled_at', c.scheduled_at, 'state', c.state)
        order by c.scheduled_at desc)
      from (select * from public.calendar_workouts c where c.relationship_id = p_relationship_id
        order by c.scheduled_at desc limit 20) c), '[]'::jsonb)
  );
end;
$$;

-- --------------------------------------------------------------- B06
create function or_private.membership_dashboard(p_expiring_days integer, p_low_balance integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform or_private.require_owner(false);
  if p_expiring_days is null or p_expiring_days not between 1 and 366 or p_low_balance is null or p_low_balance not between 0 and 100 then
    raise exception using errcode = '22023', message = 'invalid_filter';
  end if;
  return (with r as (select x from or_private.customer_rows_internal('{}'::jsonb) x)
    select jsonb_build_object(
      'as_of', or_private.today(),
      'counts', jsonb_build_object(
        'active', count(*) filter (where x->>'status' = 'active'),
        'frozen', count(*) filter (where x->>'status' = 'frozen'),
        'onboarding', count(*) filter (where x->>'status' = 'onboarding'),
        'ended', count(*) filter (where x->>'status' = 'ended'),
        'expiring', count(*) filter (where (x->>'days_to_expiry')::integer between 0 and p_expiring_days),
        'low_balance', count(*) filter (where x->>'status' in ('active','frozen') and (x->>'remaining_sessions')::integer <= p_low_balance)),
      'expiring', coalesce(jsonb_agg(x order by x->>'ends_on', x->>'relationship_id')
        filter (where (x->>'days_to_expiry')::integer between 0 and p_expiring_days), '[]'::jsonb),
      'low_balance', coalesce(jsonb_agg(x order by (x->>'remaining_sessions')::integer, x->>'relationship_id')
        filter (where x->>'status' in ('active','frozen') and (x->>'remaining_sessions')::integer <= p_low_balance), '[]'::jsonb))
    from r);
end;
$$;

-- --------------------------------------------------------------- B07
create function or_private.business_metrics_internal(p_from date, p_to date, p_tier text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  b record;
  cap integer := ((or_private.effective_setting('booking', now())).settings->'modes'->'group'->>'capacity')::integer;
begin
  perform or_private.validate_period(p_from, p_to);
  if p_tier is not null and p_tier not in ('basic','premium','personal','group') then
    raise exception using errcode = '22023', message = 'invalid_filter';
  end if;
  select * into b from or_private.local_bounds(p_from, p_to);
  return jsonb_build_object(
    'period', jsonb_build_object('from', p_from, 'to', p_to, 'time_zone', 'Asia/Jerusalem'),
    'customers', (select jsonb_build_object(
        'active', count(distinct m.relationship_id) filter (where m.starts_on <= p_to and m.ends_on > p_from and m.status <> 'changed'),
        'new', count(distinct m.relationship_id) filter (where m.starts_on between p_from and p_to and not exists (
          select 1 from public.memberships e where e.relationship_id = m.relationship_id and e.starts_on < m.starts_on)),
        'returning', count(distinct m.relationship_id) filter (where m.starts_on between p_from and p_to and exists (
          select 1 from public.memberships e where e.relationship_id = m.relationship_id and e.starts_on < m.starts_on)))
      from public.memberships m where p_tier is null or m.tier = p_tier),
    'packages', (select jsonb_build_object(
        'sold', count(*) filter (where m.starts_on between p_from and p_to),
        'active', count(*) filter (where m.status = 'active' and m.starts_on <= p_to and m.ends_on > p_from),
        'expiring', count(*) filter (where m.status = 'active' and m.ends_on between p_from and p_to),
        'ended', count(*) filter (where m.status in ('cancelled','expired') and m.ends_on between p_from and p_to),
        'renewed', (select count(*) from public.membership_events e join public.memberships mm on mm.id = e.membership_id
          where e.kind = 'renewed' and e.occurred_at >= b.from_at and e.occurred_at < b.to_at and (p_tier is null or mm.tier = p_tier)),
        'churned', count(*) filter (where m.status in ('cancelled','expired') and m.ends_on between p_from and p_to
          and not exists (select 1 from public.memberships n where n.relationship_id = m.relationship_id and n.starts_on >= m.ends_on)))
      from public.memberships m where p_tier is null or m.tier = p_tier),
    'sessions', (select jsonb_build_object(
        'scheduled', count(*),
        'completed', count(*) filter (where c.state = 'completed'),
        'partial', count(*) filter (where c.state = 'partial'),
        'cancelled', count(*) filter (where c.state = 'cancelled'),
        'in_progress', count(*) filter (where c.state = 'in_progress'),
        'not_attended', count(*) filter (where c.state = 'planned' and c.scheduled_at < now()),
        'upcoming', count(*) filter (where c.state = 'planned' and c.scheduled_at >= now()),
        'definition_not_attended', 'planned_past_start_without_recorded_workout')
      from public.calendar_workouts c
      where c.scheduled_at >= b.from_at and c.scheduled_at < b.to_at
        and (p_tier is null or or_private.booking_mode(c.relationship_id, c.scheduled_at) =
          case p_tier when 'personal' then 'personal' when 'group' then 'group' else 'online' end)),
    'group_utilization', (select case when cap is null then jsonb_build_object('status','unknown_capacity')
        else jsonb_build_object('status','known', 'capacity_per_session', cap, 'sessions', count(distinct g.id),
          'seats_filled', count(p.calendar_workout_id) filter (where p.removed_at is null),
          'utilization_percent', case when count(distinct g.id) = 0 then null
            else round(100.0 * count(p.calendar_workout_id) filter (where p.removed_at is null) / (count(distinct g.id) * cap), 1) end) end
      from public.group_sessions g left join public.group_session_participants p on p.group_session_id = g.id
      where g.state = 'planned' and g.scheduled_at >= b.from_at and g.scheduled_at < b.to_at),
    'checkins', (select jsonb_build_object(
        'due', count(*), 'submitted', count(*) filter (where c.status = 'submitted'),
        'overdue', count(*) filter (where c.status = 'overdue'))
      from public.checkins c where c.scheduled_date between p_from and p_to
        and (p_tier is null or exists (select 1 from public.memberships m where m.relationship_id = c.relationship_id
          and m.tier = p_tier and m.starts_on <= c.scheduled_date and m.ends_on > c.scheduled_date)))
  );
end;
$$;

create function or_private.business_report(p_from date, p_to date, p_tier text, p_compare boolean)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  len integer;
begin
  perform or_private.require_owner(false);
  perform or_private.validate_period(p_from, p_to);
  len := p_to - p_from + 1;
  return jsonb_build_object('generated_at', now(), 'current', or_private.business_metrics_internal(p_from, p_to, p_tier),
    'previous', case when coalesce(p_compare,false) then or_private.business_metrics_internal(p_from - len, p_from - 1, p_tier) end);
end;
$$;

-- --------------------------------------------------------------- B08
create function or_private.financial_report_internal(p_from date, p_to date, p_tier text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform or_private.validate_period(p_from, p_to);
  if p_tier is not null and p_tier not in ('basic','premium','personal','group') then
    raise exception using errcode = '22023', message = 'invalid_filter';
  end if;
  return jsonb_build_object(
    'period', jsonb_build_object('from', p_from, 'to', p_to, 'time_zone', 'Asia/Jerusalem'),
    'basis', 'verified_manual_receipts_only',
    'by_currency', coalesce((
      with cur as (
        select currency from public.payment_records union select currency from public.memberships where currency is not null
      ), pay as (
        select p.* from public.payment_records p left join public.memberships m on m.id = p.membership_id
        where p.reversed_at is null and (p_tier is null or m.tier = p_tier)
      ), ref as (
        select r.*, p.currency from public.payment_refunds r join pay p on p.id = r.payment_id where r.reversed_at is null
      )
      select jsonb_object_agg(c.currency, jsonb_build_object(
        'received_gross_minor', (select coalesce(sum(amount_minor),0) from pay where currency = c.currency and received_on between p_from and p_to),
        'refunded_minor', (select coalesce(sum(amount_minor),0) from ref where currency = c.currency and refunded_on between p_from and p_to),
        'net_received_minor', (select coalesce(sum(amount_minor),0) from pay where currency = c.currency and received_on between p_from and p_to)
          - (select coalesce(sum(amount_minor),0) from ref where currency = c.currency and refunded_on between p_from and p_to),
        'contracted_minor', (select coalesce(sum(price_minor),0) from public.memberships m where m.currency = c.currency
          and m.starts_on between p_from and p_to and m.status <> 'changed' and (p_tier is null or m.tier = p_tier)),
        'outstanding_minor', (select coalesce(sum(outstanding_minor),0) from or_private.membership_balances_internal(p_to) b
          where b.currency = c.currency and (p_tier is null or b.tier = p_tier)),
        'customer_credit_minor', (select coalesce(sum(credit_minor),0) from or_private.membership_balances_internal(p_to) b
          where b.currency = c.currency and (p_tier is null or b.tier = p_tier))))
      from cur c), '{}'::jsonb),
    'unknown', jsonb_build_object(
      'memberships_without_price', (select count(*) from public.memberships m where m.price_minor is null
        and m.starts_on <= p_to and m.ends_on > p_from and (p_tier is null or m.tier = p_tier)),
      'payments_not_linked_to_membership', (select count(*) from public.payment_records p where p.reversed_at is null
        and p.membership_id is null and p.received_on between p_from and p_to)),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'relationship_id', p.relationship_id,
        'membership_id', p.membership_id, 'received_on', p.received_on, 'amount_minor', p.amount_minor, 'currency', p.currency,
        'method', p.method, 'external_reference', p.external_reference) order by p.received_on, p.id)
      from public.payment_records p left join public.memberships m on m.id = p.membership_id
      where p.reversed_at is null and p.received_on between p_from and p_to and (p_tier is null or m.tier = p_tier)), '[]'::jsonb),
    'refunds', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'payment_id', r.payment_id, 'refunded_on', r.refunded_on,
        'amount_minor', r.amount_minor, 'currency', p.currency) order by r.refunded_on, r.id)
      from public.payment_refunds r join public.payment_records p on p.id = r.payment_id
      left join public.memberships m on m.id = p.membership_id
      where r.reversed_at is null and p.reversed_at is null and r.refunded_on between p_from and p_to
        and (p_tier is null or m.tier = p_tier)), '[]'::jsonb),
    'outstanding', coalesce((select jsonb_agg(to_jsonb(b) order by b.outstanding_minor desc, b.membership_id)
      from or_private.membership_balances_internal(p_to) b where b.outstanding_minor > 0 and (p_tier is null or b.tier = p_tier)), '[]'::jsonb)
  );
end;
$$;

create function or_private.financial_report(p_from date, p_to date, p_tier text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform or_private.require_owner(false);
  return jsonb_build_object('generated_at', now()) || or_private.financial_report_internal(p_from, p_to, p_tier);
end;
$$;

-- ------------------------------------------------------------- B13–B15
create table or_private.export_jobs (
  id uuid primary key,
  owner_id uuid not null references public.profiles(id),
  kind text not null check (kind in ('customers','financial')),
  filters jsonb not null check (jsonb_typeof(filters) = 'object' and pg_column_size(filters) <= 4096),
  columns text[] not null check (cardinality(columns) between 1 and 20),
  state text not null default 'generating' check (state in ('generating','ready','downloaded','failed','expired')),
  row_count integer check (row_count >= 0),
  failure_code text check (failure_code ~ '^[a-z_]{1,64}$'),
  token_digest bytea unique,
  file bytea check (octet_length(file) <= 10485760),
  file_sha256 bytea,
  created_at timestamptz not null default clock_timestamp(),
  ready_at timestamptz,
  expires_at timestamptz,
  finished_at timestamptz,
  check (state = 'ready' or file is null)
);
create index export_jobs_owner on or_private.export_jobs(owner_id, created_at desc);
alter table or_private.export_jobs enable row level security;
revoke all on or_private.export_jobs from public, anon, authenticated;

create function or_private.export_columns(p_kind text)
returns text[] language sql immutable set search_path = '' as $$
  select case p_kind
    when 'customers' then array['name','plan','status','starts_on','ends_on','remaining_sessions','restricted']
    when 'financial' then array['summary','payments','refunds','outstanding'] end
$$;

create function or_private.request_export(p_job_id uuid, p_kind text, p_filters jsonb, p_columns text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  j or_private.export_jobs;
begin
  perform or_private.require_owner(true);
  select * into j from or_private.export_jobs where id = p_job_id;
  if found then
    if j.owner_id <> auth.uid() or j.kind <> p_kind or j.filters <> p_filters or j.columns <> p_columns then
      raise exception using errcode = '23505', message = 'export_request_conflict';
    end if;
    return jsonb_build_object('id', j.id, 'state', j.state);
  end if;
  if p_kind not in ('customers','financial') or p_filters is null or jsonb_typeof(p_filters) <> 'object'
    or p_columns is null or cardinality(p_columns) = 0 or not (p_columns <@ or_private.export_columns(p_kind))
    or (select count(distinct c) from unnest(p_columns) c) <> cardinality(p_columns) then
    raise exception using errcode = '22023', message = 'invalid_export_scope';
  end if;
  if p_kind = 'customers' and exists (select 1 from jsonb_object_keys(p_filters) k
      where k <> all(array['query','status','tier','expiring_within_days'])) then
    raise exception using errcode = '22023', message = 'invalid_export_scope';
  end if;
  if p_kind = 'financial' and (exists (select 1 from jsonb_object_keys(p_filters) k where k <> all(array['from','to','tier']))
      or not (p_filters ? 'from' and p_filters ? 'to')) then
    raise exception using errcode = '22023', message = 'invalid_export_scope';
  end if;
  -- Validate filters through the same definitions used by the screen.
  begin
    if p_kind = 'customers' then
      perform 1 from or_private.customer_rows_internal(p_filters) limit 1;
    else
      perform or_private.validate_period((p_filters->>'from')::date, (p_filters->>'to')::date);
    end if;
  exception when invalid_datetime_format or datetime_field_overflow or invalid_text_representation then
    raise exception using errcode = '22023', message = 'invalid_export_scope';
  end;
  perform or_private.consume_rate('export_request', 5);
  if (select count(*) from or_private.export_jobs where owner_id = auth.uid() and state = 'generating'
      and created_at > now() - interval '10 minutes') >= 2 then
    raise exception using errcode = 'PT429', message = 'export_in_progress';
  end if;
  insert into or_private.export_jobs(id, owner_id, kind, filters, columns)
    values (p_job_id, auth.uid(), p_kind, p_filters, p_columns) returning * into j;
  perform or_private.audit('export_requested', null, p_job_id);
  return jsonb_build_object('id', j.id, 'state', j.state);
end;
$$;

-- Service-only: the server reads the scoped payload for a generating job.
create function or_private.export_payload(p_job_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  j or_private.export_jobs;
  rows jsonb;
begin
  select * into j from or_private.export_jobs where id = p_job_id;
  if not found or j.state <> 'generating' then raise exception using errcode = '42501', message = 'export_unavailable'; end if;
  if not exists (select 1 from or_private.owner_grants g where g.profile_id = j.owner_id and g.revoked_at is null) then
    raise exception using errcode = '42501', message = 'export_unavailable';
  end if;
  if j.kind = 'customers' then
    select coalesce(jsonb_agg(x - 'email' - 'phone' - 'relationship_id' - 'membership_id' order by x->>'name' collate "C", x->>'relationship_id'), '[]'::jsonb)
      into rows from or_private.customer_rows_internal(j.filters) x;
    return jsonb_build_object('kind', j.kind, 'columns', to_jsonb(j.columns), 'filters', j.filters,
      'snapshot_at', now(), 'rows', rows);
  end if;
  return jsonb_build_object('kind', j.kind, 'columns', to_jsonb(j.columns), 'filters', j.filters, 'snapshot_at', now(),
    'report', or_private.financial_report_internal((j.filters->>'from')::date, (j.filters->>'to')::date, j.filters->>'tier'));
end;
$$;

create function or_private.complete_export(p_job_id uuid, p_file_base64 text, p_row_count integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  j or_private.export_jobs;
  token text := encode(extensions.gen_random_bytes(32), 'hex');
  bytes bytea;
begin
  select * into j from or_private.export_jobs where id = p_job_id for update;
  if not found or j.state <> 'generating' then raise exception using errcode = '42501', message = 'export_unavailable'; end if;
  bytes := decode(p_file_base64, 'base64');
  if octet_length(bytes) < 22 or get_byte(bytes,0) <> 80 or get_byte(bytes,1) <> 75 or p_row_count is null or p_row_count < 0 then
    raise exception using errcode = '22023', message = 'invalid_export_file';
  end if;
  update or_private.export_jobs set state = 'ready', file = bytes, file_sha256 = extensions.digest(bytes, 'sha256'),
    row_count = p_row_count, token_digest = extensions.digest(token, 'sha256'),
    ready_at = clock_timestamp(), expires_at = clock_timestamp() + interval '10 minutes'
  where id = p_job_id;
  insert into or_private.audit_events(actor_id, action, subject_id) values (j.owner_id, 'export_ready', p_job_id);
  return jsonb_build_object('id', p_job_id, 'state', 'ready', 'row_count', p_row_count, 'download_token', token,
    'expires_at', clock_timestamp() + interval '10 minutes');
end;
$$;

create function or_private.fail_export(p_job_id uuid, p_code text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update or_private.export_jobs set state = 'failed', failure_code = coalesce(nullif(p_code,''),'export_failed'),
    finished_at = clock_timestamp(), file = null
  where id = p_job_id and state = 'generating';
  if found then
    insert into or_private.audit_events(actor_id, action, subject_id)
      select owner_id, 'export_failed', id from or_private.export_jobs where id = p_job_id;
  end if;
end;
$$;

-- One-use download: owner + step-up re-checked, token compared by digest, file deleted on claim.
create function or_private.claim_export(p_job_id uuid, p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  j or_private.export_jobs;
begin
  perform or_private.require_owner(true);
  select * into j from or_private.export_jobs where id = p_job_id for update;
  if not found or j.owner_id <> auth.uid() or p_token is null or p_token !~ '^[0-9a-f]{64}$'
    or j.token_digest is distinct from extensions.digest(p_token, 'sha256') then
    raise exception using errcode = '42501', message = 'export_unavailable';
  end if;
  if j.state = 'ready' and j.expires_at <= clock_timestamp() then
    update or_private.export_jobs set state = 'expired', file = null, finished_at = clock_timestamp() where id = p_job_id;
    perform or_private.audit('export_expired', null, p_job_id);
    return jsonb_build_object('id', p_job_id, 'state', 'expired');
  end if;
  if j.state <> 'ready' then
    return jsonb_build_object('id', p_job_id, 'state', j.state);
  end if;
  update or_private.export_jobs set state = 'downloaded', file = null, finished_at = clock_timestamp() where id = p_job_id;
  perform or_private.audit('export_downloaded', null, p_job_id);
  return jsonb_build_object('id', p_job_id, 'state', 'downloaded', 'kind', j.kind, 'row_count', j.row_count,
    'created_at', j.created_at, 'sha256', encode(j.file_sha256, 'hex'), 'file_base64', encode(j.file, 'base64'));
end;
$$;

create function or_private.export_status(p_job_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  j or_private.export_jobs;
begin
  perform or_private.require_owner(false);
  select * into j from or_private.export_jobs where id = p_job_id and owner_id = auth.uid();
  if not found then raise exception using errcode = '42501', message = 'export_unavailable'; end if;
  return jsonb_build_object('id', j.id, 'kind', j.kind, 'state', case when j.state = 'ready' and j.expires_at <= now() then 'expired' else j.state end,
    'row_count', j.row_count, 'failure_code', j.failure_code, 'created_at', j.created_at, 'expires_at', j.expires_at);
end;
$$;

create function or_private.purge_exports()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  update or_private.export_jobs set state = case when state = 'ready' then 'expired' else 'failed' end,
    failure_code = case when state = 'generating' then 'generation_timeout' else failure_code end,
    file = null, finished_at = clock_timestamp()
  where (state = 'ready' and expires_at <= now()) or (state = 'generating' and created_at <= now() - interval '10 minutes');
  get diagnostics n = row_count;
  return n;
end;
$$;

-- -------------------------------------------------------------- wrappers
create function public.owner_customers_v1(p_filters jsonb default '{}', p_sort text default 'name', p_offset integer default 0, p_limit integer default 25)
returns jsonb language sql stable security invoker set search_path = '' as $$ select or_private.owner_customers(p_filters,p_sort,p_offset,p_limit) $$;
create function public.owner_customer_detail_v1(p_relationship_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$ select or_private.customer_detail(p_relationship_id) $$;
create function public.membership_dashboard_v1(p_expiring_days integer default 30, p_low_balance integer default 2)
returns jsonb language sql stable security invoker set search_path = '' as $$ select or_private.membership_dashboard(p_expiring_days,p_low_balance) $$;
create function public.business_report_v1(p_from date, p_to date, p_tier text default null, p_compare boolean default false)
returns jsonb language sql stable security invoker set search_path = '' as $$ select or_private.business_report(p_from,p_to,p_tier,p_compare) $$;
create function public.financial_report_v1(p_from date, p_to date, p_tier text default null)
returns jsonb language sql stable security invoker set search_path = '' as $$ select or_private.financial_report(p_from,p_to,p_tier) $$;
create function public.request_export_v1(p_job_id uuid, p_kind text, p_filters jsonb, p_columns text[])
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.request_export(p_job_id,p_kind,p_filters,p_columns) $$;
create function public.claim_export_v1(p_job_id uuid, p_token text)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.claim_export(p_job_id,p_token) $$;
create function public.export_status_v1(p_job_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$ select or_private.export_status(p_job_id) $$;
create function public.export_payload_v1(p_job_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$ select or_private.export_payload(p_job_id) $$;
create function public.complete_export_v1(p_job_id uuid, p_file_base64 text, p_row_count integer)
returns jsonb language sql security invoker set search_path = '' as $$ select or_private.complete_export(p_job_id,p_file_base64,p_row_count) $$;
create function public.fail_export_v1(p_job_id uuid, p_code text)
returns void language sql security invoker set search_path = '' as $$ select or_private.fail_export(p_job_id,p_code) $$;
create function public.purge_exports_v1()
returns integer language sql security invoker set search_path = '' as $$ select or_private.purge_exports() $$;

revoke all on function or_private.validate_period(date,date), or_private.local_bounds(date,date),
  or_private.customer_rows_internal(jsonb), or_private.membership_balances_internal(date),
  or_private.business_metrics_internal(date,date,text), or_private.financial_report_internal(date,date,text),
  or_private.export_columns(text)
  from public, anon, authenticated, service_role;
revoke all on function or_private.export_payload(uuid), or_private.complete_export(uuid,text,integer),
  or_private.fail_export(uuid,text), or_private.purge_exports(),
  public.export_payload_v1(uuid), public.complete_export_v1(uuid,text,integer), public.fail_export_v1(uuid,text),
  public.purge_exports_v1()
  from public, anon, authenticated, service_role;
grant execute on function or_private.export_payload(uuid), or_private.complete_export(uuid,text,integer),
  or_private.fail_export(uuid,text), or_private.purge_exports(),
  public.export_payload_v1(uuid), public.complete_export_v1(uuid,text,integer), public.fail_export_v1(uuid,text),
  public.purge_exports_v1()
  to service_role;
grant execute on function
  or_private.owner_customers(jsonb,text,integer,integer), or_private.customer_detail(uuid),
  or_private.membership_dashboard(integer,integer), or_private.business_report(date,date,text,boolean),
  or_private.financial_report(date,date,text), or_private.request_export(uuid,text,jsonb,text[]),
  or_private.claim_export(uuid,text), or_private.export_status(uuid),
  public.owner_customers_v1(jsonb,text,integer,integer), public.owner_customer_detail_v1(uuid),
  public.membership_dashboard_v1(integer,integer), public.business_report_v1(date,date,text,boolean),
  public.financial_report_v1(date,date,text), public.request_export_v1(uuid,text,jsonb,text[]),
  public.claim_export_v1(uuid,text), public.export_status_v1(uuid)
to authenticated;

-- Scheduled purge of expired/abandoned export files (B15) gets its own heartbeat.
alter table or_private.job_runs drop constraint job_runs_job_check;
alter table or_private.job_runs add constraint job_runs_job_check
  check (job in ('membership','engagement','media_deletion','export_purge'));
