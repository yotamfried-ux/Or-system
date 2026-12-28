-- B06–B08 reports, B11/B12 customers, B13–B15 export jobs.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
select plan(140);
create temp table base as select
  (select count(*) from public.coach_trainees) as rel,
  (select count(*) from public.coach_trainees r where not exists (select 1 from public.memberships m where m.relationship_id = r.id) and r.active) as onboarding,
  (select count(*) from public.coach_trainees r where not r.active) as ended;
grant select on base to authenticated;

insert into auth.users(id,email,email_confirmed_at) values
 ('91000000-0000-4000-8000-000000000001','owner@example.test',now()),
 ('91000000-0000-4000-8000-000000000002','coach2@example.test',now()),
 ('91000000-0000-4000-8000-000000000003','t1@example.test',now()),
 ('91000000-0000-4000-8000-000000000004','t2@example.test',now()),
 ('91000000-0000-4000-8000-000000000005','t3@example.test',now()),
 ('91000000-0000-4000-8000-000000000006','t4@example.test',now());
update public.profiles set role='coach' where id in ('91000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000002');
insert into auth.sessions(id,user_id,aal) values
 ('92000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000001','aal2'),
 ('92000000-0000-4000-8000-000000000002','91000000-0000-4000-8000-000000000002','aal2'),
 ('92000000-0000-4000-8000-000000000003','91000000-0000-4000-8000-000000000003','aal1'),
 ('92000000-0000-4000-8000-000000000011','91000000-0000-4000-8000-000000000001','aal1');
insert into or_private.owner_grants(profile_id) values ('91000000-0000-4000-8000-000000000001');
insert into public.coach_trainees(id,coach_id,trainee_id,active,closed_at) values
 ('93000000-0000-4000-8000-000000000003','91000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000003',true,null),
 ('93000000-0000-4000-8000-000000000004','91000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000004',true,null),
 ('93000000-0000-4000-8000-000000000005','91000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000005',false,now()),
 ('93000000-0000-4000-8000-000000000006','91000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000006',true,null);
insert into public.onboarding(relationship_id,full_name,email,phone,motivation) values
 ('93000000-0000-4000-8000-000000000003','נועה כהן','noa@example.test','050-123-4567','private motivation text'),
 ('93000000-0000-4000-8000-000000000004','=HYPERLINK("x")','t2@example.test','052-000-0000',null),
 ('93000000-0000-4000-8000-000000000005','דנה לוי',null,null,null),
 ('93000000-0000-4000-8000-000000000006','Avi O''Brien',null,null,null);
insert into public.plans(id,code,tier,title) values ('94000000-0000-4000-8000-000000000001','personal-3m','personal','אישי');
insert into public.plan_versions(id,plan_id,version,state,price_minor,currency,contract_months,session_count,effective_from,change_reason,published_at)
 values ('94000000-0000-4000-8000-000000000002','94000000-0000-4000-8000-000000000001',1,'published',120000,'ILS',3,12,or_private.today()-60,'seed',now());
insert into public.memberships(id,relationship_id,tier,starts_on,ends_on,initial_months,remaining_sessions,initial_sessions,plan_version_id,price_minor,currency) values
 ('95000000-0000-4000-8000-000000000003','93000000-0000-4000-8000-000000000003','personal',or_private.today()-10,or_private.today()+5,3,1,12,'94000000-0000-4000-8000-000000000002',120000,'ILS'),
 ('95000000-0000-4000-8000-000000000004','93000000-0000-4000-8000-000000000004','basic',or_private.today()-30,or_private.today()+60,3,null,null,null,null,null),
 ('95000000-0000-4000-8000-000000000005','93000000-0000-4000-8000-000000000005','basic',or_private.today()-120,or_private.today()-20,3,null,null,null,null,null);
