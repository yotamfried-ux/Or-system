-- B06–B08 reports, B11/B12 customers, B13–B15 export jobs.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
select plan(63);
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
select is(jsonb_array_length(owner_customers_v1('{}','name',2,2)->'rows'),2,'second page');
select is(jsonb_array_length(owner_customers_v1('{}','name',10,2)->'rows'),0,'page beyond end is empty');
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
select is((select count(*) from or_private.audit_events where action in ('export_requested','export_ready','export_downloaded')),3::bigint,'export lifecycle audited without content');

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
select is((owner_customers_v1('{"plan_code":"personal-3m"}')->>'total')::int,2,'customer list filters by plan (active and ended customers on that plan)');
reset role;
select * from finish();
rollback;
