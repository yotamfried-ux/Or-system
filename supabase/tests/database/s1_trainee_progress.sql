-- The weights a trainee lifted, by exercise and month, and the choice not to see one's own weight.
begin;
create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
set local search_path=public,extensions;
select no_plan();
\set rel '9d000000-0000-4000-c000-000000000001'
\set other '9d000000-0000-4000-c000-000000000002'
\set ex1 '9d000000-0000-4000-e000-000000000001'
\set ex2 '9d000000-0000-4000-e000-000000000002'
\set t1 '{"sub":"9d000000-0000-4000-a000-000000000001","session_id":"9d000000-0000-4000-b000-000000000001","role":"authenticated"}'
\set c1 '{"sub":"9d000000-0000-4000-a000-000000000002","session_id":"9d000000-0000-4000-b000-000000000002","role":"authenticated"}'
\set t2 '{"sub":"9d000000-0000-4000-a000-000000000003","session_id":"9d000000-0000-4000-b000-000000000003","role":"authenticated"}'
\set c2 '{"sub":"9d000000-0000-4000-a000-000000000004","session_id":"9d000000-0000-4000-b000-000000000004","role":"authenticated"}'
\set stranger '{"sub":"9d000000-0000-4000-a000-000000000005","session_id":"9d000000-0000-4000-b000-000000000005","role":"authenticated"}'
insert into auth.users(id,email) select ('9d000000-0000-4000-a000-00000000000'||n)::uuid,'tp-'||n||'@example.test' from generate_series(1,5) n;
insert into auth.sessions(id,user_id) select ('9d000000-0000-4000-b000-00000000000'||n)::uuid,('9d000000-0000-4000-a000-00000000000'||n)::uuid from generate_series(1,5) n;
update public.profiles set role='coach' where id in ('9d000000-0000-4000-a000-000000000002','9d000000-0000-4000-a000-000000000004');
insert into public.coach_trainees(id,coach_id,trainee_id,active) values
  (:'rel','9d000000-0000-4000-a000-000000000002','9d000000-0000-4000-a000-000000000001',true),
  (:'other','9d000000-0000-4000-a000-000000000004','9d000000-0000-4000-a000-000000000003',true);
insert into public.exercises(id,coach_id,name,category) values (:'ex1','9d000000-0000-4000-a000-000000000002','press','x'),(:'ex2','9d000000-0000-4000-a000-000000000002','row','x');
-- Workouts without a program are enough here: the functions read sessions, exercises and sets. The rules for starting one are tested elsewhere.
set local session_replication_role=replica;
insert into public.calendar_workouts(id,relationship_id,scheduled_at,time_zone,state,kind)
  select ('9d000000-0000-4000-d000-00000000000'||n)::uuid,case when n=6 then :'other'::uuid else :'rel'::uuid end,'2026-10-01','Asia/Jerusalem','planned','coach' from generate_series(1,6) n;
insert into public.workout_sessions(id,relationship_id,calendar_workout_id,state,started_at,finished_at) values
  ('9d000000-0000-4000-f000-000000000001',:'rel','9d000000-0000-4000-d000-000000000001','completed','2026-10-07 10:00+03','2026-10-07 11:00+03'),
  ('9d000000-0000-4000-f000-000000000002',:'rel','9d000000-0000-4000-d000-000000000002','partial','2026-10-31 23:30+02','2026-11-01 00:30+02'),
  ('9d000000-0000-4000-f000-000000000003',:'rel','9d000000-0000-4000-d000-000000000003','completed','2026-12-23 10:00+02','2026-12-23 11:00+02'),
  ('9d000000-0000-4000-f000-000000000004',:'rel','9d000000-0000-4000-d000-000000000004','completed','2026-12-23 18:00+02','2026-12-23 19:00+02'),
  ('9d000000-0000-4000-f000-000000000005',:'rel','9d000000-0000-4000-d000-000000000005','active','2026-12-24 10:00+02',null),
  ('9d000000-0000-4000-f000-000000000006',:'other','9d000000-0000-4000-d000-000000000006','completed','2026-12-24 10:00+02','2026-12-24 11:00+02');
insert into public.workout_items(id,session_id,group_order,exercise_order,group_type,kind,prescribed_exercise_id,prescribed_display_name,prescribed_instructions,exercise_id,display_name,instructions)
  select ('9d000000-0000-4000-9000-00000000000'||n)::uuid,('9d000000-0000-4000-f000-00000000000'||n)::uuid,1,1,'regular','prescribed',:'ex2','row','',:'ex1','press','' from generate_series(1,6) n;
insert into public.workout_sets(session_id,item_id,ordinal,prescribed_reps,rest_seconds,completed,reps,weight_kg)
  select ('9d000000-0000-4000-f000-00000000000'||n)::uuid,('9d000000-0000-4000-9000-00000000000'||n)::uuid,o,10,60,done,case when done then 10 end,w
  from (values (1,1,true,8),(1,2,true,9.5),(1,3,false,30),(2,1,true,10),(3,1,true,14),(4,1,true,12),(4,2,true,0),(5,1,true,99),(6,1,true,77)) v(n,o,done,w);

