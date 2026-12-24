-- A newer program version replaces the older one, assignments end, programs are archived, weekly bookings change together.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
select plan(40);

insert into auth.users(id, email) values
 ('b0000000-0000-4000-8000-000000000001', 'series-coach@example.invalid'),
 ('b0000000-0000-4000-8000-000000000002', 'series-trainee@example.invalid'),
 ('b0000000-0000-4000-8000-000000000003', 'series-other-coach@example.invalid');
update public.profiles set role = 'coach' where id in ('b0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000003');
insert into auth.sessions(id,user_id) values
 ('b0000000-0000-4000-8001-000000000001', 'b0000000-0000-4000-8000-000000000001'),
 ('b0000000-0000-4000-8001-000000000002', 'b0000000-0000-4000-8000-000000000002'),
 ('b0000000-0000-4000-8001-000000000003', 'b0000000-0000-4000-8000-000000000003');
insert into public.coach_trainees(id,coach_id,trainee_id) values
 ('b0000000-0000-4000-8002-000000000001', 'b0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002');
insert into public.memberships(relationship_id,tier,starts_on,ends_on,initial_months)
values ('b0000000-0000-4000-8002-000000000001','group',or_private.today() - 1,or_private.today() + 200,3);

create function pg_temp.actor(n text) returns void language sql as $$
 select set_config('request.jwt.claims', jsonb_build_object('sub', 'b0000000-0000-4000-8000-00000000000'||n, 'session_id', 'b0000000-0000-4000-8001-00000000000'||n)::text, true);
$$;
create function pg_temp.recipe(keys text[]) returns jsonb language sql as $$
 select jsonb_agg(jsonb_build_object('key',k,'name','Workout '||k,'classification','other','groups',
   '[{"type":"regular","exercises":[{"exercise_id":"b0000000-0000-4000-8003-000000000001","sets":[{"reps":8,"rest_seconds":60}]}]}]'::jsonb)) from unnest(keys) k
$$;
-- A fixed local hour, n days ahead.
create function pg_temp.at(n integer, h time default '10:00') returns timestamptz language sql as $$
 select timezone('Asia/Jerusalem', (or_private.today() + n) + h)
$$;
grant execute on function pg_temp.actor(text), pg_temp.recipe(text[]), pg_temp.at(integer,time) to authenticated;
grant execute on function or_private.today() to authenticated;
set local role authenticated;
do $$ begin
  perform pg_temp.actor('1');
  perform save_exercise_v1('b0000000-0000-4000-8003-000000000001','Squat','legs','{}','','');
  perform publish_program_v1('b0000000-0000-4000-8004-000000000001','Strength',0,pg_temp.recipe('{A,B}'));
end $$;

-- First assignment, booking and history.
select is((select replace_program_assignment_v1('b0000000-0000-4000-8005-000000000001','b0000000-0000-4000-8002-000000000001','b0000000-0000-4000-8004-000000000001',1,'{}')),
 '{"moved":0,"kept":[]}'::jsonb,'a published program is assigned without publishing it again');
select throws_ok($$select replace_program_assignment_v1(gen_random_uuid(),'b0000000-0000-4000-8002-000000000001','b0000000-0000-4000-8004-000000000001',1,array['b0000000-0000-4000-8005-000000000001']::uuid[])$$,
 'PT409','program_already_assigned','the same version is not assigned twice');
do $$ begin
  perform schedule_workout_v1('b0000000-0000-4000-8006-000000000001','b0000000-0000-4000-8005-000000000001','A',now()+interval '1 minute','Asia/Jerusalem');
  perform schedule_workout_v1('b0000000-0000-4000-8006-000000000002','b0000000-0000-4000-8005-000000000001','A',pg_temp.at(3),'Asia/Jerusalem');
  perform schedule_workout_v1('b0000000-0000-4000-8006-000000000003','b0000000-0000-4000-8005-000000000001','B',pg_temp.at(4),'Asia/Jerusalem');
  perform pg_temp.actor('2');
  perform open_workout_v1('b0000000-0000-4000-8006-000000000001');
  perform sync_workout_v1((select id from workout_sessions),gen_random_uuid(),0,'{"type":"finish","outcome":"partial"}');
  perform pg_temp.actor('1');
  perform publish_program_v1('b0000000-0000-4000-8004-000000000001','Strength',1,pg_temp.recipe('{A,C}'));
end $$;

