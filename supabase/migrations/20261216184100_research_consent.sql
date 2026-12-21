-- No consent, publication, installation or export approval is created here.
-- Authentication is required even for aggregate previews.
revoke all on function or_private.pi_compose(date) from public,anon,authenticated,service_role;
alter table or_private.pi_reports add column claim_id uuid;
create index pi_reports_queued on or_private.pi_reports(window_start) where state='queued';

-- An active purpose, current notice and most recent positive decision are
-- all necessary. Never treat a stale grant as consent to a new purpose.
create function or_private.pi_grants(p_code text)
returns table(subject uuid,since timestamptz)
language sql stable security definer set search_path='' as $$
  with latest as (
    select distinct on (c.profile_id) c.profile_id,c.decision,c.recorded_at,c.notice_version_id
    from public.purpose_consents c where c.purpose=p_code
    order by c.profile_id,c.recorded_at desc,c.id desc
  )
  select l.profile_id,l.recorded_at from latest l
  where l.decision='granted'
    and exists(select from or_private.processing_purposes p where p.code=p_code and p.active and p.category='optional')
    and l.notice_version_id=(select (or_private.published_content('purpose_notice',p_code)->>'id')::uuid)
$$;
revoke all on function or_private.pi_grants(text) from public,anon,authenticated,service_role;

-- Calendar-month windows are fixed in Israel time. Count people once
-- across relationships, use the first non-reversed receipt, and match
-- task completions only to the same task after the start.
create or replace function or_private.pi_metric_counts(p_start date,p_end date)
returns table(metric_id text,eligible_distinct bigint,numerator bigint,denominator bigint)
language sql stable security definer set search_path='' as $$
  with research as materialized (
    select g.subject,g.since,p.created_at from or_private.pi_grants('product_research') g
    join public.profiles p on p.id=g.subject and p.role='trainee'
    where g.since < (p_end::timestamp at time zone 'Asia/Jerusalem')
  ), cohort as (
    select subject,since from research
    where created_at >= (p_start::timestamp at time zone 'Asia/Jerusalem')
      and created_at < (p_end::timestamp at time zone 'Asia/Jerusalem')
  ), payers as (
    select r.trainee_id subject,p.id,p.received_on from public.payment_records p
    join public.coach_trainees r on r.id=p.relationship_id join research g on g.subject=r.trainee_id
    where p.reversed_at is null and p.received_on>=p_start and p.received_on<p_end
      and p.received_on>=(g.since at time zone 'Asia/Jerusalem')::date
  ), converted as (
    select distinct c.subject from cohort c join payers p using(subject)
    where not exists(select from public.coach_trainees r join public.payment_records prior on prior.relationship_id=r.id
      where r.trainee_id=c.subject and prior.reversed_at is null and prior.received_on<p_start)
  ), refunded as (
    select distinct p.subject from payers p join public.payment_refunds f on f.payment_id=p.id
    where f.reversed_at is null and f.refunded_on>=p.received_on and f.refunded_on<p_end
  ), ending as (
    select g.subject,m.relationship_id,m.id,(m.starts_on+make_interval(months=>m.initial_months))::date term_end
    from public.memberships m join public.coach_trainees r on r.id=m.relationship_id join research g on g.subject=r.trainee_id
    where m.status<>'changed' and (m.starts_on+make_interval(months=>m.initial_months))::date
       >= greatest(p_start,(g.since at time zone 'Asia/Jerusalem')::date)
      and (m.starts_on+make_interval(months=>m.initial_months))::date<p_end
  ), renewed as (
    select distinct e.subject from ending e
    where exists(select from public.membership_events v where v.membership_id=e.id and v.kind='renewed'
      and v.occurred_at<(p_end::timestamp at time zone 'Asia/Jerusalem'))
      or exists(select from public.memberships n where n.relationship_id=e.relationship_id and n.id<>e.id
        and n.starts_on>=e.term_end and n.starts_on<p_end and n.status<>'changed')
  ), tasks as (
    select e.subject_id,e.props->>'task_code' task_code,
      min(e.recorded_at) filter(where e.event_type='task_started') started,
      max(e.recorded_at) filter(where e.event_type='task_completed') completed
    from or_private.pi_events e join research g on g.subject=e.subject_id
    join or_private.pi_grants('local_measurement') l on l.subject=e.subject_id
    where e.event_type in ('task_started','task_completed') and e.props ? 'task_code'
      and e.recorded_at>=greatest(p_start::timestamp at time zone 'Asia/Jerusalem',g.since,l.since)
      and e.recorded_at<(p_end::timestamp at time zone 'Asia/Jerusalem')
      and exists(select from or_private.pi_settings where local_measurement_enabled and measurement_approved_at<=now())
    group by e.subject_id,e.props->>'task_code'
  ), counts as (
    select (select count(*) from cohort) accounts,(select count(*) from converted) paid,
      (select count(distinct subject) from payers) paying,(select count(*) from refunded) refunds,
      (select count(distinct subject) from ending) terms,(select count(*) from renewed) renewals,
      (select count(distinct subject_id) from tasks where started is not null) starts,
      (select count(distinct subject_id) from tasks where completed>started) successes
  )
  select v.metric,v.total,v.n,v.total from counts c cross join lateral (values
    ('paid_conversion',c.accounts,c.paid),('renewal_rate',c.terms,c.renewals),
    ('churn_rate',c.terms,c.terms-c.renewals),('refund_rate',c.paying,c.refunds),
    ('task_success',c.starts,c.successes)) v(metric,total,n)