update public.memberships set status='expired' where id='95000000-0000-4000-8000-000000000005';
insert into public.membership_freezes(id,membership_id,starts_on,ends_on) values
 (gen_random_uuid(),'95000000-0000-4000-8000-000000000004',or_private.today()-1,or_private.today()+7);
insert into public.payment_records(id,relationship_id,membership_id,amount_minor,currency,method,received_on,recorded_by,request) values
 ('96000000-0000-4000-8000-000000000001','93000000-0000-4000-8000-000000000003','95000000-0000-4000-8000-000000000003',50000,'ILS','cash',or_private.today()-5,'91000000-0000-4000-8000-000000000001','{}'),
 ('96000000-0000-4000-8000-000000000002','93000000-0000-4000-8000-000000000003','95000000-0000-4000-8000-000000000003',30000,'ILS','cash',or_private.today()-4,'91000000-0000-4000-8000-000000000001','{}');
insert into public.payment_refunds(id,payment_id,amount_minor,refunded_on,reason,recorded_by,request) values
 ('97000000-0000-4000-8000-000000000001','96000000-0000-4000-8000-000000000002',10000,or_private.today()-3,'partial','91000000-0000-4000-8000-000000000001','{}');

create function pg_temp.actor(p_user text, p_session text, p_aal text) returns void language sql as $$
  select set_config('request.jwt.claims',jsonb_build_object('sub',p_user,'session_id',p_session,'aal',p_aal,
    'amr',jsonb_build_array(jsonb_build_object('method','totp','timestamp',extract(epoch from now())::bigint)))::text,true);
$$;
grant execute on function pg_temp.actor(text,text,text) to authenticated;
create function pg_temp.d(p integer) returns date language sql as $$ select timezone('Asia/Jerusalem',now())::date + p $$;
grant execute on function pg_temp.d(integer) to authenticated;
create temp table t(k text primary key, v jsonb);
grant all on t to authenticated, service_role;

set local role authenticated;
-- ------------------------------------------------------------ authorization
do $$ begin perform pg_temp.actor('91000000-0000-4000-8000-000000000002','92000000-0000-4000-8000-000000000002','aal2'); end $$;
select throws_ok($$select owner_customers_v1()$$,'42501','owner_required','non-owner coach cannot list customers');
select throws_ok($$select financial_report_v1(pg_temp.d(-30),pg_temp.d(0))$$,'42501','owner_required','non-owner coach cannot read finances');
do $$ begin perform pg_temp.actor('91000000-0000-4000-8000-000000000003','92000000-0000-4000-8000-000000000003','aal1'); end $$;
select throws_ok($$select business_report_v1(pg_temp.d(-30),pg_temp.d(0))$$,'42501','owner_required','trainee cannot read reports');
select throws_ok($$select owner_customer_detail_v1('93000000-0000-4000-8000-000000000003')$$,'42501','owner_required','trainee cannot read customer detail');

-- Roster composition, inherited cadence, rescheduling and reminder delivery.
select throws_ok($$select or_private.cadence_version('94000000-0000-4000-8000-000000000001',null,0,7,30)$$,
  '42501','owner_required','trainee cannot configure plan cadence');
select throws_ok($$select or_private.cadence_version(null,'93000000-0000-4000-8000-000000000003',0,7,30)$$,
  '42501','coach_required','trainee cannot configure a coach override');
do $$ begin perform pg_temp.actor('91000000-0000-4000-8000-000000000001','92000000-0000-4000-8000-000000000011','aal1'); end $$;
-- Empty search takes the general path and must agree with the name index
-- for flags, out-of-range pages, stable ordering and contact projection.
select is(or_private.roster_page(jsonb_build_object('quick',q),'name',n,2,true),
          or_private.roster_page(jsonb_build_object('quick',q,'query',''),'name',n,2,true),
          'roster parity '||q||' offset '||n)
  from unnest(array['all','inactive','attention','ending']) q cross join unnest(array[0,1000]) n;
