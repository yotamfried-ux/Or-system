-- Fixed weekdays of a program: they fill the calendar of the trainee, follow the program, and leave alone what somebody changed.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
select no_plan();

insert into auth.users(id, email) select ('c1000000-0000-4000-8000-00000000000'||n)::uuid, 'days-'||n||'@example.invalid' from generate_series(1,2) n;
update public.profiles set role = 'coach' where id = 'c1000000-0000-4000-8000-000000000001';
insert into auth.sessions(id,user_id) select ('c1000000-0000-4000-8001-00000000000'||n)::uuid, ('c1000000-0000-4000-8000-00000000000'||n)::uuid from generate_series(1,2) n;
insert into public.coach_trainees(id,coach_id,trainee_id) values ('c1000000-0000-4000-8002-000000000002','c1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000002');
create function pg_temp.actor(n text) returns void language sql as $$
 select set_config('request.jwt.claims', jsonb_build_object('sub', 'c1000000-0000-4000-8000-00000000000'||n, 'session_id', 'c1000000-0000-4000-8001-00000000000'||n)::text, true)
$$;
create function pg_temp.rel() returns uuid language sql immutable as $$ select 'c1000000-0000-4000-8002-000000000002'::uuid $$;
create function pg_temp.dow(n integer) returns integer language sql as $$ select extract(dow from or_private.today() + n)::integer $$;
create function pg_temp.workout(k text, i text, days jsonb) returns jsonb language sql as $$
 select jsonb_build_object('id','c1000000-0000-4000-8007-00000000000'||i,'key',k,'name','Workout '||i,'classification','other','groups',jsonb_build_array(jsonb_build_object('type','regular','exercises',
   jsonb_build_array(jsonb_build_object('exercise_id','c1000000-0000-4000-8003-000000000001','sets','[{"reps":8,"rest_seconds":60}]'::jsonb))))) || case when days is null then '{}' else jsonb_build_object('days',days) end
$$;
create function pg_temp.current() returns uuid[] language sql as $$ select coalesce(array_agg(id),'{}') from public.program_assignments where relationship_id=pg_temp.rel() and ended_at is null $$;
create function pg_temp.send(req text, source text, w jsonb) returns jsonb language plpgsql as $$
declare p record; rev integer;
begin
  select program_id, program_version into p from public.program_assignments where relationship_id=pg_temp.rel() and ended_at is null;
  rev := or_private.save_program_draft(pg_temp.rel(),0,gen_random_uuid(),'Plan','[{}]',false,source,case when source='current' then p.program_id end,case when source='current' then p.program_version end);
  return or_private.send_program_draft(('c1000000-0000-4000-8005-00000000000'||req)::uuid,pg_temp.rel(),rev,'Plan',w,false,pg_temp.current());
end $$;
create view pg_temp.ahead as select c.*, (timezone('Asia/Jerusalem',c.scheduled_at)::date - or_private.today()) as n from public.calendar_workouts c where c.relationship_id='c1000000-0000-4000-8002-000000000002';
grant select on pg_temp.ahead to authenticated;
grant execute on all functions in schema pg_temp to authenticated;
grant execute on function or_private.today() to authenticated;
set local role authenticated;
select pg_temp.actor('1');
do $$ begin perform save_exercise_v1('c1000000-0000-4000-8003-000000000001','Exercise','legs','{}','',''); end $$;

