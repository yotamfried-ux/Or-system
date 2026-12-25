-- What nobody knows is asked, never counted.
-- 1. A price of zero that was never saved in the price list form is a price that
--    was not set. It is not shown as free, and no charge comes from it.
-- 2. Periods that began before payments were followed here may have been paid long
--    ago. They wait outside every debt until the owner answers once.
alter table public.membership_charges add column asked_at timestamptz, add column owed_at timestamptz;

drop function or_private.charge_ledger(date,uuid);
create function or_private.charge_ledger(p_as_of date, p_relationship uuid default null) returns table(
  charge_id uuid, relationship_id uuid, membership_id uuid, seq integer, kind text, period_from date, period_to date, due_on date,
  agreed_minor bigint, amount_minor bigint, currency text, unknown_reason text, revision integer,
  covered_minor bigint, remaining_minor bigint, spare_minor bigint, asked boolean)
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
    greatest(0, p.pool - p.need)::bigint,
    -- Nobody said yet whether this period was paid before payments were followed here.
    p.asked_at is not null and p.owed_at is null and not exists (select 1 from public.payment_records x where x.reversed_at is null
      and (x.charge_id = p.id or (x.charge_id is null and x.membership_id = p.membership_id and x.recorded_at > p.asked_at
        and p.direct + greatest(0, least(p.amount_minor - p.direct, p.pool - p.ahead)) > 0)))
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
      sum(l.remaining_minor) filter (where l.due_on <= p_as_of and not l.asked) as remaining,
      max(l.spare_minor) as spare,
      case when bool_or(l.unknown_reason = 'changed') then 'unknown_tier_change'
        when bool_or(l.unknown_reason is not null) then 'unknown_renewal_price'
        when bool_or(l.asked and l.remaining_minor > 0) then 'unknown_payment' else 'known' end as balance_status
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

create or replace function or_private.charges_page(p_relationship uuid default null) returns jsonb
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
      where w.unknown_reason is null and not w.asked and w.due_on <= today), '[]'),
    'soon', coalesce((select jsonb_agg(to_jsonb(w) order by w.due_on, w.name, w.seq) from waiting w
      where w.unknown_reason is null and not w.asked and w.due_on > today and (p_relationship is not null or w.due_on <= today + 14)), '[]'),
    'unknown', coalesce((select jsonb_agg(to_jsonb(w) order by w.due_on, w.name, w.seq) from waiting w
      where w.unknown_reason is not null and not w.asked and (w.due_on <= today or p_relationship is not null)), '[]'),
    -- From before payments were followed here. In no total until somebody says.
    'asked', coalesce((select jsonb_agg(to_jsonb(w) order by w.due_on, w.name, w.seq) from waiting w where w.asked), '[]'),
    'credit', coalesce((select jsonb_agg(jsonb_build_object('relationship_id', b.relationship_id, 'membership_id', b.membership_id,
        'name', b.customer_name, 'credit_minor', b.credit_minor, 'currency', b.currency) order by b.customer_name)
      from or_private.membership_balances_internal(today) b
      where b.credit_minor > 0 and (p_relationship is null or b.relationship_id = p_relationship)), '[]')));
end $$;

do $$
declare
  change record;
  body text;