select is(public.owner_customers_v1(jsonb_build_object('quick',q),'name',n,2),
          public.owner_customers_v1(jsonb_build_object('quick',q,'query',''),'name',n,2),
          'owner contact projection parity '||q||' offset '||n)
  from unnest(array['all','inactive','attention','ending']) q cross join unnest(array[0,1000]) n;
select ok(not has_function_privilege('authenticated','or_private.roster_by_name(uuid,text,int,int,boolean)','execute'),
          'raw key window cannot be called by authenticated clients');
select is((or_private.roster_page('{"quick":"ending","tier":"personal","status":"active","expiring_within_days":7}','expiry',1000,25,true)->>'offset')::int,0,'clamp filtered page');
select is((or_private.roster_page('{"quick":"ending","tier":"personal","status":"active","expiring_within_days":7}','expiry',1000,25,true)->>'total')::int,1,'intersection of roster filters');
select is((or_private.roster_page('{"quick":"inactive","status":"active"}','name',0,25,true)->>'total')::int,0,'contradictory filters have no rows');
select is((or_private.roster_page(jsonb_build_object('tier',w),'name',0,1,true)->>'total')::int,
          (or_private.roster_page(jsonb_build_object('tier',a),'name',0,1,true)->>'total')::int+(or_private.roster_page(jsonb_build_object('tier',b),'name',0,1,true)->>'total')::int,
          w||' holds both of its plans and nothing else')
from (values ('frontal','personal','group'),('online','basic','premium')) x(w,a,b);
select cmp_ok((or_private.roster_page('{"tier":"frontal"}','name',0,1,true)->>'total')::int,'>',0,'somebody trains face to face');
select is((or_private.my_measurements('93000000-0000-4000-8000-000000000003')->0->>'days')::int,7,'weekly default');
select is((or_private.my_measurements('93000000-0000-4000-8000-000000000003')->1->>'days')::int,30,'monthly default');
select is(or_private.my_measurements('93000000-0000-4000-8000-000000000004'),'[]'::jsonb,'freeze suppresses both slots');
select lives_ok($$select or_private.cadence_version('94000000-0000-4000-8000-000000000001',null,0,14,45)$$,'plan version');
select lives_ok($$select or_private.cadence_version(null,'93000000-0000-4000-8000-000000000003',0,5,null)$$,'personal override');
select throws_ok($$select or_private.cadence_version(null,'93000000-0000-4000-8000-000000000003',0,9,7)$$,
  '40001','stale_revision','stale override rejected');
select throws_ok($$select or_private.cadence_version(null,'93000000-0000-4000-8000-000000000003',1,0,7)$$,
  '23514',null,'zero cadence rejected');
reset role;
-- If another synthetic acceptance test already published non-default hours,
-- install the test window as a new version only within this rollback.
insert into public.business_setting_versions(id,category,version,state,settings,effective_from,change_reason,published_at)
  select gen_random_uuid(),'notifications',max(version)+1,'published',
    '{"quiet_hours":{"start":"22:00","end":"08:00"}}',now(),'test clock',now()
    from public.business_setting_versions where category='notifications' having count(*)>0;
create function pg_temp.schedule_at(p_t time) returns timestamptz language sql as $$
 select (or_private.today()+1+p_t) at time zone 'Asia/Jerusalem'