select throws_ok(format('select publish_program_v1(gen_random_uuid(),''Days'',0,jsonb_build_array(pg_temp.workout(''A'',''1'',%L)))',d),'PT422','invalid_program_workout','refused: '||d)
from unnest(array['[7]','[-1]','[1,1]','["1"]','[1.5]','{}','3','[null]']) d;
select is((publish_program_v1(gen_random_uuid(),'Days',0,jsonb_build_array(pg_temp.workout('A','1','[]'))) ).workouts #> '{0,days}',null,'no days is the same as nothing written');

-- Tomorrow and in three days, every week.
select is((pg_temp.send('1','new',jsonb_build_array(pg_temp.workout('A','1',jsonb_build_array(pg_temp.dow(1),pg_temp.dow(3))),pg_temp.workout('B','2',null)))->>'moved')::int,0,'the fixed days are not dates that were moved');
select results_eq('select count(*), min(n), max(n), bool_and(kind=''self'' and not has_time and state=''planned'' and workout_key=''A'' and fixed_day=or_private.today()+n) from pg_temp.ahead',
  $$values (24::bigint,1,80,true)$$,'both days, twelve weeks ahead, without an hour, and only of the workout that has days');
reset role;
select is(or_private.extend_fixed_days(),0,'a full calendar gets nothing twice');
select is((select count(*) from or_private.workout_changes where relationship_id=pg_temp.rel()),0::bigint,'and no message about each of them');
select is((select count(*) from public.notifications where kind='program_ready' and relationship_id=pg_temp.rel()),1::bigint,'one notice about the program');
delete from public.calendar_workouts where relationship_id=pg_temp.rel() and fixed_day>or_private.today()+70;
select is(or_private.extend_fixed_days(),4,'the daily job fills what came nearer');
set local role authenticated;

-- She moves one and cancels one.
select pg_temp.actor('2');
do $$ declare w record; begin
  select id, revision, scheduled_at into w from pg_temp.ahead where n=1; perform or_private.trainee_change_booking(w.id,w.revision,w.scheduled_at+interval '1 day',false);
  select id, revision into w from pg_temp.ahead where n=3; perform or_private.trainee_change_booking(w.id,w.revision,null,false);
end $$;
reset role;
select is(or_private.extend_fixed_days(),0,'what she moved or cancelled does not come back');
set local role authenticated;
select pg_temp.actor('1');

-- The same program with one day less: hers stay as she left them, everything else follows the program.
do $$ begin perform pg_temp.send('2','current',jsonb_build_array(pg_temp.workout('A','1',jsonb_build_array(pg_temp.dow(1))),pg_temp.workout('B','2',jsonb_build_array(pg_temp.dow(5))))); end $$;
select results_eq($$select workout_key, count(*) from pg_temp.ahead where state='planned' group by 1 order by 1$$,$$values ('A',12::bigint),('B',12::bigint)$$,'the days of the program as it is now');
select is((select array_agg(n order by n) from pg_temp.ahead where n<7 and state='planned' ),array[2,5],'the one she moved stands where she put it');
select is((select count(*) from pg_temp.ahead where state='planned' and assignment_id<>'c1000000-0000-4000-8005-000000000002'),0::bigint,'and belongs to the program of today');
select is((select count(*) from pg_temp.ahead where state='cancelled'),1::bigint,'nothing was cancelled on the way');

-- Without days again, and an end.
do $$ begin perform pg_temp.send('3','current',jsonb_build_array(pg_temp.workout('A','1',null),pg_temp.workout('B','2',jsonb_build_array(pg_temp.dow(5))))); end $$;
select results_eq($$select workout_key, count(*) from pg_temp.ahead where state='planned' group by 1 order by 1$$,$$values ('A',1::bigint),('B',12::bigint)$$,'days that were taken off leave the calendar');
do $$ begin perform or_private.end_program_assignment_v1('c1000000-0000-4000-8005-000000000003'); end $$;
select is((select count(*) from pg_temp.ahead where state='planned'),0::bigint,'a program that ended leaves nothing ahead');
select is((select count(*) from pg_temp.ahead),2::bigint,'and no row of cancelled days');

-- The days stop where the coaching ends.
reset role;
insert into public.memberships(relationship_id,tier,starts_on,ends_on,initial_months,status) values (pg_temp.rel(),'basic',or_private.today()-75,or_private.today()+15,3,'active');
set local role authenticated;
do $$ begin perform pg_temp.send('4','new',jsonb_build_array(pg_temp.workout('A','1',jsonb_build_array(pg_temp.dow(1))))); end $$;
select is((select array_agg(n order by n) from pg_temp.ahead where state='planned'),array[8],'until the day the membership ends');
select * from finish();
rollback;