begin
  for change in select * from (values
    ('or_private.open_charges()', 'begin', E'begin\n  if new.price_minor = 0 and new.price_basis is null then new.price_minor := null; end if;'),
    ('or_private.follow_membership()', 'select * into m from public.memberships where id = new.membership_id;',
      E'select * into m from public.memberships where id = new.membership_id;\n  if m.price_minor = 0 and m.price_basis is null then m.price_minor := null; end if;'),
    ('or_private.landing_plan_projection(jsonb)', $x$'price_minor', case when $x$, $x$'price_minor', case when not (v.price_minor = 0 and v.price_basis is null) and $x$),
    ('or_private.financial_slice(date,date,text,integer,jsonb)',
      $x$'memberships_without_price', (select count(*) from public.memberships m where m.price_minor is null$x$,
      $x$'balances_unknown_payment', (select count(*) from balances b where b.balance_status = 'unknown_payment'),
      'memberships_without_price', (select count(*) from public.memberships m where (m.price_minor is null or (m.price_minor = 0 and m.price_basis is null))$x$),
    ('or_private.report_debts()', 'l.unknown_reason is null and', 'l.unknown_reason is null and not l.asked and'),
    ('or_private.report_overview(date,date,date,date,date)', 'where unknown_reason is not null and due_on <= today)',
      'where (unknown_reason is not null or (asked and remaining_minor > 0)) and due_on <= today)')
  ) x(signature, was, becomes) loop
    body := pg_get_functiondef(change.signature::regprocedure);
    if change.was <> 'begin' and (length(body) - length(replace(body, change.was, ''))) <> length(change.was) then
      raise exception 'expected one place to change in %', change.signature;
    end if;
    execute case when change.was = 'begin' then regexp_replace(body, 'begin', change.becomes) else replace(body, change.was, change.becomes) end;
  end loop;
end $$;

update public.membership_charges c set amount_minor = null, unknown_reason = 'no_price', agreed_minor = null
  from public.memberships m where m.id = c.membership_id and m.price_minor = 0 and m.price_basis is null
    and c.revision = 0 and c.amount_minor = 0;

-- Every period that has begun by now began before this list existed.
update public.membership_charges c set asked_at = clock_timestamp()
  from or_private.charge_ledger(or_private.today(), null) l
  where l.charge_id = c.id and c.due_on <= or_private.today() and (l.unknown_reason is not null or l.remaining_minor > 0);

-- "Nothing to collect": what is recorded for the period is all there is to it. It
-- counted nowhere, so no code is needed. undo_charge_change takes it back.
create function or_private.dismiss_charge(p_change uuid, p_charge uuid, p_revision integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.membership_charges;
  l record;
  known bigint;
begin
  perform or_private.require_owner(false);
  if p_change is null then raise exception using errcode = '22023', message = 'invalid_charge_change'; end if;
  select * into c from public.membership_charges where id = p_charge;
  if not found then raise exception using errcode = '42501', message = 'charge_unavailable'; end if;
  perform pg_advisory_xact_lock(hashtextextended('charges:' || c.membership_id::text, 0));
  if exists (select 1 from public.charge_changes where id = p_change and charge_id = p_charge) then return; end if;
  select * into c from public.membership_charges where id = p_charge for update;
  select * into l from or_private.charge_ledger(or_private.today(), c.relationship_id) x where x.charge_id = p_charge;
  if not found then raise exception using errcode = '42501', message = 'charge_unavailable'; end if;
  if c.revision is distinct from p_revision or not l.asked then raise exception using errcode = '40001', message = 'charge_changed'; end if;
  known := case when c.amount_minor is null then coalesce(l.spare_minor, 0) else coalesce(l.covered_minor, 0) end;
  insert into public.charge_changes(id, charge_id, previous, amount_minor, for_renewals, reason, changed_by)
  values (p_change, p_charge, jsonb_build_object('amount_minor', c.amount_minor, 'unknown_reason', c.unknown_reason, 'revision', c.revision + 1),
    known, false, 'לפני המעקב אחרי תשלומים, אין מה לגבות', auth.uid());
  update public.membership_charges set amount_minor = known, unknown_reason = null, revision = revision + 1 where id = p_charge;
  perform or_private.audit('charge_adjusted', c.relationship_id, p_charge);
end $$;
revoke all on function or_private.dismiss_charge(uuid,uuid,integer) from public, anon;
grant execute on function or_private.dismiss_charge(uuid,uuid,integer) to authenticated;

-- "Not paid yet": from here on it is a debt like any other. False takes it back.
create function or_private.charge_owed(p_charge uuid, p_owed boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.membership_charges;
begin
  perform or_private.require_owner(false);
  select * into c from public.membership_charges where id = p_charge and asked_at is not null and cancelled_at is null for update;
  if not found or p_owed is null then raise exception using errcode = '42501', message = 'charge_unavailable'; end if;
  if (c.owed_at is not null) = p_owed then return; end if;
  update public.membership_charges set owed_at = case when p_owed then clock_timestamp() end, revision = revision + 1 where id = p_charge;
  perform or_private.audit('charge_adjusted', c.relationship_id, p_charge);
end $$;
revoke all on function or_private.charge_owed(uuid,boolean) from public, anon;
grant execute on function or_private.charge_owed(uuid,boolean) to authenticated;