$$;
create or replace function or_private.pi_build_report(p_window_start date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s or_private.pi_settings;
  composed jsonb;
  w_end date;
  r or_private.pi_reports;
begin
  select * into s from or_private.pi_settings for update;
  if not found or not s.research_export_enabled or s.export_approved_at is null or s.export_approved_at>now() or s.installation_code is null or cardinality(s.approved_metrics)=0 then
    raise exception using errcode = '55000', message = 'export_disabled';
  end if;
  composed := or_private.pi_compose(p_window_start);
  w_end := (p_window_start + interval '1 month')::date;
  select * into r from or_private.pi_reports where window_start = p_window_start and window_end = w_end;
  if found then return jsonb_build_object('id', r.id, 'state', r.state, 'body', r.body, 'suppressed', r.suppressed); end if;
  if exists (select 1 from or_private.pi_reports x where x.window_start < w_end and p_window_start < x.window_end) then
    raise exception using errcode = '23505', message = 'overlapping_window';
  end if;
  insert into or_private.pi_reports(window_start, window_end, body, suppressed, state)
    values (p_window_start, w_end, composed->'body', composed->'suppressed',
      case when jsonb_array_length(composed->'body'->'rows') = 0 then 'suppressed' else 'queued' end)
    returning * into r;
  return jsonb_build_object('id', r.id, 'state', r.state, 'body', r.body, 'suppressed', r.suppressed);
end;
$$;

-- Owner request stays on the authenticated connection. Require fresh MFA
-- in this transaction, including for a retry. Never mutate a sealed body.
create function or_private.pi_owner_build(p_start date)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  perform or_private.require_owner(true);
  result:=or_private.pi_build_report(p_start);
  if result->>'state'='failed' then
    if result->'body' is distinct from or_private.pi_compose(p_start)->'body' then
      raise exception using errcode='PT409',message='research_window_changed';
    end if;
    update or_private.pi_reports set state='queued',attempts=0,claimed_until=null,claim_id=null
      where id=(result->>'id')::uuid and state='failed';
    result:=jsonb_set(result,'{state}','"queued"');
    perform or_private.audit_details(auth.uid(),'pi_retry',null,jsonb_build_object('window',p_start));
  end if;
  return result;
end;
$$;
revoke all on function or_private.pi_owner_build(date) from public,anon;
grant execute on function or_private.pi_owner_build(date) to authenticated;

-- No membership list is stored with a report. Conservatively revoke every
-- pending window on withdrawal. Serializing with builders closes the race
-- between reading consent and inserting a new queue row.
create function or_private.pi_withdraw()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform 1 from or_private.pi_settings for update;
  update or_private.pi_reports set state='cancelled',claim_id=null,claimed_until=null
    where state='queued';
  return new;
end;
$$;
revoke all on function or_private.pi_withdraw() from public,anon,authenticated,service_role;
create trigger pi_withdrawal after insert on public.purpose_consents for each row
 when (new.purpose in ('product_research','local_measurement') and new.decision='withdrawn')
 execute function or_private.pi_withdraw();

-- Require current approval, active export controls and exact recomposition
-- before handing any previously stored body to the adapter.
create function or_private.pi_sendable(r or_private.pi_reports)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from or_private.pi_settings s where s.research_export_enabled
    and s.export_approved_at<=now() and s.installation_code=r.body->>'installation_code'
    and s.release_group=r.body->>'release_group' and r.state='queued'
    and jsonb_array_length(r.body->'rows')>0
    and r.body=or_private.pi_compose(r.window_start)->'body')
$$;
revoke all on function or_private.pi_sendable(or_private.pi_reports) from public,anon,authenticated,service_role;

create or replace function or_private.pi_next_report()
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  r or_private.pi_reports;
  s or_private.pi_settings;
begin
  select * into s from or_private.pi_settings where research_export_enabled and export_approved_at<=now() for share;
  if not found then return null; end if;
  select * into r from or_private.pi_reports where state='queued'
    and (claimed_until is null or claimed_until<clock_timestamp())
    order by window_start limit 1 for update skip locked;
  if not found then return null; end if;
  if not or_private.pi_sendable(r) then
    update or_private.pi_reports set state='cancelled',claim_id=null,claimed_until=null where id=r.id;
    return null;
  end if;
  update or_private.pi_reports set claim_id=gen_random_uuid(),claimed_until=clock_timestamp()+interval '2 minutes'
    where id=r.id returning * into r;
  return jsonb_build_object('id',r.id,'claim_id',r.claim_id,'body',r.body,
    'installation_code',s.installation_code,'k',s.k_threshold,'metrics',s.approved_metrics);