set local session_replication_role=origin;
select ok(not has_function_privilege('anon','or_private.strength_months(uuid)','execute') and not has_function_privilege('anon','or_private.strength_days(uuid,uuid)','execute')
  and not has_function_privilege('anon','or_private.set_weight_hidden(uuid,boolean)','execute'),'nothing without signing in');
set local role authenticated;
set local request.jwt.claims=:'t1';
select results_eq(format('select name,month,heaviest,workouts,last_on,last_weight from or_private.strength_months(%L)',:'rel'),
  $$values ('press'::text,'2026-10-01'::date,9.5::numeric,1,'2026-12-23'::date,12::numeric),('press','2026-11-01','10',1,'2026-12-23','12'),('press','2026-12-01','14',2,'2026-12-23','12')$$,
  'completed sets of workouts that ended, by the local month, for the exercise that was done');
select results_eq(format('select day,weight from or_private.strength_days(%L,%L)',:'rel',:'ex1'),
  $$values ('2026-10-07'::date,9.5::numeric),('2026-11-01','10'),('2026-12-23','14')$$,'one weight for a day, oldest first');
select is_empty(format('select * from or_private.strength_days(%L,%L)',:'rel',:'ex2'),'the exercise that was swapped out was not done');
select lives_ok(format('select or_private.set_weight_hidden(%L,true)',:'rel'),'the trainee hides the weight');
select results_eq(format('select hide_weight,arm from public.trainee_preferences where relationship_id=%L',:'rel'),$$values (true,null::text)$$,'and it is kept');
select lives_ok(format('select or_private.set_measurement_side(%L,%L,%L)',:'rel','arm','left'),'another preference');
select results_eq(format('select hide_weight,arm from public.trainee_preferences where relationship_id=%L',:'rel'),$$values (true,'left'::text)$$,'leaves it as it is');
select throws_ok(format('select or_private.set_weight_hidden(%L,null)',:'rel'),'42501','relationship_unavailable','it is yes or no');
select throws_ok('update public.trainee_preferences set hide_weight=false','42501',null,'only through the function');
set local request.jwt.claims=:'c1';
select is((select count(*) from or_private.strength_months(:'rel')),3::bigint,'the coach of the trainee reads the same');
select throws_ok(format('select or_private.set_weight_hidden(%L,false)',:'rel'),'42501','relationship_unavailable','but does not choose for the trainee');
-- Another trainee, the coach of someone else, and a person without any relationship.
set local request.jwt.claims=:'t2';
select throws_ok(format('select * from or_private.strength_months(%L)',:'rel'),'42501','relationship_unavailable','another trainee: no months');
select throws_ok(format('select * from or_private.strength_days(%L,%L)',:'rel',:'ex1'),'42501','relationship_unavailable','no days');
select throws_ok(format('select or_private.set_weight_hidden(%L,false)',:'rel'),'42501','relationship_unavailable','no choice');
select is_empty(format('select * from public.trainee_preferences where relationship_id=%L',:'rel'),'and no preference');
set local request.jwt.claims=:'c2';
select throws_ok(format('select * from or_private.strength_months(%L)',:'rel'),'42501','relationship_unavailable','the coach of someone else: no months');
select throws_ok(format('select * from or_private.strength_days(%L,%L)',:'rel',:'ex1'),'42501','relationship_unavailable','no days');
select throws_ok(format('select or_private.set_weight_hidden(%L,false)',:'rel'),'42501','relationship_unavailable','no choice');
select is_empty(format('select * from public.trainee_preferences where relationship_id=%L',:'rel'),'and no preference');
set local request.jwt.claims=:'stranger';
select throws_ok(format('select * from or_private.strength_months(%L)',:'rel'),'42501','relationship_unavailable','a stranger: no months');
select throws_ok(format('select * from or_private.strength_days(%L,%L)',:'rel',:'ex1'),'42501','relationship_unavailable','no days');
select throws_ok(format('select or_private.set_weight_hidden(%L,false)',:'rel'),'42501','relationship_unavailable','no choice');
select throws_ok('select * from or_private.strength_months(null)','42501','relationship_unavailable','no relationship, no answer');
-- What the coach set stays the same whether the weight is hidden or not.
reset role;
insert into public.memberships(relationship_id,tier,starts_on,ends_on,initial_months) values(:'rel','basic',or_private.today()-20,or_private.today()+70,3);
insert into public.progress_metrics(relationship_id,measured_on,weight_kg) values(:'rel',or_private.today()-8,64);
set local role authenticated;
set local request.jwt.claims=:'t1';
select or_private.my_tracking(:'rel') as hidden \gset
select or_private.set_weight_hidden(:'rel',false);
select is(or_private.my_tracking(:'rel'),:'hidden'::jsonb,'the schedule of measuring does not depend on it');
set local request.jwt.claims=:'c1';
select is((select weight_kg from public.progress_metrics where relationship_id=:'rel'),64::numeric,'and the coach reads the weight');
select * from finish();
rollback;