$$;
select is((select days from or_private.measurement_schedule(pg_temp.schedule_at('10:00'),'93000000-0000-4000-8000-000000000003') where kind='weight'),5,'personal wins');
select is((select days from or_private.measurement_schedule(pg_temp.schedule_at('10:00'),'93000000-0000-4000-8000-000000000003') where kind='circumferences'),45,'plan inherited');
select is(or_private.measurement_quiet('2027-03-25 05:59Z'),true,'winter offset before start');
select is(or_private.measurement_quiet('2027-03-25 06:00Z'),false,'winter opening');
select is(or_private.measurement_quiet('2027-03-26 05:00Z'),false,'spring forward preserves Israel opening');
select is(or_private.measurement_quiet('2027-10-30 19:00Z'),true,'summer closing');
select is(or_private.measurement_quiet('2027-10-31 05:59Z'),true,'fall back preserves quiet hours');
select is(or_private.measurement_quiet('2027-10-31 06:00Z'),false,'fall back opening');
select ok(not has_table_privilege('authenticated','or_private.measurement_cursor','select'),'worker position stays private');
select is(or_private.deliver_measurements(pg_temp.schedule_at('07:59')),0,'quiet hours local morning');
select is(or_private.deliver_measurements(pg_temp.schedule_at('08:00')),3,'three due notices delivered: weight, circumferences and photos');
select is(or_private.deliver_measurements(pg_temp.schedule_at('08:01')),0,'repeated job creates no duplicate');
insert into public.progress_metrics(relationship_id,measured_on,weight_kg) values('93000000-0000-4000-8000-000000000003',or_private.today(),70);
select is((select due_on from or_private.measurement_schedule(pg_temp.schedule_at('10:00'),'93000000-0000-4000-8000-000000000003') where kind='weight'),or_private.today()+5,'entry reschedules weight');
select is((select count(*) from or_private.measurement_schedule(now()+interval '120 days',null)),0::bigint,'expired memberships do not notify');
set local role authenticated;

-- ------------------------------------------------------------ B11/B12
do $$ begin perform pg_temp.actor('91000000-0000-4000-8000-000000000001','92000000-0000-4000-8000-000000000011','aal1'); end $$;
select is((owner_customers_v1()->>'total')::int,(select rel::int+4 from base),'owner sees every customer including closed relationships');
select is((owner_customers_v1('{"status":"active"}')->>'total')::int,1,'active filter');
select is((owner_customers_v1('{"status":"frozen"}')->>'total')::int,1,'frozen filter');
select is((owner_customers_v1('{"status":"ended"}')->>'total')::int,(select ended::int+1 from base),'ended filter (closed relationship)');
select is((owner_customers_v1('{"status":"onboarding"}')->>'total')::int,(select onboarding::int+1 from base),'onboarding filter');
select is((owner_customers_v1('{"query":"נועה"}')->'rows'->0->>'name'),'נועה כהן','Hebrew name search');
select is((owner_customers_v1('{"query":"0501234567"}')->>'total')::int,1,'phone digits search ignores formatting');
select is((owner_customers_v1('{"query":"%"}')->>'total')::int,0,'LIKE wildcards are literal');
select is((owner_customers_v1('{"expiring_within_days":7}')->>'total')::int,1,'expiry window filter');
select throws_ok($$select owner_customers_v1('{"status":"vip"}')$$,'22023','invalid_filter','unknown status rejected');
select throws_ok($$select owner_customers_v1('{}','name',0,500)$$,'22023','invalid_page','page size bounded');
select is(jsonb_array_length(owner_customers_v1('{}','name',100001,25)->'rows'),0,
  'an offset beyond 100000 returns the true empty page instead of blocking late accounts');
select is(owner_customers_v1('{}','name',0,1),owner_customers_v1('{"query":""}','name',0,1),
  'single contact has identical fields and totals without loading all flags');
select is(jsonb_array_length(owner_customers_v1('{}','name',2,2)->'rows'),2,'second page');
select is(jsonb_array_length(owner_customers_v1('{}','name',(select rel::int+4 from base),2)->'rows'),0,'page beyond end is empty');
select is((owner_customers_v1('{}','name',0,4)->'rows'->0->>'name'),'=HYPERLINK("x")','stable ordering by name');
select ok(not (owner_customers_v1()->'rows'->0 ? 'motivation'),'no onboarding free text in list');
insert into t select 'detail', owner_customer_detail_v1('93000000-0000-4000-8000-000000000003');
select is((select (v->'balances'->0->>'outstanding_minor')::bigint from t where k='detail'),50000::bigint,'outstanding = price - (paid - refunded)');
select ok((select not (v ? 'answers') and not (v ? 'motivation') from t where k='detail'),'detail excludes health and free text');
select lives_ok($$select owner_customer_detail_v1('93000000-0000-4000-8000-000000000005')$$,'closed relationship detail available to owner');

