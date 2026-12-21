-- A01–A04, A06, A09, B10: default off, strict events, k-suppression, owner controls.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(39);

insert into auth.users(id,email,email_confirmed_at) values
 ('d1000000-0000-4000-8000-000000000001','owner@example.test',now()),
 ('d1000000-0000-4000-8000-000000000002','trainee@example.test',now());
update public.profiles set role='coach' where id='d1000000-0000-4000-8000-000000000001';
insert into auth.sessions(id,user_id,aal) values
 ('d2000000-0000-4000-8000-000000000001','d1000000-0000-4000-8000-000000000001','aal2'),
 ('d2000000-0000-4000-8000-000000000002','d1000000-0000-4000-8000-000000000002','aal1');
insert into or_private.owner_grants(profile_id) values ('d1000000-0000-4000-8000-000000000001');
create function pg_temp.actor(u text, s text) returns void language sql as $$
  select set_config('request.jwt.claims',jsonb_build_object('sub',u,'session_id',s,'aal','aal2','amr',
    jsonb_build_array(jsonb_build_object('method','totp','timestamp',extract(epoch from now())::bigint)))::text,true) $$;
grant execute on function pg_temp.actor(text,text) to authenticated;

-- Default off
set local role authenticated;
select pg_temp.actor('d1000000-0000-4000-8000-000000000002','d2000000-0000-4000-8000-000000000002');
select is((public.record_ux_event_v1(gen_random_uuid(),'task_started','{"task_code":"log_set"}')->>'recorded')::boolean,false,'no local measurement by default');
select throws_ok($$select public.pi_controls_v1()$$,'42501','owner_required','trainee cannot see controls');
select throws_ok($$select or_private.pi_compose((date_trunc('month',now())-interval '1 month')::date)$$,
 '42501',null,'trainee cannot bypass owner preview via compose');
select pg_temp.actor('d1000000-0000-4000-8000-000000000001','d2000000-0000-4000-8000-000000000001');
select is((public.pi_controls_v1()->>'research_export_enabled')::boolean,false,'export off by default');
select throws_ok($$select public.set_pi_controls_v1(null,true)$$,'22023','export_not_approved','owner cannot enable export before O17 approval');
select throws_ok($$select public.set_pi_controls_v1(true,null)$$,'22023','measurement_not_approved','owner cannot enable measurement before approval');

-- Operator approval (synthetic), owner enables, trainee opts in
reset role;
update or_private.pi_settings set measurement_approved_at=now(), export_approved_at=now(), installation_code='or-fixture',
  approved_metrics=array['paid_conversion','task_success'];
update or_private.processing_purposes set active=true where code in ('local_measurement','product_research');
insert into public.content_versions(id,kind,tier,version,content,approved_at) values
 ('d4000000-0000-4000-8000-000000000002','purpose_notice','product_research',1,
  '{"text":"synthetic","controller":"test","purpose":"export"}',now()-interval '3 months');
insert into public.content_versions(id,kind,tier,version,content,approved_at) values
 ('d4000000-0000-4000-8000-000000000001','purpose_notice','local_measurement',1,'{"text":"synthetic","controller":"synthetic","purpose":"measurement"}',now()-interval '1 minute');
