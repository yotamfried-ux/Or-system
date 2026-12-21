-- B08. Existing (received_on,id), (refunded_on,id) support period slices.
create index if not exists payment_membership_history on public.payment_records(membership_id,received_on) where membership_id is not null;
create function or_private.financial_slice(p_from date, p_to date, p_tier text, p_limit int, p_pages jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform or_private.validate_period(p_from, p_to);
  if p_tier is not null and p_tier not in ('basic','premium','personal','group') then
    raise exception using errcode = '22023', message = 'invalid_filter';
  end if;
  if p_limit is null or p_limit not between 0 and 500 then
    raise sqlstate '22023' using message='invalid_page';
  end if;
  return (with balances as materialized (
    select * from or_private.membership_balances_internal(p_to) b where p_tier is null or b.tier=p_tier
  ), payments as materialized (
    select p.id,p.relationship_id,p.membership_id,p.received_on,p.amount_minor,p.currency,p.method,p.external_reference,
      coalesce(o.full_name,pr.display_name) customer_name, m.plan_version_id
    from public.payment_records p left join public.memberships m on m.id=p.membership_id
    join public.coach_trainees ct on ct.id=p.relationship_id join public.profiles pr on pr.id=ct.trainee_id
    left join public.onboarding o on o.relationship_id=ct.id
    where p.received_on between p_from and p_to and or_private.live_on(p.reversed_at,p_to) and (p_tier is null or m.tier=p_tier)
  ), refunds as materialized (
    select r.id,r.payment_id,r.refunded_on,r.amount_minor,p.currency,m.plan_version_id
    from public.payment_refunds r join public.payment_records p on p.id=r.payment_id
    left join public.memberships m on m.id=p.membership_id
    where r.refunded_on between p_from and p_to and or_private.live_on(r.reversed_at,p_to)
      and or_private.live_on(p.reversed_at,p_to) and (p_tier is null or m.tier=p_tier)
  ), plans as materialized (
    select coalesce(pl.code,'not_linked_to_plan') plan_code,t.currency,
      sum(t.gross) received_gross_minor,sum(t.refund) refunded_minor,sum(t.gross)-sum(t.refund) net_received_minor
    from (select plan_version_id,currency,amount_minor gross,0 refund from payments
      union all select plan_version_id,currency,0,amount_minor from refunds) t
    left join public.plan_versions pv on pv.id=t.plan_version_id left join public.plans pl on pl.id=pv.plan_id
    group by 1,2
  ), outstanding as materialized (
    select * from balances where outstanding_minor>0 or balance_status<>'known'
  )
  select jsonb_build_object(
    'period', jsonb_build_object('from', p_from, 'to', p_to, 'time_zone', 'Asia/Jerusalem'),
    'basis', 'verified_manual_receipts_only',
    'by_currency', coalesce((
      with cur as (
        select currency from public.payment_records union select currency from public.memberships where currency is not null
      )
      select jsonb_object_agg(c.currency, jsonb_build_object(
        'received_gross_minor', (select coalesce(sum(amount_minor),0) from payments where currency = c.currency and received_on between p_from and p_to),
        'refunded_minor', (select coalesce(sum(amount_minor),0) from refunds where currency = c.currency and refunded_on between p_from and p_to),
        'net_received_minor', (select coalesce(sum(amount_minor),0) from payments where currency = c.currency and received_on between p_from and p_to)
          - (select coalesce(sum(amount_minor),0) from refunds where currency = c.currency and refunded_on between p_from and p_to),
        'contracted_minor', (select coalesce(sum(price_minor),0) from public.memberships m where m.currency = c.currency
          and m.starts_on between p_from and p_to and m.status <> 'changed' and (p_tier is null or m.tier = p_tier)),
        'outstanding_active_minor', (select coalesce(sum(outstanding_minor),0) from balances b
          where b.currency = c.currency and b.membership_status = 'active' and (p_tier is null or b.tier = p_tier)),
        'outstanding_ended_minor', (select coalesce(sum(outstanding_minor),0) from balances b
          where b.currency = c.currency and b.membership_status in ('cancelled','expired') and (p_tier is null or b.tier = p_tier)),
        'customer_credit_minor', (select coalesce(sum(credit_minor),0) from balances b
          where b.currency = c.currency and (p_tier is null or b.tier = p_tier))))
      from cur c), '{}'::jsonb),
    'unknown', jsonb_build_object(
      'memberships_without_price', (select count(*) from public.memberships m where m.price_minor is null
        and m.starts_on <= p_to and m.ends_on > p_from and (p_tier is null or m.tier = p_tier)),
      'payments_not_linked_to_membership', (select count(*) from public.payment_records p where or_private.live_on(p.reversed_at, p_to)
        and p.membership_id is null and p.received_on between p_from and p_to and p_tier is null),
      'balances_unknown_renewal_price', (select count(*) from balances b
        where b.balance_status = 'unknown_renewal_price' and (p_tier is null or b.tier = p_tier)),
      'balances_unknown_tier_change', (select count(*) from balances b
        where b.balance_status = 'unknown_tier_change' and (p_tier is null or b.tier = p_tier))),
    'counts', jsonb_build_object('payments',(select count(*) from payments),'refunds',(select count(*) from refunds),
      'outstanding',(select count(*) from outstanding),'by_plan',(select count(*) from plans)),
    'by_plan',coalesce((select jsonb_agg(to_jsonb(x)-'plan_version_id' order by plan_code,currency) from
      (select * from plans order by plan_code,currency limit p_limit
       offset (greatest(coalesce((p_pages->>'by_plan')::bigint,1),1)-1)*p_limit) x),'[]'::jsonb),
    'payments',coalesce((select jsonb_agg(to_jsonb(x)-'plan_version_id' order by received_on,id) from
      (select * from payments order by received_on,id limit p_limit
       offset (greatest(coalesce((p_pages->>'payments')::bigint,1),1)-1)*p_limit) x),'[]'::jsonb),
    'refunds',coalesce((select jsonb_agg(to_jsonb(x)-'plan_version_id' order by refunded_on,id) from
      (select * from refunds order by refunded_on,id limit p_limit
       offset (greatest(coalesce((p_pages->>'refunds')::bigint,1),1)-1)*p_limit) x),'[]'::jsonb),
    'outstanding',coalesce((select jsonb_agg(to_jsonb(x)-'plan_version_id' order by outstanding_minor desc,membership_id) from
      (select * from outstanding order by outstanding_minor desc,membership_id limit p_limit
       offset (greatest(coalesce((p_pages->>'outstanding')::bigint,1),1)-1)*p_limit) x),'[]'::jsonb)
  ));
end $$;
revoke all on function or_private.financial_slice(date,date,text,int,jsonb) from public,anon,authenticated,service_role;

-- Legacy clients expect complete details. Never return an undisclosed prefix.
create or replace function or_private.financial_report_internal(p_from date,p_to date,p_tier text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r jsonb := or_private.financial_slice(p_from,p_to,p_tier,500,'{}');
begin
  if exists(select from jsonb_each_text(r->'counts') where value::int>500) then
    raise sqlstate '22023' using message='report_requires_pagination';
  end if;
  return r;
end $$;

create function or_private.financial_page(p_from date,p_to date,p_tier text,p_pages jsonb,p_summary boolean)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform or_private.require_owner(false);
  return jsonb_build_object('generated_at',now()) ||
    or_private.financial_slice(p_from,p_to,p_tier,case when p_summary then 0 else 25 end,p_pages);
end $$;
revoke all on function or_private.financial_page(date,date,text,jsonb,boolean) from public,anon,service_role;
grant execute on function or_private.financial_page(date,date,text,jsonb,boolean) to authenticated;