-- ------------------------------------------------------------ B06
select is((membership_dashboard_v1(7,2)->'counts'->>'expiring')::int,1,'expiring within 7 days');
select is((membership_dashboard_v1(7,2)->'counts'->>'low_balance')::int,1,'low session balance');

-- ------------------------------------------------------------ B07
select throws_ok($$select business_report_v1(pg_temp.d(-400),pg_temp.d(0))$$,'22023','invalid_period','period bounded to a year');
select throws_ok($$select business_report_v1(pg_temp.d(0),pg_temp.d(-1))$$,'22023','invalid_period','reversed period rejected');
insert into t select 'rep', business_report_v1(pg_temp.d(-30),pg_temp.d(0),null,true);
select is((select (v->'current'->'packages'->>'sold')::int from t where k='rep'),2,'packages sold in period');
select is((select (v->'current'->'customers'->>'active')::int from t where k='rep'),3,'active customers in period');
select ok((select v->'previous' is not null from t where k='rep'),'comparison period returned');
select is((select v->'current'->'group_utilization'->>'status' from t where k='rep'),'unknown_capacity','utilization unknown without capacity, not zero');

-- ------------------------------------------------------------ B08
insert into t select 'fin', financial_report_v1(pg_temp.d(-30),pg_temp.d(0));
select is((select (v->'by_currency'->'ILS'->>'received_gross_minor')::bigint from t where k='fin'),80000::bigint,'gross received');
select is((select (v->'by_currency'->'ILS'->>'refunded_minor')::bigint from t where k='fin'),10000::bigint,'refunds');
select is((select (v->'by_currency'->'ILS'->>'net_received_minor')::bigint from t where k='fin'),70000::bigint,'net received before costs');
select is((select (v->'by_currency'->'ILS'->>'outstanding_active_minor')::bigint from t where k='fin'),50000::bigint,'outstanding on active contracts as of period end');
select is((select (v->'unknown'->>'memberships_without_price')::int from t where k='fin'),2,'memberships without a price are reported as unknown, not zero');

-- ------------------------------------------------------------ B13–B15
-- Owner decision 2026-12-03 (migration 20261203000000): exports no longer need TOTP step-up. An aal1 owner session now
-- passes authorization and reaches scope validation (owner-only is still enforced, see the non-owner check below).
select throws_ok($$select request_export_v1(gen_random_uuid(),'customers','{}',array['name','email'])$$,'22023','invalid_export_scope','export without step-up reaches scope validation (no step_up_required)');
do $$ begin perform pg_temp.actor('91000000-0000-4000-8000-000000000001','92000000-0000-4000-8000-000000000001','aal2'); end $$;
select throws_ok($$select request_export_v1(gen_random_uuid(),'customers','{}',array['name','email'])$$,'22023','invalid_export_scope','contact columns are not exportable');
select throws_ok($$select request_export_v1(gen_random_uuid(),'customers','{"health":true}',array['name'])$$,'22023','invalid_export_scope','unknown filter rejected');
select lives_ok($$select request_export_v1('98000000-0000-4000-8000-000000000001','customers','{"status":"active"}',array['name','plan','status','ends_on','remaining_sessions'])$$,'owner requests a customer export');
reset role;
set local role service_role;
insert into t select 'payload', export_payload_v1('98000000-0000-4000-8000-000000000001');
select ok((select not (v->'rows'->0 ? 'email') and not (v->'rows'->0 ? 'phone') and jsonb_array_length(v->'rows') = 1 from t where k='payload'),'payload has the filtered rows without contact data');
insert into t select 'ready', complete_export_v1('98000000-0000-4000-8000-000000000001', encode(convert_to('PK fake workbook bytes......','UTF8'),'base64'), 1);
reset role;
set local role authenticated;
do $$ begin perform pg_temp.actor('91000000-0000-4000-8000-000000000001','92000000-0000-4000-8000-000000000001','aal2'); end $$;
select throws_ok($$select claim_export_v1('98000000-0000-4000-8000-000000000001',repeat('a',64))$$,'42501','export_unavailable','wrong download token rejected');
select is((claim_export_v1('98000000-0000-4000-8000-000000000001',(select v->>'download_token' from t where k='ready'))->>'state'),'downloaded','owner downloads once with the token');
select ok((claim_export_v1('98000000-0000-4000-8000-000000000001',(select v->>'download_token' from t where k='ready'))->'file_base64') is null,'second claim returns no file');
reset role;
select is((select count(*) from or_private.export_jobs where file is not null),0::bigint,'temporary file deleted after download');
select is((select count(*) from or_private.audit_events where subject_id='98000000-0000-4000-8000-000000000001' and action in ('export_requested','export_ready','export_downloaded')),3::bigint,'export lifecycle audited without content');

