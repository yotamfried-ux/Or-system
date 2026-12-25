-- The coach's calendar: kind and length, overlap with the next free time, change, cancel, restore and undo.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
select no_plan();
insert into auth.users(id, email) select ('c0c00000-0000-4000-8000-00000000000'||n)::uuid, 'cal'||n||'@example.invalid' from generate_series(1,5) n;
update public.profiles set role = 'coach' where id in ('c0c00000-0000-4000-8000-000000000001','c0c00000-0000-4000-8000-000000000005');
update public.profiles set display_name = 'Noa' where id = 'c0c00000-0000-4000-8000-000000000002';
insert into auth.sessions(id,user_id) select ('c0c00000-0000-4000-8001-00000000000'||n)::uuid, ('c0c00000-0000-4000-8000-00000000000'||n)::uuid from generate_series(1,5) n;
insert into or_private.owner_grants(profile_id) values ('c0c00000-0000-4000-8000-000000000001');
-- 2 personal, 3 group, 4 basic, all of coach 1. Coach 5 has nobody.
insert into public.coach_trainees(id,coach_id,trainee_id)
 select ('c0c00000-0000-4000-8002-00000000000'||n)::uuid, 'c0c00000-0000-4000-8000-000000000001', ('c0c00000-0000-4000-8000-00000000000'||n)::uuid from generate_series(2,4) n;
insert into public.memberships(relationship_id,tier,starts_on,ends_on,initial_months)
 select ('c0c00000-0000-4000-8002-00000000000'||n)::uuid, t, or_private.today() - 1, or_private.today() + 60, 3 from (values (2,'personal'),(3,'group'),(4,'basic')) v(n,t);
create function pg_temp.actor(n integer) returns void language sql as $$
 select set_config('request.jwt.claims', jsonb_build_object('sub','c0c00000-0000-4000-8000-00000000000'||n,'session_id','c0c00000-0000-4000-8001-00000000000'||n)::text, true) $$;
create function pg_temp.at(n integer, h time default '10:00') returns timestamptz language sql as $$ select timezone('Asia/Jerusalem', (timezone('Asia/Jerusalem',now())::date + n) + h) $$;
create function pg_temp.day(n integer) returns date language sql as $$ select timezone('Asia/Jerusalem',now())::date + n $$;
create function pg_temp.w(n integer) returns uuid language sql immutable as $$ select ('c0c00000-0000-4000-8006-0000000000'||lpad(n::text,2,'0'))::uuid $$;
create function pg_temp.a(n integer) returns uuid language sql immutable as $$ select ('c0c00000-0000-4000-8005-00000000000'||n)::uuid $$;
create function pg_temp.row_is(p_id uuid) returns text language sql as $$
 select concat_ws(' ', state, kind, duration_minutes, has_time, to_char(timezone('Asia/Jerusalem',scheduled_at),'HH24:MI'), 'r'||revision) from public.calendar_workouts where id = p_id $$;
grant execute on all functions in schema pg_temp to authenticated;
create temp table kept(k text primary key, v jsonb); grant all on kept to authenticated;
set local role authenticated;
do $$ begin
  perform pg_temp.actor(1);
  perform save_exercise_v1('c0c00000-0000-4000-8003-000000000001','Squat','legs','{}','','');
  perform publish_program_v1('c0c00000-0000-4000-8004-000000000001','Strength',0,'[{"key":"A","name":"Legs","classification":"other","groups":[{"type":"regular","exercises":[{"exercise_id":"c0c00000-0000-4000-8003-000000000001","sets":[{"reps":8,"rest_seconds":60}]}]}]}]');
  for n in 2..4 loop perform assign_program_v1(pg_temp.a(n),('c0c00000-0000-4000-8002-00000000000'||n)::uuid,'c0c00000-0000-4000-8004-000000000001',1); end loop;
end $$;

-- The previous version of the application names neither kind nor length.
do $$ begin
  perform schedule_workout_v1(pg_temp.w(1),pg_temp.a(2),'A',pg_temp.at(20),'Asia/Jerusalem');
  perform schedule_workout_v1(pg_temp.w(2),pg_temp.a(3),'A',pg_temp.at(20,'12:00'),'Asia/Jerusalem');
  perform schedule_workout_v1(pg_temp.w(3),pg_temp.a(4),'A',pg_temp.at(20),'Asia/Jerusalem');
  perform schedule_workout_v1(pg_temp.w(4),pg_temp.a(2),'A',pg_temp.at(90),'Asia/Jerusalem');
end $$;
select is(array(select kind from calendar_workouts where id in (pg_temp.w(1),pg_temp.w(2),pg_temp.w(3),pg_temp.w(4)) order by id),'{coach,coach,self,coach}'::text[],
 'an old booking gets its kind from the membership, also after its end');