end;
$$;

create function public.pi_confirm_claim_v1(p_id uuid,p_claim uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare r or_private.pi_reports;
begin
  perform 1 from or_private.pi_settings for share;
  select * into r from or_private.pi_reports where id=p_id and state='queued' and claim_id=p_claim
    and claimed_until>clock_timestamp() for update;
  if not found then return false; end if;
  if not or_private.pi_sendable(r) then
    update or_private.pi_reports set state='cancelled',claim_id=null,claimed_until=null where id=r.id;
    return false;
  end if;
  return true;
end;
$$;

create function public.pi_record_delivery_v2(p_id uuid,p_claim uuid,p_status integer,p_code text)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  ack boolean:=coalesce((p_status=200 and p_code='duplicate') or (p_status=201 and p_code='accepted'),false);
  safe_code text:=case when p_code in ('duplicate','accepted','network_error','invalid_ack','invalid_report',
    'adapter_not_configured','body_limit','conflict','overlapping_window','not_enabled','invalid_signature',
    'invalid_report_schema','rejected','http_error') then p_code else 'unknown' end;
begin
  update or_private.pi_reports set attempts=attempts+1,receiver_code=safe_code,
    state=case when ack then 'sent' when p_status in (409,422,403) or attempts+1>=10 then 'failed' else 'queued' end,
    claimed_until=null,claim_id=null,sent_at=case when ack then clock_timestamp() else null end
    where id=p_id and state='queued' and claim_id=p_claim and claimed_until>clock_timestamp();
  if not found then return false; end if;
  insert into or_private.audit_events(action,subject_id,details)
    values('pi_export_attempt',p_id,jsonb_build_object('status',p_status,'code',safe_code));
  return true;
end;
$$;
revoke all on function public.pi_record_delivery_v1(uuid,integer,text),or_private.pi_record_delivery(uuid,integer,text)
 from public,anon,authenticated,service_role;
revoke all on function public.pi_confirm_claim_v1(uuid,uuid),public.pi_record_delivery_v2(uuid,uuid,integer,text)
 from public,anon,authenticated;
grant execute on function public.pi_confirm_claim_v1(uuid,uuid),public.pi_record_delivery_v2(uuid,uuid,integer,text)
 to service_role;

create or replace function or_private.pi_controls()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s or_private.pi_settings;
begin
  perform or_private.require_owner(false);
  select * into strict s from or_private.pi_settings;
  return jsonb_build_object(
    'local_measurement_enabled',s.local_measurement_enabled,
    'measurement_approved',coalesce(s.measurement_approved_at<=now(),false),
    'research_export_enabled',s.research_export_enabled,
    'export_approved',coalesce(s.export_approved_at<=now() and s.installation_code is not null and cardinality(s.approved_metrics)>0,false),
    'installation_code',s.installation_code,'release_group',s.release_group,
    'k_threshold',s.k_threshold,'approved_metrics',s.approved_metrics,
    'consent_coverage',jsonb_build_object(
      'local_measurement',(select count(*) from or_private.pi_grants('local_measurement')),
      'product_research',(select count(*) from or_private.pi_grants('product_research'))),
    'queue',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',r.id,'window_start',r.window_start,'window_end',r.window_end,
      'state',r.state,'rows',jsonb_array_length(r.body->'rows'),'suppressed',r.suppressed,
      'attempts',r.attempts,'sent_at',r.sent_at,'receiver_code',r.receiver_code
    ) order by r.window_start desc),'[]'::jsonb)
    from (select * from or_private.pi_reports order by window_start desc limit 24) r));
end;
$$;

create or replace function or_private.set_pi_controls(p_local_measurement boolean, p_research_export boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s or_private.pi_settings;
begin
  perform or_private.require_owner(true);
  select * into s from or_private.pi_settings for update;
  if coalesce(p_local_measurement, false) and (s.measurement_approved_at is null or s.measurement_approved_at>now()) then
    raise exception using errcode = '22023', message = 'measurement_not_approved';
  end if;
  if coalesce(p_research_export, false) and (s.export_approved_at is null or s.export_approved_at>now() or s.installation_code is null
      or cardinality(s.approved_metrics) = 0) then
    raise exception using errcode = '22023', message = 'export_not_approved';
  end if;
  update or_private.pi_settings set local_measurement_enabled = coalesce(p_local_measurement, local_measurement_enabled),
    research_export_enabled = coalesce(p_research_export, research_export_enabled), updated_at = now();
  if p_research_export is false then
    update or_private.pi_reports set state = 'cancelled',claim_id=null,claimed_until=null where state = 'queued';
  end if;
  perform or_private.audit_details(auth.uid(), 'pi_controls_changed', null, jsonb_build_object(
    'local_measurement', p_local_measurement, 'research_export', p_research_export));
  return or_private.pi_controls();
end;
$$;