-- ------------------------------------------------ review round 3 follow-ups
-- Reproducibility: a reversal after the period end does not rewrite that period.
update public.payment_records set reversed_at=now(), reversed_by='91000000-0000-4000-8000-000000000001', reversal_reason='typo'
  where id='96000000-0000-4000-8000-000000000001';
select is((or_private.financial_report_internal(or_private.today()-30, or_private.today()-1, null)->'by_currency'->'ILS'->>'received_gross_minor')::bigint,
  80000::bigint,'closed period unchanged by a later reversal');
select is((or_private.financial_report_internal(or_private.today()-30, or_private.today(), null)->'by_currency'->'ILS'->>'received_gross_minor')::bigint,
  30000::bigint,'period including the reversal excludes it');
-- Ended contracts are reported separately from active receivables.
insert into public.memberships(id,relationship_id,tier,starts_on,ends_on,initial_months,status,price_minor,currency,plan_version_id) values
 ('95000000-0000-4000-8000-000000000006','93000000-0000-4000-8000-000000000005','personal',or_private.today()-100,or_private.today()-10,3,'expired',20000,'ILS','94000000-0000-4000-8000-000000000002');
update public.membership_charges set owed_at=clock_timestamp() where membership_id='95000000-0000-4000-8000-000000000006'; -- confirmed as unpaid
select is((or_private.financial_report_internal(or_private.today()-30, or_private.today(), null)->'by_currency'->'ILS'->>'outstanding_ended_minor')::bigint,
  20000::bigint,'ended contract balance is not mixed with active receivables');
-- Renewed terms without a recorded price are unknown, not credit.
insert into public.membership_events(membership_id,relationship_id,kind) values
 ('95000000-0000-4000-8000-000000000003','93000000-0000-4000-8000-000000000003','renewed');
select is((select count(*) from or_private.membership_balances_internal(or_private.today()) b
  where b.membership_id='95000000-0000-4000-8000-000000000003' and b.balance_status='unknown_renewal_price' and b.outstanding_minor is null),1::bigint,
  'renewed membership balance is reported as unknown');
-- Service-only export functions are not callable by clients.
set local role authenticated;
do $$ begin perform pg_temp.actor('91000000-0000-4000-8000-000000000001','92000000-0000-4000-8000-000000000001','aal2'); end $$;
select throws_ok($$select export_payload_v1('98000000-0000-4000-8000-000000000001')$$,'42501',null,'owner cannot read raw export payloads');
select throws_ok($$select complete_export_v1('98000000-0000-4000-8000-000000000001','UEs=',1)$$,'42501',null,'owner cannot complete exports');
select throws_ok($$select purge_exports_v1()$$,'42501',null,'clients cannot purge exports');
select throws_ok($$select request_export_v1(gen_random_uuid(),'financial',jsonb_build_object('from',pg_temp.d(-30),'to',pg_temp.d(0),'tier','gold'),array['summary'])$$,
  '22023','invalid_export_scope','invalid financial tier rejected at request');
