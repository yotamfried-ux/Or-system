-- E04 privacy requests, E05 retention engine, E06 audited owner reads.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(30);

insert into auth.users(id,email,email_confirmed_at) values
 ('b1000000-0000-4000-8000-000000000001','owner@example.test',now()),
 ('b1000000-0000-4000-8000-000000000002','trainee@example.test',now()),
 ('b1000000-0000-4000-8000-000000000003','other@example.test',now());
update public.profiles set role='coach' where id='b1000000-0000-4000-8000-000000000001';
insert into auth.sessions(id,user_id,aal) values
 ('b2000000-0000-4000-8000-000000000001','b1000000-0000-4000-8000-000000000001','aal2'),
 ('b2000000-0000-4000-8000-000000000011','b1000000-0000-4000-8000-000000000001','aal1'),
 ('b2000000-0000-4000-8000-000000000002','b1000000-0000-4000-8000-000000000002','aal1'),
 ('b2000000-0000-4000-8000-000000000003','b1000000-0000-4000-8000-000000000003','aal1');
insert into or_private.owner_grants(profile_id) values ('b1000000-0000-4000-8000-000000000001');
-- Closed relationship: rights must remain reachable after the service ended.
insert into public.coach_trainees(id,coach_id,trainee_id,active,closed_at) values
 ('b3000000-0000-4000-8000-000000000001','b1000000-0000-4000-8000-000000000001','b1000000-0000-4000-8000-000000000002',false,now());

create function pg_temp.actor(u text, s text, aal text) returns void language sql as $$
  select set_config('request.jwt.claims',jsonb_build_object('sub',u,'session_id',s,'aal',aal,'amr',
    jsonb_build_array(jsonb_build_object('method','totp','timestamp',extract(epoch from now())::bigint)))::text,true) $$;
grant execute on function pg_temp.actor(text,text,text) to authenticated;

set local role authenticated;
select pg_temp.actor('b1000000-0000-4000-8000-000000000002','b2000000-0000-4000-8000-000000000002','aal1');
select lives_ok($$select public.submit_privacy_request_v1('b4000000-0000-4000-8000-000000000001','access','אני מבקשת עותק של המידע')$$,
  'former customer (closed relationship, no consent) can submit an access request');
select lives_ok($$select public.submit_privacy_request_v1('b4000000-0000-4000-8000-000000000001','access','x')$$,'intake replay idempotent');
select throws_ok($$select public.submit_privacy_request_v1('b4000000-0000-4000-8000-000000000001','deletion')$$,'23505','privacy_request_conflict','same id different kind conflicts');
select throws_ok($$select public.submit_privacy_request_v1(gen_random_uuid(),'sell_my_data')$$,'22023','invalid_privacy_request','unknown request kind rejected');
select is(jsonb_array_length(public.my_privacy_requests_v1()),1,'requester sees own request');
select throws_ok($$select public.privacy_request_queue_v1()$$,'42501','owner_required','requester cannot see the queue');

select pg_temp.actor('b1000000-0000-4000-8000-000000000003','b2000000-0000-4000-8000-000000000003','aal1');
select is(jsonb_array_length(public.my_privacy_requests_v1()),0,'another user cannot see the request');
select throws_ok($$select public.withdraw_privacy_request_v1('b4000000-0000-4000-8000-000000000001')$$,'42501','privacy_request_unavailable','another user cannot withdraw');