set local role authenticated;
select pg_temp.actor('d1000000-0000-4000-8000-000000000001','d2000000-0000-4000-8000-000000000001');
select lives_ok($$select public.set_pi_controls_v1(true,true)$$,'owner enables approved capabilities');
select pg_temp.actor('d1000000-0000-4000-8000-000000000002','d2000000-0000-4000-8000-000000000002');
select is((public.record_ux_event_v1(gen_random_uuid(),'task_started','{"task_code":"log_set"}')->>'recorded')::boolean,false,'no event without the user''s opt-in');
select lives_ok($$select public.set_purpose_consent_v1(gen_random_uuid(),'local_measurement',true,'d4000000-0000-4000-8000-000000000001')$$,'trainee opts in');
select is((public.record_ux_event_v1(gen_random_uuid(),'task_completed','{"task_code":"log_set","duration_bucket":"lt_10s"}')->>'recorded')::boolean,true,'allowlisted event recorded');
select throws_ok($$select public.record_ux_event_v1(gen_random_uuid(),'task_completed','{"task_code":"log_set","email":"x@example.test"}')$$,'22023','invalid_event_property','unknown property rejected');
select throws_ok($$select public.record_ux_event_v1(gen_random_uuid(),'task_completed','{"task_code":"pain_report"}')$$,'22023','invalid_event_property','unlisted value rejected');
select throws_ok($$select public.record_ux_event_v1(gen_random_uuid(),'payment_confirmed','{}')$$,'22023','unknown_event','client cannot emit business events');

-- Aggregation: small cohort is suppressed, never queued; preview shows the exact body.
reset role;
insert into auth.users(id,email) select ('d9000000-0000-4000-8000-'||lpad(g::text,12,'0'))::uuid, 'c'||g||'@example.test' from generate_series(1,30) g;
insert into public.coach_trainees(coach_id,trainee_id,created_at)
  select 'd1000000-0000-4000-8000-000000000001', ('d9000000-0000-4000-8000-'||lpad(g::text,12,'0'))::uuid,
    (date_trunc('month', now()) - interval '1 month' + interval '2 days') from generate_series(1,30) g;
set local role service_role;
select is((public.pi_build_report_v1((date_trunc('month', now()) - interval '1 month')::date)->>'state'),'suppressed','30 customers with 0 payers: suppressed, nothing queued');
reset role;
select ok((select suppressed ? 'paid_conversion' from or_private.pi_reports),'suppressed metric listed for the owner');
select ok((select body::text !~ '[0-9a-f]{8}-[0-9a-f]{4}-' from or_private.pi_reports),'report body contains no identifiers');
set local role service_role;
select throws_ok($$select public.pi_build_report_v1(date_trunc('month', now())::date)$$,'22023','window_not_closed','current month cannot be released');
select is(public.pi_next_report_v1(),null,'nothing queued to send');
set local role authenticated;
select pg_temp.actor('d1000000-0000-4000-8000-000000000002','d2000000-0000-4000-8000-000000000002');
select throws_ok($$select public.pi_next_report_v1()$$,'42501',null,'clients cannot read the export queue');

-- Round 5 follow-ups
reset role;
-- 25 of the 30 cohort members pay in the window: 25/30 has complement 5 < k -> suppressed; add 30 more non-payers -> 25/60 queued.
delete from or_private.pi_reports;
insert into public.payment_records(id,relationship_id,amount_minor,currency,method,received_on,recorded_by,request)
  select gen_random_uuid(), r.id, 1000, 'ILS', 'cash', (date_trunc('month', now()) - interval '1 month')::date + 5, 'd1000000-0000-4000-8000-000000000001', '{}'
  from (select id from public.coach_trainees where coach_id='d1000000-0000-4000-8000-000000000001' order by id limit 25) r;
select ok((or_private.pi_compose((date_trunc('month', now()) - interval '1 month')::date)->'suppressed') ? 'paid_conversion','complement below k is suppressed (25 of 30)');
insert into auth.users(id,email) select ('d8000000-0000-4000-8000-'||lpad(g::text,12,'0'))::uuid, 'n'||g||'@example.test' from generate_series(1,30) g;
insert into public.coach_trainees(coach_id,trainee_id,created_at)
  select 'd1000000-0000-4000-8000-000000000001', ('d8000000-0000-4000-8000-'||lpad(g::text,12,'0'))::uuid,
    (date_trunc('month', now()) - interval '1 month' + interval '2 days') from generate_series(1,30) g;
update public.profiles set created_at=date_trunc('month',now())-interval '1 month'+interval '1 day'
 where id::text like 'd8000000-%' or id::text like 'd9000000-%';