select lives_ok($$select request_export_v1('98000000-0000-4000-8000-000000000002','financial',jsonb_build_object('from',pg_temp.d(-30),'to',pg_temp.d(0)),array['summary','outstanding'])$$,
  'financial export request');
select lives_ok($$select request_export_v1('98000000-0000-4000-8000-000000000003','customers','{"query":"0501234567"}',array['name'])$$,'search export request');
reset role;
select is((select (export_payload_v1('98000000-0000-4000-8000-000000000002')->'report') - 'generated_at'),
  or_private.financial_report_internal(or_private.today()-30, or_private.today(), null),'export payload equals the screen definition exactly');
select ok((select bool_and(details::text not like '%0501234567%') from or_private.audit_events where action like 'export_%'),'audit details carry keys, never filter values');
-- Another owner cannot see or claim this owner's jobs.
insert into or_private.owner_grants(profile_id) values ('91000000-0000-4000-8000-000000000002');
set local role authenticated;
do $$ begin perform pg_temp.actor('91000000-0000-4000-8000-000000000002','92000000-0000-4000-8000-000000000002','aal2'); end $$;
select throws_ok($$select export_status_v1('98000000-0000-4000-8000-000000000002')$$,'42501','export_unavailable','other owner cannot read job status');
select throws_ok($$select request_export_v1('98000000-0000-4000-8000-000000000002','financial',jsonb_build_object('from',pg_temp.d(-30),'to',pg_temp.d(0)),array['summary','outstanding'])$$,
  '42501','export_unavailable','other owner replaying a job id learns nothing');
reset role;
select public.fail_export_v1('98000000-0000-4000-8000-000000000003','generation_failed');
select is((select filters from or_private.export_jobs where id='98000000-0000-4000-8000-000000000003'),'{}'::jsonb,'search text scrubbed when a job finishes');
select is((select count(*) from or_private.audit_events where action='export_failed' and details->>'outcome'='generation_failed'),1::bigint,'failure outcome audited');

select is((or_private.financial_report_internal(or_private.today()-30, or_private.today()-1, null)->'by_plan'->0->>'plan_code'),'personal-3m','financial report broken down by plan');
set local role authenticated;
select pg_temp.actor('91000000-0000-4000-8000-000000000001','92000000-0000-4000-8000-000000000011','aal1');
select ok(not has_function_privilege('authenticated',fn,'execute')
          and not has_function_privilege('service_role',fn,'execute'),'no direct roster projection via '||fn)
from unnest(array['or_private.roster_candidates(jsonb,uuid,uuid[],date)',
                  'or_private.roster_window(jsonb,text,uuid,int,int,boolean)']) fn;
select is(public.owner_customers_count_v1(f),(public.owner_customers_v1(f,'expiry',1,1)->>'total')::bigint,
          'count shares contact scope '||f::text)
from unnest(array['{"quick":"inactive","plan_code":"personal-3m"}','{"quick":"ending","tier":"personal"}',
  '{"quick":"attention","status":"frozen"}','{"query":"050-123","expiring_within_days":7}',
  '{"status":"onboarding"}','{"query":"%"}']::jsonb[]) f;
select is(public.owner_customers_count_v1('{"quick":"inactive","plan_code":"personal-3m"}'),1::bigint,
          'closed membership keeps its own plan');
select throws_ok($$select public.owner_customers_count_v1('{"status":"unknown"}')$$,
          '22023','invalid_filter','count validates filter even when no records match');
select throws_ok($$select public.request_export_v1(gen_random_uuid(),'customers','{"expiring_within_days":367}',array['name'])$$,
          '22023','invalid_filter','request rejects bad filters without reading all customers');
