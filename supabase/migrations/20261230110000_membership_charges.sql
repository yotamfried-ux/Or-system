-- What each membership period is expected to cost, and one short way to confirm
-- that exactly this amount arrived. Everything is driven by triggers on the
-- existing membership commands, so an older app version keeps the list right.
alter table public.memberships
  add column price_basis text check (price_basis in ('month','term')),
  add column renewal_price_minor bigint check (renewal_price_minor between 0 and 100000000),
  add column renewal_price_months integer check (renewal_price_months in (1,3,6)),
  add constraint memberships_renewal_price check ((renewal_price_minor is null) = (renewal_price_months is null));

create table public.membership_charges (
  id uuid primary key default gen_random_uuid(),
  relationship_id uuid not null,
  membership_id uuid not null,
  seq integer not null check (seq > 0),
  kind text not null check (kind in ('initial','renewal')),
  period_from date not null,
  period_to date not null,
  due_on date not null,
  agreed_minor bigint check (agreed_minor >= 0),
  -- Null means that nobody knows this amount yet. It is never guessed.
  amount_minor bigint check (amount_minor between 0 and 100000000),
  currency text not null default 'ILS' check (currency ~ '^[A-Z]{3}$'),
  unknown_reason text check (unknown_reason in ('no_price','renewal_price','changed')),
  cancelled_at timestamptz,
  revision integer not null default 0 check (revision >= 0),
  created_at timestamptz not null default now(),
  foreign key (membership_id, relationship_id) references public.memberships(id, relationship_id) on delete cascade,
  unique (membership_id, seq),
  check (period_to >= period_from),
  check ((amount_minor is null) = (unknown_reason is not null))
);
create index membership_charges_relationship on public.membership_charges(relationship_id, due_on);
alter table public.membership_charges enable row level security;
revoke all on public.membership_charges from public, anon, authenticated;

create table public.charge_changes (
  id uuid primary key,
  charge_id uuid not null references public.membership_charges(id) on delete cascade,
  previous jsonb not null,
  amount_minor bigint not null check (amount_minor between 0 and 100000000),
  for_renewals boolean not null,
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  changed_by uuid not null references public.profiles(id),
  changed_at timestamptz not null default clock_timestamp(),
  undone_at timestamptz
);
create index charge_changes_charge on public.charge_changes(charge_id);
create index charge_changes_actor on public.charge_changes(changed_by);
alter table public.charge_changes enable row level security;
revoke all on public.charge_changes from public, anon, authenticated;

alter table public.payment_records add column charge_id uuid references public.membership_charges(id);
create index payment_records_charge on public.payment_records(charge_id) where charge_id is not null;

create function or_private.copy_price_basis() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.plan_version_id is not null and new.price_basis is null then
    select v.price_basis into new.price_basis from public.plan_versions v where v.id = new.plan_version_id;
  end if;
  return new;
end $$;
revoke all on function or_private.copy_price_basis() from public, anon, authenticated;
create trigger membership_price_basis before insert or update of plan_version_id on public.memberships
  for each row execute function or_private.copy_price_basis();

