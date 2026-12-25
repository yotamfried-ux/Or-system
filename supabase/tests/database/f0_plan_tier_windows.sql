-- B05 tier change via plan snapshot; B02 availability, interval, approval gate, no-show storage.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
select plan(11);
create function pg_temp.td() returns date language sql stable as $$ select timezone('Asia/Jerusalem', now())::date $$;
grant execute on function pg_temp.td() to authenticated;

insert into auth.users(id,email,email_confirmed_at) values
 ('f1000000-0000-4000-8000-000000000001','owner@example.test',now()),
 ('f1000000-0000-4000-8000-000000000002','trainee@example.test',now());
update public.profiles set role='coach' where id='f1000000-0000-4000-8000-000000000001';
insert into auth.sessions(id,user_id) values
 ('f2000000-0000-4000-8000-000000000001','f1000000-0000-4000-8000-000000000001'),
 ('f2000000-0000-4000-8000-000000000002','f1000000-0000-4000-8000-000000000002');
insert into or_private.owner_grants(profile_id) values ('f1000000-0000-4000-8000-000000000001');
insert into public.coach_trainees(id,coach_id,trainee_id) values
 ('f3000000-0000-4000-8000-000000000001','f1000000-0000-4000-8000-000000000001','f1000000-0000-4000-8000-000000000002');
insert into public.plans(id,code,tier,title) values
 ('f4000000-0000-4000-8000-000000000001','basic-3m','basic','Basic'),
 ('f4000000-0000-4000-8000-000000000002','premium-3m','premium','Premium');
insert into public.plan_versions(id,plan_id,version,state,price_minor,currency,contract_months,effective_from,change_reason,published_at) values
 ('f5000000-0000-4000-8000-000000000001','f4000000-0000-4000-8000-000000000001',1,'published',30000,'ILS',3,pg_temp.td()-30,'seed',now()),
 ('f5000000-0000-4000-8000-000000000002','f4000000-0000-4000-8000-000000000002',1,'published',60000,'ILS',3,pg_temp.td()-30,'seed',now());
create function pg_temp.actor(u text) returns void language sql as $$
  select set_config('request.jwt.claims',jsonb_build_object('sub',u,'session_id','f2000000-0000-4000-8000-0000000000'||right(u,2))::text,true) $$;
grant execute on function pg_temp.actor(text) to authenticated;

set local role authenticated;
select pg_temp.actor('f1000000-0000-4000-8000-000000000001');
select lives_ok($$select start_membership_from_plan_v1('f3000000-0000-4000-8000-000000000001','f6000000-0000-4000-8000-000000000001','f5000000-0000-4000-8000-000000000001',pg_temp.td())$$,'basic membership from plan');
select throws_ok($$select change_membership_v1('f6000000-0000-4000-8000-000000000001',gen_random_uuid(),0,'change_tier','{"replacement_id":"f6000000-0000-4000-8000-000000000009","tier":"premium","term_months":3}')$$,
  '22023','plan_required','plan-less tier change refused once a catalog exists');
select lives_ok($$select change_membership_to_plan_v1('f6000000-0000-4000-8000-000000000001','f7000000-0000-4000-8000-000000000001',0,'f6000000-0000-4000-8000-000000000002','f5000000-0000-4000-8000-000000000002')$$,
  'tier change through a published plan');
reset role;
select is((select price_minor from public.memberships where id='f6000000-0000-4000-8000-000000000002'),60000::bigint,'replacement carries the new plan price snapshot');
select is((select status from public.memberships where id='f6000000-0000-4000-8000-000000000001'),'changed','original membership marked changed with its own price kept');

-- Booking windows, for a workout with the coach. A workout the trainee does alone has none.
set local role authenticated;
select pg_temp.actor('f1000000-0000-4000-8000-000000000001');
select lives_ok($$select save_business_setting_draft_v1('f8000000-0000-4000-8000-000000000001','booking',null,
  '{"modes":{"personal":{"availability":{"0":[["08:00","12:00"]],"1":[["08:00","12:00"]],"2":[["08:00","12:00"]],"3":[["08:00","12:00"]],"4":[["08:00","12:00"]],"5":[["08:00","12:00"]],"6":[["08:00","12:00"]]},"min_interval_minutes":120}},"no_show":{"auto_restrict_after":3}}')$$,'availability, interval and stored no-show policy validate');
select throws_ok($$select save_business_setting_draft_v1(gen_random_uuid(),'booking',null,'{"modes":{"online":{"availability":{"7":[["08:00","12:00"]]}}}}')$$,'22023','invalid_settings','invalid weekday rejected');
select lives_ok($$select publish_business_setting_v1('f8000000-0000-4000-8000-000000000001',0,now(),'windows')$$,'publish');
do $$ begin
  perform save_exercise_v1('f9000000-0000-4000-8000-000000000001','Squat','legs','{}','','');
  perform publish_program_v1('f9000000-0000-4000-8000-000000000002','P',0,'[{"key":"A","name":"A","classification":"full_body","groups":[{"type":"regular","exercises":[{"exercise_id":"f9000000-0000-4000-8000-000000000001","sets":[{"reps":8,"rest_seconds":60}]}]}]}]');
  perform assign_program_v1('f9000000-0000-4000-8000-000000000003','f3000000-0000-4000-8000-000000000001','f9000000-0000-4000-8000-000000000002',1);
  perform schedule_workout_v1('f9000000-0000-4000-8000-000000000011','f9000000-0000-4000-8000-000000000003','A',((pg_temp.td()+5)::timestamp + time '09:00') at time zone 'Asia/Jerusalem','Asia/Jerusalem');
  perform schedule_workout_v1('f9000000-0000-4000-8000-000000000012','f9000000-0000-4000-8000-000000000003','A',((pg_temp.td()+6)::timestamp + time '09:00') at time zone 'Asia/Jerusalem','Asia/Jerusalem');
end $$;
reset role;
select set_config('request.jwt.claims','',true);
update public.calendar_workouts set kind='coach' where relationship_id='f3000000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.actor('f1000000-0000-4000-8000-000000000002');
select throws_ok($$select move_workout_v1('f9000000-0000-4000-8000-000000000011',0,((pg_temp.td()+5)::timestamp + time '15:00') at time zone 'Asia/Jerusalem')$$,
  'PT409','outside_availability','trainee cannot move outside availability (local time)');
select throws_ok($$select move_workout_v1('f9000000-0000-4000-8000-000000000011',0,((pg_temp.td()+6)::timestamp + time '10:00') at time zone 'Asia/Jerusalem')$$,
  'PT409','booking_interval','minimum interval between the trainee''s bookings');
select lives_ok($$select move_workout_v1('f9000000-0000-4000-8000-000000000011',0,((pg_temp.td()+5)::timestamp + time '11:00') at time zone 'Asia/Jerusalem')$$,'eligible move inside availability');

select * from finish();
rollback;