select throws_ok($$select public.owner_customers_v1('{"tier":"vip"}','last_activity',0,5)$$,
          '22023','invalid_filter','unsupported tier on ordered contact pages');
select is((select jsonb_agg(x->>'relationship_id' order by pos)
             from jsonb_array_elements(or_private.roster_page('{"quick":"all","plan_code":"personal-3m"}',ordering,0,2,true)->'rows')
             with ordinality as r(x,pos)),
          (select jsonb_agg(x->>'relationship_id' order by pos)
             from jsonb_array_elements(public.owner_customers_v1('{"plan_code":"personal-3m"}',ordering,0,2)->'rows')
             with ordinality as r(x,pos)),
          'owner roster with plan filter and order '||ordering)
from unnest(array['name','expiry','remaining_sessions','last_activity']) ordering;
select is((owner_customers_v1('{"plan_code":"personal-3m"}')->>'total')::int,2,'customer list filters by plan (active and ended customers on that plan)');
select pg_temp.actor('91000000-0000-4000-8000-000000000003','92000000-0000-4000-8000-000000000003','aal1');
select throws_ok($$select or_private.edit_contact('93000000-0000-4000-8000-000000000003',0,'Blocked',null,null,null)$$,
 '42501','owner_required','trainee cannot use the owner contact path');
select throws_ok($$select or_private.customer_business_page('93000000-0000-4000-8000-000000000003',0,0)$$,
 '42501','owner_required','trainee cannot see owner payment details');
select pg_temp.actor('91000000-0000-4000-8000-000000000001','92000000-0000-4000-8000-000000000001','aal2');
select throws_ok($$select or_private.edit_contact('93000000-0000-4000-8000-000000000005',0,'Closed',null,null,null)$$,
 '42501','relationship_unavailable','closed relationship contact rejected');
select is(or_private.edit_contact('93000000-0000-4000-8000-000000000003',0,'Contact','contact@example.invalid','0500000000','City'),1,'owner contact revision advances');
select throws_ok($$select or_private.edit_contact('93000000-0000-4000-8000-000000000003',0,'Stale',null,null,null)$$,
 '40001','stale_revision','stale contact never overwrites current');
select is(jsonb_array_length(or_private.customer_business_page('93000000-0000-4000-8000-000000000003',0,0)->'payments'),2,'only target payments');
select is((select sum((j->>'refunded_minor')::int) from jsonb_array_elements(or_private.customer_business_page('93000000-0000-4000-8000-000000000003',0,0)->'payments') j),10000::bigint,'confirmed refunds projected');
reset role;
select is((select email from auth.users where id='91000000-0000-4000-8000-000000000003'),'t1@example.test','contact cannot change sign-in identity');
select is((select motivation from onboarding where relationship_id='93000000-0000-4000-8000-000000000003'),'private motivation text','other answers preserved');
select is((select count(*) from or_private.audit_events where action='customer_contact_changed' and subject_id='93000000-0000-4000-8000-000000000003' and details='{"revision":1}'),1::bigint,'single content-free audit');
update memberships set ends_on=or_private.today(),cancellation_requested_on=or_private.today()-5
  where id='95000000-0000-4000-8000-000000000003';
set local role authenticated;
select lives_ok($$select or_private.finish_membership('93000000-0000-4000-8000-000000000003','95000000-0000-4000-8000-000000000003','95000000-0000-4000-8000-000000000777',0,'approved end')$$,'owner records end at requested boundary');
select lives_ok($$select or_private.finish_membership('93000000-0000-4000-8000-000000000003','95000000-0000-4000-8000-000000000003','95000000-0000-4000-8000-000000000777',0,'approved end')$$,'same cancellation receipt can replay');
reset role;
select is((select count(*) from or_private.membership_end_notes n join membership_events e on e.id=n.event_id where e.request_id='95000000-0000-4000-8000-000000000777'),1::bigint,'reason saved once');
select * from finish();
rollback;