select pg_temp.actor('b1000000-0000-4000-8000-000000000001','b2000000-0000-4000-8000-000000000011','aal1');
select throws_ok($$select public.privacy_request_queue_v1()$$,'42501','step_up_required','queue (free text) needs step-up');
select throws_ok($$select public.decide_privacy_request_v1('b4000000-0000-4000-8000-000000000001','approved','identity verified')$$,'42501','step_up_required','decisions need step-up');
select pg_temp.actor('b1000000-0000-4000-8000-000000000001','b2000000-0000-4000-8000-000000000001','aal2');
select is(jsonb_array_length(public.privacy_request_queue_v1()),1,'owner with step-up sees the open request');
select throws_ok($$select public.decide_privacy_request_v1('b4000000-0000-4000-8000-000000000001','rejected',null)$$,'22023','decision_reason_required','rejection must be reasoned');
select throws_ok($$select public.decide_privacy_request_v1('b4000000-0000-4000-8000-000000000001','fulfilled',null)$$,'55000','invalid_transition','cannot fulfil before approval');
select is((public.decide_privacy_request_v1('b4000000-0000-4000-8000-000000000001','approved','identity verified by phone call',true)->>'state'),'approved','owner approves with legal hold');
select is((public.decide_privacy_request_v1('b4000000-0000-4000-8000-000000000001','fulfilled')->>'state'),'fulfilled','fulfilment recorded');
reset role;
select is((select count(*) from or_private.legal_holds where profile_id='b1000000-0000-4000-8000-000000000002' and released_at is null),1::bigint,'legal hold recorded for the subject');
select ok((select bool_and(details::text not like '%עותק%') from or_private.audit_events where action like 'privacy_request_%'),'audit never stores request text');

-- E05: no approved policy = nothing deleted; dry run counts; hold honoured; repeat idempotent.
insert into public.coach_trainees(id,coach_id,trainee_id) values
 ('b3000000-0000-4000-8000-000000000002','b1000000-0000-4000-8000-000000000001','b1000000-0000-4000-8000-000000000003');
insert into public.notifications(recipient_id,relationship_id,kind,dedupe_key,urgency,created_at) values
 ('b1000000-0000-4000-8000-000000000003','b3000000-0000-4000-8000-000000000002','old_notice','1','normal',now()-interval '400 days'),
 ('b1000000-0000-4000-8000-000000000002','b3000000-0000-4000-8000-000000000001','old_notice','2','normal',now()-interval '400 days');
set local role service_role;
select is((public.run_retention_v1(false)->'datasets'),'{}'::jsonb,'no approved policy: no dataset processed');
reset role;
select is((select count(*) from public.notifications where kind='old_notice'),2::bigint,'nothing deleted without an approved policy');
insert into or_private.retention_policies(dataset,version,retain_days,basis,approved_at) values ('notifications',1,365,'synthetic test policy',now()-interval '1 day');
set local role service_role;
select is((public.run_retention_v1(true)->'datasets'->'notifications'->>'rows')::int,1,'dry run counts only unheld expired rows');
reset role;
select is((select count(*) from public.notifications where kind='old_notice'),2::bigint,'dry run deletes nothing');
set local role service_role;
select lives_ok($$select public.run_retention_v1(false)$$,'real run');
reset role;
select is((select array_agg(recipient_id) from public.notifications where kind='old_notice'),array['b1000000-0000-4000-8000-000000000002'::uuid],'held subject kept, other expired row deleted');

set local role authenticated;
select pg_temp.actor('b1000000-0000-4000-8000-000000000001','b2000000-0000-4000-8000-000000000011','aal1');
select lives_ok($$select public.owner_customer_detail_v1('b3000000-0000-4000-8000-000000000001')$$,'owner views customer detail');
reset role;
select is((select count(*) from or_private.audit_events where action='customer_detail_viewed' and relationship_id='b3000000-0000-4000-8000-000000000001'),1::bigint,'sensitive owner read is audited');
-- Round 4 follow-ups
set local role authenticated;
select pg_temp.actor('b1000000-0000-4000-8000-000000000001','b2000000-0000-4000-8000-000000000001','aal2');
select lives_ok($$select public.submit_privacy_request_v1('b4000000-0000-4000-8000-000000000009','access')$$,'owner can file own request');
select throws_ok($$select public.decide_privacy_request_v1('b4000000-0000-4000-8000-000000000009','approved','self')$$,'42501','conflict_of_interest','owner cannot decide own request');
select is((public.release_legal_hold_v1('b4000000-0000-4000-8000-000000000001','matter closed')->>'released')::int,1,'legal hold released with reason');
reset role;
select is((select count(*) from or_private.legal_holds where released_at is null and profile_id='b1000000-0000-4000-8000-000000000002'),0::bigint,'no active hold after release');
select throws_ok($$insert into or_private.retention_policies(dataset,version,retain_days,basis) values ('audit_events',1,30,'x')$$,'23514',null,'audit evidence is not a retention dataset');
select * from finish();
rollback;