-- One line for a price of the whole period, one line a month for a monthly price.
create function or_private.add_charges(m public.memberships, p_kind text, p_from date, p_to date, p_months integer,
  p_amount bigint, p_monthly boolean, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  parts integer := case when p_monthly then p_months else 1 end;
  base integer := coalesce((select max(seq) from public.membership_charges where membership_id = m.id), 0);
begin
  insert into public.membership_charges(relationship_id, membership_id, seq, kind, period_from, period_to, due_on,
    agreed_minor, amount_minor, currency, unknown_reason)
  select m.relationship_id, m.id, base + i, p_kind, least(d.starts, greatest(p_from, p_to)),
    greatest(p_from, case when i = parts then p_to else (p_from + make_interval(months => i))::date end), d.starts,
    p_amount, p_amount, coalesce(m.currency, 'ILS'), p_reason
  from generate_series(1, parts) i cross join lateral (select (p_from + make_interval(months => i - 1))::date starts) d;
end $$;
revoke all on function or_private.add_charges(public.memberships,text,date,date,integer,bigint,boolean,text) from public, anon, authenticated;

create function or_private.open_charges() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    -- The price follows the row in a second statement. Nothing has been paid or decided on it yet.
    if exists (select 1 from public.membership_charges c where c.membership_id = new.id
      and (c.revision > 0 or c.kind <> 'initial' or exists (select 1 from public.payment_records p where p.charge_id = c.id))) then
      return null;
    end if;
    delete from public.membership_charges where membership_id = new.id;
  end if;
  perform or_private.add_charges(new, 'initial', new.starts_on, new.ends_on, new.initial_months,
    case when new.status <> 'changed' then new.price_minor end,
    new.price_minor is not null and new.price_basis is not distinct from 'month' and new.status <> 'changed',
    case when new.price_minor is null then 'no_price' when new.status = 'changed' then 'changed' end);
  if new.status = 'changed' then
    update public.membership_charges set agreed_minor = new.price_minor where membership_id = new.id;
  end if;
  return null;
end $$;
revoke all on function or_private.open_charges() from public, anon, authenticated;

create function or_private.follow_membership() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  m public.memberships;
  last public.membership_charges;
  happened date := timezone('Asia/Jerusalem', new.occurred_at)::date;
  months integer;
  begins date;
  amount bigint;
  monthly boolean := false;
  delta integer;
  pivot date;
begin
  select * into m from public.memberships where id = new.membership_id;
  select * into last from public.membership_charges where membership_id = m.id order by seq desc limit 1;
  if new.kind = 'renewed' then
    months := coalesce((new.data->>'term_months')::integer, case when m.tier in ('basic','premium') then 1 else m.initial_months end);
    begins := greatest(last.period_to, coalesce((new.data->>'previous_ends_on')::date, happened));
    if m.price_minor is not null and m.price_basis = 'month' then amount := coalesce(m.renewal_price_minor, m.price_minor); monthly := true;
    elsif m.renewal_price_months = months then amount := m.renewal_price_minor;
    elsif m.price_minor is not null and months = m.initial_months then amount := m.price_minor;
    end if;
    -- An event that does not say what it renewed leaves the amount open.
    if m.ends_on <= begins then amount := null; monthly := false; end if;
    perform or_private.add_charges(m, 'renewal', begins, greatest(begins, m.ends_on), months, amount, monthly,
      case when amount is null then case when m.price_minor is null and m.renewal_price_minor is null then 'no_price' else 'renewal_price' end end);
  elsif new.kind in ('freeze_scheduled','freeze_revoked') then
    delta := m.ends_on - last.period_to;
    if delta <> 0 then
      pivot := case when new.kind = 'freeze_scheduled' then (new.data->>'starts_on')::date
        else (select f.starts_on from public.membership_freezes f where f.id = (new.data->>'freeze_id')::uuid) end;
      update public.membership_charges c set
        period_from = case when c.period_from > pivot then c.period_from + delta else c.period_from end,
        due_on = case when c.period_from > pivot then c.due_on + delta else c.due_on end,
        period_to = c.period_to + delta
      where c.membership_id = m.id and c.period_to > pivot;
    end if;
  elsif new.kind = 'changed' then
    -- What has not started is not owed. A month that began stays owed. Whether a
    -- package for the whole period is still owed in full is a decision, not a sum.
    update public.membership_charges set cancelled_at = new.occurred_at, revision = revision + 1
      where membership_id = m.id and cancelled_at is null and due_on > happened;
    update public.membership_charges set amount_minor = null, unknown_reason = 'changed', revision = revision + 1
      where membership_id = m.id and cancelled_at is null and amount_minor > 0
        and not (m.price_basis is not distinct from 'month' and period_from < happened);
  end if;
  return null;
end $$;
revoke all on function or_private.follow_membership() from public, anon, authenticated;

-- Existing memberships. The price of a renewal was never recorded, so it stays unknown.
do $$
declare
  m public.memberships;
  e record;
  prior date;
  first_end date;
  monthly integer;
begin
  for m in select * from public.memberships loop
    select min(coalesce((x.data->>'previous_ends_on')::date, timezone('Asia/Jerusalem', x.occurred_at)::date)) into first_end
      from public.membership_events x where x.membership_id = m.id and x.kind = 'renewed';
    perform or_private.add_charges(m, 'initial', m.starts_on,
      greatest(m.starts_on, least(m.ends_on, coalesce(greatest(first_end, (m.starts_on + make_interval(months => m.initial_months))::date), m.ends_on))),
      m.initial_months, case when m.status <> 'changed' then m.price_minor end, false,
      case when m.price_minor is null then 'no_price' when m.status = 'changed' then 'changed' end);
    for e in select x.*, coalesce((x.data->>'ends_on')::date, (x.result->>'ends_on')::date, m.ends_on) as new_end
      from public.membership_events x where x.membership_id = m.id and x.kind = 'renewed' order by x.occurred_at, x.id loop
      select max(period_to) into prior from public.membership_charges where membership_id = m.id;
      perform or_private.add_charges(m, 'renewal', greatest(prior, coalesce((e.data->>'previous_ends_on')::date, prior)),
        greatest(prior, e.new_end), 1, null, false, case when m.price_minor is null then 'no_price' else 'renewal_price' end);
    end loop;
    update public.membership_charges set period_to = greatest(period_from, m.ends_on)
      where membership_id = m.id and seq = (select max(seq) from public.membership_charges where membership_id = m.id);
    update public.membership_charges set agreed_minor = m.price_minor where membership_id = m.id and kind = 'initial' and unknown_reason = 'changed';
    update public.membership_charges c set created_at = coalesce((select min(x.occurred_at) from public.membership_events x
      where x.membership_id = m.id and x.kind = 'renewed' and c.kind = 'renewal'), c.created_at) where c.membership_id = m.id;
  end loop;
end $$;

create trigger membership_open_charges after insert on public.memberships
  for each row execute function or_private.open_charges();
create trigger membership_price_charges after update of price_minor on public.memberships
  for each row when (old.price_minor is null and new.price_minor is not null) execute function or_private.open_charges();
create trigger membership_follow_charges after insert on public.membership_events
  for each row when (new.kind in ('renewed','freeze_scheduled','freeze_revoked','changed')) execute function or_private.follow_membership();

-- Two devices confirming for the same membership take turns.
create function or_private.payment_turn() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.membership_id is not null then
    perform pg_advisory_xact_lock(hashtextextended('charges:' || new.membership_id::text, 0));
  end if;
  return new;
end $$;
revoke all on function or_private.payment_turn() from public, anon, authenticated;
create trigger payment_records_turn before insert on public.payment_records
  for each row execute function or_private.payment_turn();

-- Every charge with what covers it on a given day. Money confirmed for a charge
-- covers that charge; the rest of the money of the same membership covers the
-- oldest charge first. A refund opens the charge again.
create function or_private.charge_ledger(p_as_of date, p_relationship uuid default null) returns table(
  charge_id uuid, relationship_id uuid, membership_id uuid, seq integer, kind text, period_from date, period_to date, due_on date,
  agreed_minor bigint, amount_minor bigint, currency text, unknown_reason text, revision integer,
  covered_minor bigint, remaining_minor bigint, spare_minor bigint)
language sql stable security definer set search_path = '' as $$
  with charges as (
    select c.* from public.membership_charges c join public.coach_trainees r on r.id = c.relationship_id
    where (p_relationship is null or c.relationship_id = p_relationship)
      and least(c.due_on, timezone('Asia/Jerusalem', c.created_at)::date) <= p_as_of
      and or_private.live_on(c.cancelled_at, p_as_of)
      -- After the coaching ended nothing new falls due.
      and (r.closed_at is null or c.due_on <= timezone('Asia/Jerusalem', r.closed_at)::date)
  ), money as (
    select p.membership_id, p.charge_id, p.currency, p.amount_minor - coalesce((select sum(f.amount_minor) from public.payment_refunds f
      where f.payment_id = p.id and or_private.live_on(f.reversed_at, p_as_of) and f.refunded_on <= p_as_of), 0) as net
    from public.payment_records p
    where p.membership_id is not null and (p_relationship is null or p.relationship_id = p_relationship)
      and or_private.live_on(p.reversed_at, p_as_of) and p.received_on <= p_as_of
  ), linked as (
    select m.charge_id, m.currency, sum(m.net) net from money m where m.charge_id is not null group by 1, 2
  ), totals as (
    select m.membership_id, m.currency, sum(m.net) net from money m group by 1, 2
  ), own as (
    select c.*, least(coalesce(l.net, 0), coalesce(c.amount_minor, 0)) as direct, coalesce(t.net, 0) as total
    from charges c left join linked l on l.charge_id = c.id and l.currency = c.currency
    left join totals t on t.membership_id = c.membership_id and t.currency = c.currency
  ), pooled as (
    select o.*, o.total - sum(o.direct) over w as pool,
      coalesce(sum(coalesce(o.amount_minor, 0) - o.direct) over (partition by o.membership_id, o.currency order by o.due_on, o.seq
        rows between unbounded preceding and 1 preceding), 0) as ahead,
      sum(coalesce(o.amount_minor, 0) - o.direct) over w as need
    from own o window w as (partition by o.membership_id, o.currency)
  )
  select p.id, p.relationship_id, p.membership_id, p.seq, p.kind, p.period_from, p.period_to, p.due_on, p.agreed_minor, p.amount_minor,
    p.currency, p.unknown_reason, p.revision,
    (p.direct + greatest(0, least(p.amount_minor - p.direct, p.pool - p.ahead)))::bigint,
    (p.amount_minor - p.direct - greatest(0, least(p.amount_minor - p.direct, p.pool - p.ahead)))::bigint,
    greatest(0, p.pool - p.need)::bigint
  from pooled p
$$;
revoke all on function or_private.charge_ledger(date,uuid) from public, anon, authenticated;

create or replace function or_private.membership_balances_internal(p_as_of date)
returns table(relationship_id uuid, customer_name text, membership_id uuid, tier text, membership_status text, currency text,
  contracted_minor bigint, paid_minor bigint, refunded_minor bigint, outstanding_minor bigint, credit_minor bigint, balance_status text)
language sql stable security definer set search_path = '' as $$
  with alloc as (
    select p.membership_id, sum(p.amount_minor) as paid,
      coalesce(sum((select coalesce(sum(r.amount_minor), 0) from public.payment_refunds r
        where r.payment_id = p.id and or_private.live_on(r.reversed_at, p_as_of) and r.refunded_on <= p_as_of)), 0) as refunded
    from public.payment_records p
    where or_private.live_on(p.reversed_at, p_as_of) and p.membership_id is not null and p.received_on <= p_as_of
    group by p.membership_id
  ), charged as (
    select l.membership_id, max(l.currency) as currency,
      sum(l.amount_minor) filter (where l.due_on <= p_as_of) as contracted,
      sum(l.remaining_minor) filter (where l.due_on <= p_as_of) as remaining,
      max(l.spare_minor) as spare,
      case when bool_or(l.unknown_reason = 'changed') then 'unknown_tier_change'
        when bool_or(l.unknown_reason is not null) then 'unknown_renewal_price' else 'known' end as balance_status
    from or_private.charge_ledger(p_as_of, null) l group by l.membership_id
    -- A membership without any price is counted on its own and has no balance.
    having bool_or(l.amount_minor is not null) or bool_or(l.unknown_reason = 'changed')
  )
  select m.relationship_id, coalesce(o.full_name, pr.display_name), m.id, m.tier, m.status, coalesce(m.currency, c.currency),
    coalesce(c.contracted, m.price_minor, 0)::bigint, coalesce(a.paid, 0)::bigint, coalesce(a.refunded, 0)::bigint,
    case when c.balance_status = 'known' then coalesce(c.remaining, 0) end::bigint,
    case when c.balance_status = 'known' then c.spare end::bigint,
    c.balance_status
  from charged c join public.memberships m on m.id = c.membership_id and m.starts_on <= p_as_of
  left join alloc a on a.membership_id = m.id
  join public.coach_trainees r on r.id = m.relationship_id
  join public.profiles pr on pr.id = r.trainee_id
  left join public.onboarding o on o.relationship_id = m.relationship_id
$$;

create function or_private.charges_page(p_relationship uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := or_private.today();
begin
  perform or_private.require_owner(false);
  if p_relationship is not null and not exists (select 1 from public.coach_trainees where id = p_relationship) then
    raise exception using errcode = '42501', message = 'relationship_unavailable';
  end if;
  return (with lines as materialized (
    select l.*, coalesce(o.full_name, pr.display_name) as name, r.active, m.tier, m.status as membership_status,
      coalesce(v.title, p.title) as title
    from or_private.charge_ledger(today, p_relationship) l
    join public.coach_trainees r on r.id = l.relationship_id
    join public.profiles pr on pr.id = r.trainee_id
    left join public.onboarding o on o.relationship_id = l.relationship_id
    join public.memberships m on m.id = l.membership_id
    left join public.plan_versions v on v.id = m.plan_version_id
    left join public.plans p on p.id = v.plan_id
  ), waiting as (
    select l.*, coalesce((select p.method from public.payment_records p where p.relationship_id = l.relationship_id and p.reversed_at is null
        order by p.received_on desc, p.recorded_at desc limit 1),
      (select p.method from public.payment_records p where p.recorded_by = auth.uid() and p.reversed_at is null
        order by p.recorded_at desc limit 1), 'bit') as method
    from lines l where l.unknown_reason is not null or l.remaining_minor > 0
  )
  select jsonb_build_object('today', today,
    'open', coalesce((select jsonb_agg(to_jsonb(w) order by w.due_on, w.name, w.seq) from waiting w
      where w.unknown_reason is null and w.due_on <= today), '[]'),
    'soon', coalesce((select jsonb_agg(to_jsonb(w) order by w.due_on, w.name, w.seq) from waiting w
      where w.unknown_reason is null and w.due_on > today and (p_relationship is not null or w.due_on <= today + 14)), '[]'),
    'unknown', coalesce((select jsonb_agg(to_jsonb(w) order by w.due_on, w.name, w.seq) from waiting w
      where w.unknown_reason is not null and (w.due_on <= today or p_relationship is not null)), '[]'),
    'credit', coalesce((select jsonb_agg(jsonb_build_object('relationship_id', b.relationship_id, 'membership_id', b.membership_id,
        'name', b.customer_name, 'credit_minor', b.credit_minor, 'currency', b.currency) order by b.customer_name)
      from or_private.membership_balances_internal(today) b
      where b.credit_minor > 0 and (p_relationship is null or b.relationship_id = p_relationship)), '[]')));
end $$;
revoke all on function or_private.charges_page(uuid) from public, anon;
grant execute on function or_private.charges_page(uuid) to authenticated;

-- Exactly the expected amount needs no code. The server decides what that amount is.
create function or_private.confirm_charge(p_payment uuid, p_charge uuid, p_expected bigint, p_method text, p_received_on date,
  p_reference text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c public.membership_charges;
  p public.payment_records;
  left_to_pay bigint;
  conflict_name text;
  input_data jsonb := jsonb_build_object('charge_id', p_charge, 'amount_minor', p_expected, 'method', p_method,
    'received_on', p_received_on, 'external_reference', nullif(btrim(p_reference), ''));
begin
  perform or_private.require_owner(false);
  perform pg_advisory_xact_lock(hashtextextended('payment:' || coalesce(p_payment::text, ''), 0));
  select * into p from public.payment_records where id = p_payment;
  if found then
    if p.request <> input_data then raise exception using errcode = '23505', message = 'payment_request_conflict'; end if;
    return or_private.payment_json(p);
  end if;
  if p_payment is null or p_expected is null or p_received_on is null or not isfinite(p_received_on) or p_received_on > or_private.today() then
    raise exception using errcode = '22023', message = 'invalid_payment_input';
  end if;
  select * into c from public.membership_charges where id = p_charge;
  if not found then raise exception using errcode = '42501', message = 'charge_unavailable'; end if;
  perform pg_advisory_xact_lock(hashtextextended('charges:' || c.membership_id::text, 0));
  select * into c from public.membership_charges where id = p_charge for update;
  select l.remaining_minor into left_to_pay from or_private.charge_ledger(or_private.today(), c.relationship_id) l where l.charge_id = p_charge;
  if not found then raise exception using errcode = '42501', message = 'charge_unavailable'; end if;
  if c.amount_minor is null then raise exception using errcode = '55000', message = 'charge_amount_unknown'; end if;
  if left_to_pay = 0 then raise exception using errcode = '55000', message = 'charge_already_paid'; end if;
  if left_to_pay <> p_expected then raise exception using errcode = '40001', message = 'charge_changed'; end if;
  begin
    insert into public.payment_records(id, relationship_id, membership_id, charge_id, amount_minor, currency, method, external_reference,
      received_on, recorded_by, request)
    values (p_payment, c.relationship_id, c.membership_id, c.id, left_to_pay, c.currency, p_method, nullif(btrim(p_reference), ''),
      p_received_on, auth.uid(), input_data) returning * into p;
  exception
    when unique_violation then
      get stacked diagnostics conflict_name = constraint_name;
      if conflict_name = 'payment_records_external_receipt' then
        raise exception using errcode = '23505', message = 'duplicate_external_receipt';
      end if;
      raise exception using errcode = '23505', message = 'payment_request_conflict';
    when check_violation or not_null_violation then raise exception using errcode = '22023', message = 'invalid_payment_input';
  end;
  perform or_private.audit('payment_recorded', c.relationship_id, p_payment);
  return or_private.payment_json(p);
end $$;
revoke all on function or_private.confirm_charge(uuid,uuid,bigint,text,date,text) from public, anon;
grant execute on function or_private.confirm_charge(uuid,uuid,bigint,text,date,text) to authenticated;

-- Takes back a press of a moment ago. Later it is a cancellation, with a code and a reason.
create function or_private.undo_receipt(p_payment uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.payment_records;
begin
  perform or_private.require_owner(false);
  select * into p from public.payment_records where id = p_payment for update;
  if not found or p.charge_id is null or p.recorded_by <> auth.uid() then
    raise exception using errcode = '42501', message = 'payment_unavailable';
  end if;
  if p.reversed_at is not null then return or_private.payment_json(p); end if;
  if p.recorded_at < clock_timestamp() - interval '10 minutes' then
    raise exception using errcode = '55000', message = 'undo_expired';
  end if;
  if exists (select 1 from public.payment_refunds where payment_id = p_payment and reversed_at is null) then
    raise exception using errcode = '55000', message = 'reverse_refunds_first';
  end if;
  update public.payment_records set reversed_at = clock_timestamp(), reversed_by = auth.uid(), reversal_reason = 'ביטול מיד אחרי הרישום'
    where id = p_payment returning * into p;
  perform or_private.audit('payment_reversed', p.relationship_id, p_payment);
  return or_private.payment_json(p);
end $$;
revoke all on function or_private.undo_receipt(uuid) from public, anon;
grant execute on function or_private.undo_receipt(uuid) to authenticated;

-- Sets or corrects what a period costs. Zero means that nothing has to be paid.
create function or_private.adjust_charge(p_change uuid, p_charge uuid, p_revision integer, p_amount bigint, p_for_renewals boolean, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.membership_charges;
  m public.memberships;
  done public.charge_changes;
  months integer;
begin
  perform or_private.require_owner(true);
  if p_change is null or p_amount is null or p_amount not between 0 and 100000000 or p_for_renewals is null
    or p_reason is null or char_length(btrim(p_reason)) not between 1 and 500 then
    raise exception using errcode = '22023', message = 'invalid_charge_change';
  end if;
  select * into c from public.membership_charges where id = p_charge;
  if not found then raise exception using errcode = '42501', message = 'charge_unavailable'; end if;
  perform pg_advisory_xact_lock(hashtextextended('charges:' || c.membership_id::text, 0));
  select * into done from public.charge_changes where id = p_change;
  if found then
    if done.charge_id <> p_charge or done.amount_minor <> p_amount or done.for_renewals <> p_for_renewals then
      raise exception using errcode = '23505', message = 'payment_request_conflict';
    end if;
    return jsonb_build_object('id', done.id, 'charge_id', done.charge_id);
  end if;
  select * into m from public.memberships where id = c.membership_id for update;
  select * into c from public.membership_charges where id = p_charge for update;
  if c.cancelled_at is not null then raise exception using errcode = '42501', message = 'charge_unavailable'; end if;
  if c.revision is distinct from p_revision then raise exception using errcode = '40001', message = 'charge_changed'; end if;
  months := case when m.tier in ('basic','premium') then 1 else m.initial_months end;
  if p_for_renewals and c.kind <> 'renewal' then raise exception using errcode = '22023', message = 'invalid_charge_change'; end if;
  insert into public.charge_changes(id, charge_id, previous, amount_minor, for_renewals, reason, changed_by)
  values (p_change, p_charge, jsonb_build_object('amount_minor', c.amount_minor, 'unknown_reason', c.unknown_reason, 'revision', c.revision + 1,
    'renewal_price_minor', m.renewal_price_minor, 'renewal_price_months', m.renewal_price_months), p_amount, p_for_renewals, btrim(p_reason), auth.uid());
  update public.membership_charges set amount_minor = p_amount, unknown_reason = null, revision = revision + 1 where id = p_charge;
  if p_for_renewals then
    update public.memberships set renewal_price_minor = p_amount, renewal_price_months = months where id = m.id;
  end if;
  perform or_private.audit('charge_adjusted', c.relationship_id, p_charge);
  return jsonb_build_object('id', p_change, 'charge_id', p_charge);
end $$;
revoke all on function or_private.adjust_charge(uuid,uuid,integer,bigint,boolean,text) from public, anon;
grant execute on function or_private.adjust_charge(uuid,uuid,integer,bigint,boolean,text) to authenticated;

create function or_private.undo_charge_change(p_change uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  x public.charge_changes;
  c public.membership_charges;
begin
  perform or_private.require_owner(false);
  select * into x from public.charge_changes where id = p_change for update;
  if not found or x.changed_by <> auth.uid() then raise exception using errcode = '42501', message = 'charge_unavailable'; end if;
  if x.undone_at is not null then return; end if;
  if x.changed_at < clock_timestamp() - interval '10 minutes' then
    raise exception using errcode = '55000', message = 'undo_expired';
  end if;
  select * into c from public.membership_charges where id = x.charge_id for update;
  if c.revision <> (x.previous->>'revision')::integer then
    raise exception using errcode = '40001', message = 'charge_changed';
  end if;
  update public.membership_charges set amount_minor = (x.previous->>'amount_minor')::bigint,
    unknown_reason = x.previous->>'unknown_reason', revision = revision + 1 where id = c.id;
  if x.for_renewals then
    update public.memberships set renewal_price_minor = (x.previous->>'renewal_price_minor')::bigint,
      renewal_price_months = (x.previous->>'renewal_price_months')::integer where id = c.membership_id;
  end if;
  update public.charge_changes set undone_at = clock_timestamp() where id = p_change;
  perform or_private.audit('charge_change_undone', c.relationship_id, c.id);
end $$;
revoke all on function or_private.undo_charge_change(uuid) from public, anon;
grant execute on function or_private.undo_charge_change(uuid) to authenticated;

-- A copy of a person's own data includes what was expected of them.
do $$
declare
  body text := pg_get_functiondef('or_private.subject_access_payload(uuid)'::regprocedure);
  was text := '''consents'', (select jsonb_agg(jsonb_build_object(''purpose''';
begin
  if (length(body) - length(replace(body, was, ''))) <> length(was) then raise exception 'subject_access_payload changed'; end if;
  execute replace(body, was, '''charges'', (select jsonb_agg(jsonb_build_object(''period_from'', c.period_from, ''period_to'', c.period_to,
      ''due_on'', c.due_on, ''amount_minor'', c.amount_minor, ''currency'', c.currency, ''cancelled'', c.cancelled_at is not null) order by c.due_on)
      from public.membership_charges c where c.relationship_id in (select id from rel)),
    ' || was);
end $$;