select is((select min(duration_minutes)||' '||max(duration_minutes)||' '||bool_and(has_time) from calendar_workouts),'60 60 true','and an hour of length');

-- Booking, with overlap.
select is(or_private.calendar_book(array[pg_temp.w(10)],pg_temp.a(2),'A',array[pg_temp.at(3)],'coach',45,true,false)#>>'{undo,0,state}','cancelled','a booking comes with its undo');
select is(pg_temp.row_is(pg_temp.w(10)),'planned coach 45 t 10:00 r0','it has the length and the kind');
select is(or_private.calendar_book(array[pg_temp.w(11)],pg_temp.a(3),'A',array[pg_temp.at(3,'10:30')],'coach',60,true,false)->'busy',
 jsonb_build_object('own',false,'at',pg_temp.at(3),'minutes',45,'name','Noa','wanted',pg_temp.at(3,'10:30'),'next',pg_temp.at(3,'10:45')),'an overlap names who is there and the next free time');
select is(pg_temp.row_is(pg_temp.w(11)),null,'and books nothing');
select ok(or_private.calendar_book(array[pg_temp.w(11)],pg_temp.a(3),'A',array[pg_temp.at(3,'10:45')],'coach',60,true,false) ? 'undo','directly after it is free');
select ok(or_private.calendar_book(array[pg_temp.w(12)],pg_temp.a(4),'A',array[pg_temp.at(3)],'self',60,true,false) ? 'undo','a workout alone never needs the coach');
select ok((or_private.calendar_book(array[pg_temp.w(13)],pg_temp.a(4),'A',array[pg_temp.at(3,'10:30')],'self',60,true,false)#>>'{busy,own}')::boolean,'but the same trainee twice at once is pointed out');
select ok(or_private.calendar_book(array[pg_temp.w(13)],pg_temp.a(4),'A',array[pg_temp.at(3,'10:30')],'self',60,true,true) ? 'undo','and may still be booked');
select ok(or_private.calendar_book(array[pg_temp.w(14)],pg_temp.a(4),'A',array[pg_temp.at(5,'23:59')],'self',60,false,false) ? 'undo','a day without an hour');
select throws_ok($$select or_private.calendar_book(array[gen_random_uuid()],pg_temp.a(2),'A',array[pg_temp.at(5)],'coach',60,false,false)$$,'PT422','workout_time_required','a workout with the coach has an hour');
select throws_ok($$select or_private.calendar_book(array[gen_random_uuid()],pg_temp.a(2),'A',array[pg_temp.at(5)],'coach',10,true,false)$$,'PT422','invalid_workout_schedule','ten minutes are refused');
select throws_ok($$select or_private.calendar_book(array[gen_random_uuid()],pg_temp.a(2),'A',array[now()-interval '1 hour'],'coach',60,true,true)$$,'PT422','invalid_workout_schedule','so is the past');
select ok(or_private.calendar_book(array[pg_temp.w(10)],pg_temp.a(2),'A',array[pg_temp.at(3)],'coach',45,true,false) ? 'undo','the same request again is accepted');

-- A weekly series: change, conflict in one of the weeks, undo of all.
do $$ begin perform or_private.calendar_book(array[pg_temp.w(20),pg_temp.w(21),pg_temp.w(22)],pg_temp.a(2),'A',array[pg_temp.at(4),pg_temp.at(11),pg_temp.at(18)],'coach',60,true,false); end $$;
insert into kept values ('series', or_private.calendar_change(pg_temp.w(21),0,'following',pg_temp.day(12),'12:00','coach',90,false));
select is(array(select pg_temp.row_is(pg_temp.w(n)) from generate_series(20,22) n),'{planned coach 60 t 10:00 r0,planned coach 90 t 12:00 r1,planned coach 90 t 12:00 r1}'::text[],'this one and the following ones change together');
select is((select timezone('Asia/Jerusalem',scheduled_at)::date - pg_temp.day(0) from calendar_workouts where id=pg_temp.w(22)),19,'by the same number of days');
select is(or_private.calendar_undo((select v->'undo' from kept where k='series')),2,'one undo');
select is(array(select pg_temp.row_is(pg_temp.w(n)) from generate_series(20,22) n),'{planned coach 60 t 10:00 r0,planned coach 60 t 10:00 r2,planned coach 60 t 10:00 r2}'::text[],'puts all of them back');
select throws_ok($$select or_private.calendar_undo((select v->'undo' from kept where k='series'))$$,'PT409','undo_changed_since','an undo works once');
insert into kept values ('all', or_private.calendar_cancel(pg_temp.w(20),0,'all'));
select is((select count(*) from calendar_workouts where series_id=pg_temp.w(20) and state='cancelled'),3::bigint,'the whole series is cancelled');
do $$ begin perform or_private.calendar_restore(pg_temp.w(21),3,false); end $$;
select throws_ok($$select or_private.calendar_undo((select v->'undo' from kept where k='all'))$$,'PT409','undo_changed_since','all or nothing: one row changed since');
select is((select count(*) from calendar_workouts where series_id=pg_temp.w(20) and state='cancelled'),2::bigint,'so the others stay cancelled');
select ok(or_private.calendar_change(pg_temp.w(21),4,'one',pg_temp.day(3),'10:15','coach',60,false) ? 'busy','a change checks the coach''s time');
select is(pg_temp.row_is(pg_temp.w(21)),'planned coach 60 t 10:00 r4','and leaves the row alone');
select throws_ok($$select or_private.calendar_change(pg_temp.w(21),3,'one',pg_temp.day(6),'10:15','coach',60,false)$$,'PT409','calendar_revision_or_state_conflict','an old screen is refused');

-- Restoring.
insert into kept values ('one', or_private.calendar_cancel(pg_temp.w(10),0,'one'));
do $$ begin perform or_private.calendar_book(array[pg_temp.w(15)],pg_temp.a(3),'A',array[pg_temp.at(3,'09:30')],'coach',60,true,false); end $$;
select ok(or_private.calendar_restore(pg_temp.w(10),1,false) ? 'busy','a cancelled workout does not come back over another one unnoticed');
select ok(or_private.calendar_restore(pg_temp.w(10),1,true) ? 'undo','but it may');
select is(pg_temp.row_is(pg_temp.w(10)),'planned coach 45 t 10:00 r2','it is back');

-- Kind and hour.
select ok(or_private.calendar_change(pg_temp.w(21),4,'one',pg_temp.day(6),null,'self',60,false) ? 'undo','a workout alone needs no hour');
select is(pg_temp.row_is(pg_temp.w(21)),'planned self 60 f 23:59 r5','it stands on the day');
select throws_ok($$select or_private.calendar_change(pg_temp.w(21),5,'one',pg_temp.day(6),null,'coach',60,false)$$,'PT422','workout_time_required','with the coach it needs one');

-- Groups.
select ok(or_private.calendar_book_group('c0c00000-0000-4000-8007-000000000001','Morning',pg_temp.at(3,'10:30'),75,false) ? 'busy','a group needs the coach too');
select is(or_private.calendar_book_group('c0c00000-0000-4000-8007-000000000001','Morning',pg_temp.at(7),75,false)#>>'{undo,0,state}','cancelled','booked where she is free');
do $$ begin perform enroll_group_session_v1('c0c00000-0000-4000-8007-000000000001',pg_temp.a(3),'A',pg_temp.w(99)); end $$;
select is((select concat_ws(' ',kind,duration_minutes) from calendar_workouts c join group_session_participants p on p.calendar_workout_id=c.id),'coach 75','a participant has the length of the group');
select is(or_private.calendar_book(array[gen_random_uuid()],pg_temp.a(2),'A',array[pg_temp.at(7,'11:00')],'coach',60,true,false)#>>'{busy,name}','Morning','the group is named once');
insert into kept values ('group', or_private.calendar_change_group('c0c00000-0000-4000-8007-000000000001',0,pg_temp.at(8),60,false));
select is((select g.scheduled_at=pg_temp.at(8) and c.scheduled_at=g.scheduled_at and c.duration_minutes=60 from group_sessions g, calendar_workouts c join group_session_participants p on p.calendar_workout_id=c.id),true,'the group and its people move together');
do $$ begin perform or_private.calendar_undo((select v->'undo' from kept where k='group')); end $$;
select is((select g.scheduled_at=pg_temp.at(7) and c.scheduled_at=g.scheduled_at and c.duration_minutes=75 from group_sessions g, calendar_workouts c join group_session_participants p on p.calendar_workout_id=c.id),true,'and come back together');
insert into kept select 'left', or_private.calendar_leave_group('c0c00000-0000-4000-8007-000000000001',calendar_workout_id) from group_session_participants;
select is((select count(*) from group_session_participants where removed_at is null),0::bigint,'taken out');
do $$ begin perform or_private.calendar_undo((select v->'undo' from kept where k='left')); end $$;
select is((select c.state from group_session_participants p join calendar_workouts c on c.id=p.calendar_workout_id where removed_at is null),'planned','and back in');
insert into kept values ('nogroup', or_private.calendar_cancel_group('c0c00000-0000-4000-8007-000000000001',2));
do $$ begin perform or_private.calendar_undo((select v->'undo' from kept where k='nogroup')); end $$;
select is((select g.state||' '||c.state from group_sessions g, calendar_workouts c join group_session_participants p on p.calendar_workout_id=c.id),'planned planned','a cancelled group comes back with its people');
select throws_ok(format('select or_private.calendar_undo(%L)',jsonb_build_array(jsonb_build_object('id',calendar_workout_id,'revision',c.revision,'state','planned','at',pg_temp.at(9)))),'PT409','undo_changed_since','nobody is moved away from the group') from group_session_participants p join calendar_workouts c on c.id=p.calendar_workout_id;

-- Rules bind the trainee, not the coach. A closed day binds nobody who trains alone.
do $$ begin
  perform save_business_setting_draft_v1('c0c00000-0000-4000-8008-000000000001','booking',null,jsonb_build_object('session_minutes',50,'exception_dates',jsonb_build_array(pg_temp.day(9)),'modes','{"personal":{"horizon_days":15,"availability":{"0":[["08:00","12:00"]],"1":[["08:00","12:00"]],"2":[["08:00","12:00"]],"3":[["08:00","12:00"]],"4":[["08:00","12:00"]],"5":[["08:00","12:00"]],"6":[["08:00","12:00"]]}}}'::jsonb));
  perform publish_business_setting_v1('c0c00000-0000-4000-8008-000000000001',0,now(),'test');
end $$;
select ok(or_private.calendar_book(array[pg_temp.w(30)],pg_temp.a(3),'A',array[pg_temp.at(9,'20:00')],'coach',60,true,false) ? 'undo','the coach books on her closed day, outside her hours');
select ok(or_private.calendar_book(array[pg_temp.w(31)],pg_temp.a(4),'A',array[pg_temp.at(10)],'self',60,true,false) ? 'undo','a workout alone');
do $$ begin perform pg_temp.actor(3); end $$;
select throws_ok($$select or_private.trainee_change_booking(pg_temp.w(30),0,pg_temp.at(10,'11:30'),false)$$,'PT409','outside_availability','the whole workout has to fit in the working hours');
select throws_ok($$select or_private.trainee_change_booking(pg_temp.w(30),0,pg_temp.at(9),false)$$,'PT409','booking_date_unavailable','the closed day binds the trainee');
select throws_ok($$select or_private.trainee_change_booking(pg_temp.w(30),0,pg_temp.at(3,'10:30'),false)$$,'PT409','coach_time_taken','and so does the coach''s taken time');
select is(or_private.trainee_booking_options(pg_temp.w(30),pg_temp.day(9))->>'day','booking_date_unavailable','the screen says the same');
select ok(not or_private.trainee_booking_options(pg_temp.w(30),pg_temp.day(3))->'times' ? '10:30' and or_private.trainee_booking_options(pg_temp.w(30),pg_temp.day(10))->'times' ? '11:00','and offers only hours that work');
do $$ begin perform pg_temp.actor(4); end $$;
select lives_ok($$select or_private.trainee_change_booking(pg_temp.w(31),0,pg_temp.at(9,'22:00'),false)$$,'alone she trains whenever she likes');
select throws_ok($$select or_private.trainee_booking_options(pg_temp.w(30),pg_temp.day(9))$$,'PT404','calendar_workout_not_found','nobody reads another trainee''s workout');
do $$ begin perform pg_temp.actor(5); end $$;
select throws_ok($$select or_private.calendar_change(pg_temp.w(21),5,'one',pg_temp.day(6),'10:00','coach',60,true)$$,'PT404','calendar_workout_not_found','another coach changes nothing');
select throws_ok($$select or_private.calendar_undo((select v->'undo' from kept where k='one'))$$,'PT404','calendar_workout_not_found','and undoes nothing');
select throws_ok($$select or_private.calendar_book(array[gen_random_uuid()],pg_temp.a(2),'A',array[pg_temp.at(6)],'coach',60,true,true)$$,'PT404','assignment_not_found','and books nothing');
do $$ begin perform pg_temp.actor(1); end $$;
select throws_ok($$select save_business_setting_draft_v1(gen_random_uuid(),'booking',null,'{"session_minutes":5}')$$,'22023','invalid_settings','the usual length is checked');
reset role;
select is(array(select or_private.closed_days(pg_temp.day(0),pg_temp.day(30))),array[pg_temp.day(9)],'closed days in a range');
-- A newer program version only changes which program a row belongs to.
select lives_ok($$update calendar_workouts set workout_key='A', revision=revision+1 where id=pg_temp.w(31)$$,'a row may follow a newer program');
update calendar_workouts set scheduled_at=pg_temp.at(5,'10:00') where id=pg_temp.w(14);
select ok((select has_time from calendar_workouts where id=pg_temp.w(14)),'moved to an hour, it has one');
update calendar_workouts set scheduled_at=pg_temp.at(6,'23:59') where id=pg_temp.w(14);
select ok((select not has_time from calendar_workouts where id=pg_temp.w(14)),'and the last minute of a day means none');
select * from finish();
rollback;
