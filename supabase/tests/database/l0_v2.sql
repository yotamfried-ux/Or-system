begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
set local time zone 'Asia/Jerusalem';
select plan(23);
\set rel 'a6600000-0000-4000-8002-000000000001'
\set member 'a6600000-0000-4000-8005-000000000001'
\set policy 'a6600000-0000-4000-8004-000000000001'
\set terms 'a6600000-0000-4000-8003-000000000001'
\set assignment 'a6600000-0000-4000-8006-000000000001'
\set coach '{"sub":"a6600000-0000-4000-8000-000000000001","session_id":"a6600000-0000-4000-8001-000000000001","role":"authenticated"}'
\set trainee '{"sub":"a6600000-0000-4000-8000-000000000002","session_id":"a6600000-0000-4000-8001-000000000002","role":"authenticated"}'
insert into auth.users(id,email) values
 ('a6600000-0000-4000-8000-000000000001','fixture-coach@example.test'),
 ('a6600000-0000-4000-8000-000000000002','fixture-client@example.test');
insert into auth.sessions(id,user_id) values
 ('a6600000-0000-4000-8001-000000000001','a6600000-0000-4000-8000-000000000001'),
 ('a6600000-0000-4000-8001-000000000002','a6600000-0000-4000-8000-000000000002');
update profiles set role='coach' where id='a6600000-0000-4000-8000-000000000001';
insert into coach_trainees(id,coach_id,trainee_id)
 values(:'rel','a6600000-0000-4000-8000-000000000001','a6600000-0000-4000-8000-000000000002');
insert into content_versions(id,kind,tier,version,content,approved_at)
 values(:'terms','terms','personal',66,'{"service_policy":"v2","text":"synthetic","disclaimer":"fixture"}',now());
insert into membership_policies(id,terms_id,freeze_max_days,freeze_notice_days,approved_at)
 values(:'policy',:'terms',14,0,now());
insert into plans(id,code,tier,title) values (:'policy','v2_personal','personal','test');
insert into plan_versions(id,plan_id,version,state,price_minor,contract_months,session_count,
  freeze_allowed,effective_from,published_at,change_reason)
 values (:'terms',:'policy',1,'published',12345,3,6,true,current_date,now(),'fixture');
set local role authenticated;
set local request.jwt.claims=:'coach';
select throws_ok(format('select start_membership_from_plan_v1(%L,%L,%L,current_date)',:'rel',:'member',:'terms'),
  'PT409','signed_terms_required','unsigned version cannot activate');
reset role;
insert into consents(relationship_id,content_version_id,signed_name) values(:'rel',:'terms','Example Test');
insert into membership_business_days(day,is_business_day)
 select d,extract(isodow from d) not in (5,6) and d<>current_date+80
 from generate_series(current_date,current_date+200,interval '1 day') d on conflict(day) do update set is_business_day=excluded.is_business_day;
set local role authenticated;
set local request.jwt.claims=:'coach';
select lives_ok(format('select start_membership_from_plan_v1(%L,%L,%L,current_date)',:'rel',:'member',:'terms'),'signed policy activates');
select is(membership_summary_v1(:'rel')->>'reschedule_notice_hours','48','signed notice displayed');
select is(membership_summary_v1(:'rel')->>'notice_business_days','14','termination uses 14 business days');
select is(membership_summary_v1(:'rel')->>'freeze_max_days','7','three month freeze budget');
select lives_ok(format('select change_membership_v1(%L,gen_random_uuid(),0,''freeze'',jsonb_build_object(''starts_on'',current_date+12,''ends_on'',current_date+19))',:'member'),'seven days accepted');
select throws_ok(format('select change_membership_v1(%L,gen_random_uuid(),1,''freeze'',jsonb_build_object(''starts_on'',current_date+20,''ends_on'',current_date+21))',:'member'),
 '22023','invalid_freeze_dates','eighth cumulative day denied');
select save_exercise_v1('a6600000-0000-4000-8011-000000000001','Exercise','legs',array['barbell'],'Brace','');
select publish_program_v1('a6600000-0000-4000-8012-000000000001','Test',0,'[{"key":"A","name":"Session A","classification":"full_body","groups":[{"type":"regular","exercises":[{"exercise_id":"a6600000-0000-4000-8011-000000000001","sets":[{"reps":8,"rest_seconds":120}]}]}]}]');
select assign_program_v1(:'assignment',:'rel','a6600000-0000-4000-8012-000000000001',1);
select schedule_workout_v1(('a6600000-0000-4000-8007-00000000000'||n)::uuid,:'assignment','A',now()+delay,'Asia/Jerusalem')
 from (values(1,interval '48 hours 1 microsecond'),(2,interval '48 hours'),(3,interval '47 hours'),(4,interval '18 hours'),(5,interval '20 hours')) times(n,delay);
select lives_ok($$select cancel_workout_v1('a6600000-0000-4000-8007-000000000004',0)$$,'coach may cancel');
select is((membership_summary_v1(:'rel')->>'remaining_sessions')::int,6,'coach cancellation preserved credit');
set local request.jwt.claims=:'trainee';
select lives_ok($$select or_private.trainee_change_booking('a6600000-0000-4000-8007-000000000001',0,null,false)$$,'just beyond 48h is timely');
select is((membership_summary_v1(:'rel')->>'remaining_sessions')::int,6,'timely cancellation preserved credit');
select throws_ok($$select trainee_cancel_workout_v1('a6600000-0000-4000-8007-000000000002',0)$$,'PT409','late_credit_confirmation_required','legacy path cannot bypass confirmation');
select throws_ok($$select or_private.trainee_change_booking('a6600000-0000-4000-8007-000000000002',0,null,false)$$,'PT409','late_credit_confirmation_required','48h exactly requires explicit decision');
select lives_ok($$select or_private.trainee_change_booking('a6600000-0000-4000-8007-000000000002',0,null,true)$$,'48h exactly accepted with confirmation');
select lives_ok($$select or_private.trainee_change_booking('a6600000-0000-4000-8007-000000000002',0,null,true)$$,'lost receipt retry accepted');
select is((membership_summary_v1(:'rel')->>'remaining_sessions')::int,5,'one credit used exactly once');
select throws_ok($$select or_private.trainee_change_booking('a6600000-0000-4000-8007-000000000003',0,now()-interval '1 minute',true)$$,'PT422','invalid_workout_schedule','invalid move refused');
select is((membership_summary_v1(:'rel')->>'remaining_sessions')::int,5,'failed move rolled back the debit');
select lives_ok($$select or_private.trainee_change_booking('a6600000-0000-4000-8007-000000000005',0,now()+interval '5 days',true)$$,'late reschedule accepted under V2');
select is((membership_summary_v1(:'rel')->>'remaining_sessions')::int,4,'one credit for late move');
reset role;
select is((select count(*) from or_private.late_changes c join or_private.personal_reservations r using(workout) where r.membership=:'member'),2::bigint,'exactly two debit receipts');
select is((select count(*) from membership_events where membership_id=:'member' and kind='session_used'),2::bigint,'exactly two ledger events');
select is((select count(*) from or_private.personal_reservations where policy=:'policy'),5::bigint,'all bookings retain their snapshots');
select * from finish();
rollback;