select is(jsonb_array_length(or_private.pi_compose((date_trunc('month',now())-interval '1 month')::date)->'body'->'rows'),
 0,'zero export rows without research opt-in even at 25/60');
insert into public.purpose_consents(id,profile_id,purpose,decision,notice_version_id,recorded_at)
 select gen_random_uuid(),id,'product_research','granted','d4000000-0000-4000-8000-000000000002',created_at+interval '1 hour'
 from public.profiles where id::text like 'd8000000-%' or id::text like 'd9000000-%';
select is(or_private.pi_compose((date_trunc('month',now())-interval '1 month')::date)->'body'->'rows',
 '[{"metric_id":"paid_conversion","eligible_distinct":60,"numerator":25,"denominator":60}]'::jsonb,'approved cohort exact');
set local role service_role;
select is((public.pi_build_due_v1()->'report'->>'state'),'queued','scheduled build queues a report above k (25 of 60)');
select is((public.pi_build_due_v1()->>'reason'),'already_built','a window is built once');
select isnt(public.pi_next_report_v1(),null,'queued report is claimable');
select is(public.pi_next_report_v1(),null,'a claimed report is not handed to a concurrent run');
reset role;
savepoint withdrawal;
insert into public.purpose_consents(id,profile_id,purpose,decision)
 values(gen_random_uuid(),'d9000000-0000-4000-8000-000000000001','product_research','withdrawn');
select is((select state from or_private.pi_reports),'cancelled','withdrawal cancels queued work even after claim');
rollback to withdrawal;
update or_private.pi_reports set attempts=9;
create temp table rid as select id,claim_id from or_private.pi_reports limit 1;
grant select on rid to service_role;
set local role service_role;
select is(public.pi_confirm_claim_v1((select id from rid),(select claim_id from rid)),true,'live lease confirmed');
select is(public.pi_confirm_claim_v1((select id from rid),gen_random_uuid()),false,'another worker cannot use the lease');
select is(public.pi_record_delivery_v2((select id from rid),gen_random_uuid(),201,'accepted'),false,'stale worker cannot mark sent');
select lives_ok($$select public.pi_record_delivery_v2((select id from rid),(select claim_id from rid),503,'http_503')$$,'tenth failed attempt recorded');
reset role;
select is((select state from or_private.pi_reports limit 1),'failed','attempt cap marks the report failed');
set local role authenticated;
select pg_temp.actor('d1000000-0000-4000-8000-000000000002','d2000000-0000-4000-8000-000000000002');
select throws_ok($$select or_private.pi_owner_build((date_trunc('month',now())-interval '1 month')::date)$$,'42501','owner_required','only owner can retry');
select pg_temp.actor('d1000000-0000-4000-8000-000000000001','d2000000-0000-4000-8000-000000000001');
select is(or_private.pi_owner_build((date_trunc('month',now())-interval '1 month')::date)->>'state','queued','owner may retry unchanged failed report');
reset role;
set local role authenticated;
select pg_temp.actor('d1000000-0000-4000-8000-000000000001','d2000000-0000-4000-8000-000000000001');
select lives_ok($$select public.set_pi_controls_v1(null,false)$$,'owner revokes export');
reset role;
select is((select state from or_private.pi_reports limit 1),'cancelled','revocation cancels queued reports');
set local role service_role;
select throws_ok($$select public.pi_build_report_v1((date_trunc('month', now()) - interval '2 month')::date)$$,'55000','export_disabled','no build while export is off');
reset role;
set local role authenticated;
select pg_temp.actor('d1000000-0000-4000-8000-000000000002','d2000000-0000-4000-8000-000000000002');
select lives_ok($$select public.set_purpose_consent_v1(gen_random_uuid(),'local_measurement',false)$$,'trainee withdraws measurement consent');
reset role;
select is((select count(*) from or_private.pi_events where subject_id='d1000000-0000-4000-8000-000000000002'),0::bigint,'withdrawal erases the person''s optional events');

select * from finish();
rollback;