-- Replacing.
select throws_ok($$select replace_program_assignment_v1(gen_random_uuid(),'b0000000-0000-4000-8002-000000000001','b0000000-0000-4000-8004-000000000001',2,'{}')$$,
 'PT409','assignment_changed','a version is never replaced without the coach naming what ends');
select is((select r->'moved' from replace_program_assignment_v1('b0000000-0000-4000-8005-000000000002','b0000000-0000-4000-8002-000000000001','b0000000-0000-4000-8004-000000000001',2,array['b0000000-0000-4000-8005-000000000001']::uuid[]) r),
 '1'::jsonb,'one planned workout has a match and moves');
select is((select replace_program_assignment_v1('b0000000-0000-4000-8005-000000000002','b0000000-0000-4000-8002-000000000001','b0000000-0000-4000-8004-000000000001',2,array['b0000000-0000-4000-8005-000000000001']::uuid[])#>>'{kept,0,name}'),
 'Workout B','the same request again lists the workout without a match');
select results_eq($$select id from program_assignments where ended_at is null$$,$$values ('b0000000-0000-4000-8005-000000000002'::uuid)$$,'only the newer version is active');
select is((select assignment_id from calendar_workouts where id='b0000000-0000-4000-8006-000000000002'),'b0000000-0000-4000-8005-000000000002'::uuid,'the matching workout follows the newer version');
select is((select assignment_id||' '||state from calendar_workouts where id='b0000000-0000-4000-8006-000000000003'),'b0000000-0000-4000-8005-000000000001 planned','the other stays planned with its own version');
select is((select assignment_id||' '||state from calendar_workouts where id='b0000000-0000-4000-8006-000000000001'),'b0000000-0000-4000-8005-000000000001 partial','history keeps its version');
select throws_ok($$select schedule_workout_v1(gen_random_uuid(),'b0000000-0000-4000-8005-000000000001','B',pg_temp.at(5),'Asia/Jerusalem')$$,'PT409','assignment_ended','nothing new is booked on the replaced version');
do $$ begin perform pg_temp.actor('2'); end $$;
select lives_ok($$select open_workout_v1('b0000000-0000-4000-8006-000000000003')$$,'the trainee can still open the workout that stayed behind');
select throws_ok($$select replace_program_assignment_v1(gen_random_uuid(),'b0000000-0000-4000-8002-000000000001','b0000000-0000-4000-8004-000000000001',1,'{}')$$,'PT404','relationship_not_found','a trainee cannot assign');

-- Another coach sees nothing and changes nothing.
do $$ begin perform pg_temp.actor('3'); end $$;
select is((select count(*) from workout_sets)+(select count(*) from workout_sessions)+(select count(*) from calendar_workouts)+(select count(*) from pain_reports),0::bigint,'another coach reads no performed workout');
select throws_ok($$select * from prior_exercise_performance_v1(gen_random_uuid(),gen_random_uuid())$$,'PT404','workout_session_not_found','nor the previous results');
select throws_ok($$select replace_program_assignment_v1(gen_random_uuid(),'b0000000-0000-4000-8002-000000000001','b0000000-0000-4000-8004-000000000001',1,'{}')$$,'PT404','relationship_not_found','another coach cannot assign');
select throws_ok($$select set_program_archived_v1('b0000000-0000-4000-8004-000000000001',true)$$,'PT404','program_not_found','another coach cannot archive');
select throws_ok($$select cancel_series_v1('b0000000-0000-4000-8006-000000000002',1,'all')$$,'PT404','calendar_workout_not_found','another coach cannot cancel');

-- Archive.
do $$ begin perform pg_temp.actor('1'); end $$;
select isnt((select (set_program_archived_v1('b0000000-0000-4000-8004-000000000001',true)).archived_at),null::timestamptz,'the coach archives her program');
select throws_ok($$select publish_program_v1('b0000000-0000-4000-8004-000000000001','Strength',2,pg_temp.recipe('{A}'))$$,'PT409','program_archived','an archived program takes no new version');
select throws_ok($$select assign_program_v1(gen_random_uuid(),'b0000000-0000-4000-8002-000000000001','b0000000-0000-4000-8004-000000000001',2)$$,'PT409','program_archived','nor a new assignment');
select lives_ok($$select schedule_workout_v1('b0000000-0000-4000-8006-000000000004','b0000000-0000-4000-8005-000000000002','C',pg_temp.at(2),'Asia/Jerusalem')$$,'its trainees carry on');
select is((select (set_program_archived_v1('b0000000-0000-4000-8004-000000000001',false)).archived_at),null::timestamptz,'and it can be restored');

-- Weekly series: ids 10..13, a week apart.
select is((select schedule_series_v1(array(select ('b0000000-0000-4000-8007-00000000001'||n)::uuid from generate_series(0,3) n),'b0000000-0000-4000-8005-000000000002','A',
  array(select pg_temp.at(10+7*n) from generate_series(0,3) n),'Asia/Jerusalem')),4,'four weeks are booked together');
select is((select schedule_series_v1(array(select ('b0000000-0000-4000-8007-00000000001'||n)::uuid from generate_series(0,3) n),'b0000000-0000-4000-8005-000000000002','A',
  array(select pg_temp.at(10+7*n) from generate_series(0,3) n),'Asia/Jerusalem')),4,'the same request again books nothing twice');
select is((select count(*) from calendar_workouts where series_id='b0000000-0000-4000-8007-000000000010'),4::bigint,'they are one series');
select throws_ok($$select schedule_series_v1(array[gen_random_uuid()],'b0000000-0000-4000-8005-000000000002','A','{}','Asia/Jerusalem')$$,'PT422','invalid_workout_schedule','every booking needs its time');
select is((select move_series_v1('b0000000-0000-4000-8007-000000000012',0,or_private.today()+25,'12:30','following')),2,'this one and the later ones move');
select results_eq($$select scheduled_at from calendar_workouts where series_id is not null order by scheduled_at$$,
 $$values (pg_temp.at(10)),(pg_temp.at(17)),(pg_temp.at(25,'12:30')),(pg_temp.at(32,'12:30'))$$,'by the same number of days, to the same local hour');
select throws_ok($$select move_series_v1('b0000000-0000-4000-8007-000000000012',0,or_private.today()+26,'12:30','all')$$,'PT409','calendar_revision_or_state_conflict','a stale screen changes nothing');
select throws_ok($$select move_series_v1('b0000000-0000-4000-8007-000000000010',0,or_private.today()-1,'12:30','all')$$,'PT422','invalid_workout_schedule','the past is refused');
select is((select count(*) from calendar_workouts where series_id is not null and scheduled_at=pg_temp.at(17)),1::bigint,'and a refused move changes nothing');
select throws_ok($$select move_series_v1('b0000000-0000-4000-8007-000000000010',0,
  (select max(d)::date from generate_series(make_date(extract(year from now())::int+2,3,1)::timestamp,make_date(extract(year from now())::int+2,3,31)::timestamp,'1 day') d where extract(dow from d)=5
     and extract(day from d) between 23 and 29),'02:30','all')$$,'PT422','nonexistent_local_time','an hour skipped by summer time is named');
select throws_ok($$select cancel_series_v1('b0000000-0000-4000-8007-000000000011',0,'every')$$,'PT422','invalid_scope','the scope is one of two');
select is((select cancel_series_v1('b0000000-0000-4000-8007-000000000011',0,'following')),3,'this one and the later ones are cancelled');
select is((select state from calendar_workouts where id='b0000000-0000-4000-8007-000000000010'),'planned','the earlier one stays');

-- Ending, with a place in a group and a workout missed before today.
do $$ begin
  perform create_group_session_v1('b0000000-0000-4000-8008-000000000001','Morning',pg_temp.at(6),'Asia/Jerusalem');
  perform enroll_group_session_v1('b0000000-0000-4000-8008-000000000001','b0000000-0000-4000-8005-000000000002','A',gen_random_uuid());
end $$;
select throws_ok($$select cancel_series_v1((select calendar_workout_id from group_session_participants),0,'all')$$,'PT409','group_calendar_requires_group_command','a group workout is changed only through its group');
reset role;
insert into calendar_workouts(id,relationship_id,assignment_id,workout_key,scheduled_at,time_zone)
values ('b0000000-0000-4000-8006-000000000009','b0000000-0000-4000-8002-000000000001','b0000000-0000-4000-8005-000000000002','A',now()-interval '3 days','Asia/Jerusalem');
set local role authenticated;
select isnt((select (end_program_assignment_v1('b0000000-0000-4000-8005-000000000002')).ended_at),null::timestamptz,'the coach ends the assignment');
select is((select count(*) from calendar_workouts where state='planned' and scheduled_at>=now()),0::bigint,'what was ahead is cancelled');
select is((select state from calendar_workouts where id='b0000000-0000-4000-8006-000000000009'),'planned','a missed workout is not rewritten as cancelled');
select is((select count(*) from group_session_participants where removed_at is null),0::bigint,'and her place in the group is free');
select * from finish();
rollback;
