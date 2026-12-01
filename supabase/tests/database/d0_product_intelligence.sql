-- A01–A04, A06, A09, B10: default off, strict events, k-suppression, owner controls.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(18);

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
select pg_temp.actor('d1000000-0000-4000-8000-000000000001','d2000000-0000-4000-8000-000000000001');
select is((public.pi_controls_v1()->>'research_export_enabled')::boolean,false,'export off by default');
select throws_ok($$select public.set_pi_controls_v1(null,true)$$,'22023','export_not_approved','owner cannot enable export before O17 approval');
select throws_ok($$select public.set_pi_controls_v1(true,null)$$,'22023','measurement_not_approved','owner cannot enable measurement before approval');

-- Operator approval (synthetic), owner enables, trainee opts in
reset role;
update or_private.pi_settings set measurement_approved_at=now(), export_approved_at=now(), installation_code='or-fixture',
  approved_metrics=array['paid_conversion','task_success'];
update or_private.processing_purposes set active=true where code='local_measurement';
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

select * from finish();
rollback;
