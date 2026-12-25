-- Where the calendar meets the rest: a program that takes over booked dates, the closed days that other parts read, and mail about a move.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
select no_plan();
create function pg_temp.id(n integer) returns uuid language sql immutable as $$ select ('c3c00000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid $$;
create function pg_temp.day(n integer) returns date language sql stable as $$ select timezone('Asia/Jerusalem',now())::date + n $$;
create function pg_temp.at(n integer, h time) returns timestamptz language sql stable as $$ select timezone('Asia/Jerusalem', pg_temp.day(n) + h) $$;
create function pg_temp.actor(n integer) returns void language sql as $$ select set_config('request.jwt.claims', jsonb_build_object('sub',pg_temp.id(n),'session_id',pg_temp.id(n),'role','authenticated')::text, true) $$;
create function pg_temp.shape(p uuid) returns text language sql as $$
  select concat_ws(' ', state, kind, duration_minutes, has_time::text, to_char(timezone('Asia/Jerusalem',scheduled_at),'HH24:MI')) from calendar_workouts where id = p $$;
-- 1 the coach, 2 personal, 3 basic.
insert into auth.users(id,email,email_confirmed_at) select pg_temp.id(n),'together'||n||'@example.invalid',now() from generate_series(1,3) n;
update profiles set role='coach' where id=pg_temp.id(1);
insert into auth.sessions(id,user_id) select pg_temp.id(n),pg_temp.id(n) from generate_series(1,3) n;
insert into or_private.owner_grants(profile_id) values (pg_temp.id(1));
insert into coach_trainees(id,coach_id,trainee_id) values (pg_temp.id(12),pg_temp.id(1),pg_temp.id(2)),(pg_temp.id(13),pg_temp.id(1),pg_temp.id(3));
insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months) values
 (pg_temp.id(12),'personal',pg_temp.day(-90),pg_temp.day(90),3),(pg_temp.id(13),'basic',pg_temp.day(-90),pg_temp.day(90),3);
create function pg_temp.closed_since(d date) returns jsonb language sql security definer as $$ select jsonb_agg(x order by x) from or_private.closed_days(d,pg_temp.day(0)) x $$;
grant execute on all functions in schema pg_temp to authenticated;
insert into business_setting_versions(id,category,version,state,settings,effective_from,change_reason,published_at)
 select pg_temp.id(90),'booking',coalesce(max(version),0)+1,'published',or_private.validate_settings('booking',
  jsonb_build_object('exception_dates',jsonb_build_array(pg_temp.day(-100),pg_temp.day(-9),pg_temp.day(-8),pg_temp.day(0),pg_temp.day(6)))),now(),'synthetic',now()
 from business_setting_versions where category='booking';

set local role authenticated;
select pg_temp.actor(1);
create function pg_temp.recipe() returns jsonb language sql as $$ select format('[{"id":"%s","key":"A","name":"Legs","classification":"other","groups":[{"type":"regular","exercises":[{"exercise_id":"%s","sets":[{"reps":8,"rest_seconds":60}]}]}]}]',pg_temp.id(22),pg_temp.id(20))::jsonb $$;
do $$ begin
  perform save_exercise_v1(pg_temp.id(20),'Squat','legs','{}','','');
  perform publish_program_v1(pg_temp.id(21),'Strength',0,pg_temp.recipe());
  perform assign_program_v1(pg_temp.id(32),pg_temp.id(12),pg_temp.id(21),1);
  perform assign_program_v1(pg_temp.id(33),pg_temp.id(13),pg_temp.id(21),1);
end $$;

-- 1. Booking. The coach books on a closed day; a trainee cannot move there.
select ok(or_private.calendar_book(array[pg_temp.id(41)],pg_temp.id(32),'A',array[pg_temp.at(6,'10:00')],'coach',45,true,false) ? 'undo','the coach books on a closed day');
select ok(or_private.calendar_book(array[pg_temp.id(42)],pg_temp.id(33),'A',array[pg_temp.at(6,'23:59')],'self',60,false,false) ? 'undo','and a workout alone without an hour');
select ok(or_private.calendar_book(array[pg_temp.id(43)],pg_temp.id(32),'A',array[pg_temp.at(4,'12:00')],'coach',60,true,false) ? 'undo','and one on an open day');
select pg_temp.actor(2);
select throws_ok(format('select or_private.trainee_change_booking(%L,0,%L,false)',pg_temp.id(43),pg_temp.at(6,'15:00')),'PT409','booking_date_unavailable','the trainee does not move to the closed day');
select is(or_private.trainee_booking_options(pg_temp.id(43),pg_temp.day(6))->>'day','booking_date_unavailable','and her screen says so');

-- 2. A new version of the program takes the dates over, as they were.
select pg_temp.actor(1);
do $$ declare n integer; r integer; begin
  for n in 2..3 loop
    r := or_private.save_program_draft(pg_temp.id(10+n),0,gen_random_uuid(),'Next',pg_temp.recipe(),false,'current',pg_temp.id(21),1);
    perform or_private.send_program_draft(pg_temp.id(50+n),pg_temp.id(10+n),r,'Next',(select jsonb_agg(w) from program_versions v,jsonb_array_elements(v.workouts) w where v.program_id=pg_temp.id(21) and v.version=1),false,array[pg_temp.id(30+n)]);
  end loop;
end $$;
select is(array(select assignment_id from calendar_workouts where id in (pg_temp.id(41),pg_temp.id(42),pg_temp.id(43)) order by id),array[pg_temp.id(52),pg_temp.id(53),pg_temp.id(52)],'the booked dates belong to the new program');
select is(array(select pg_temp.shape(pg_temp.id(n)) from generate_series(41,43) n),'{planned coach 45 true 10:00,planned self 60 false 23:59,planned coach 60 true 12:00}'::text[],'with the kind, the length and the missing hour they had');

-- 3. One list of closed days.
select is(or_private.contact_facts()->'closed',pg_temp.closed_since(pg_temp.day(-70)),'who to contact reads the closed days of the calendar');
select is(or_private.contact_facts()->'closed',jsonb_build_array(pg_temp.day(-9),pg_temp.day(-8),pg_temp.day(0)),'the ones that have passed too');

-- 4. Mail about a move. Everything so far is behind us, and the job runs at noon.
reset role;
create temp table noon as select pg_temp.at(1,'12:00') as t;
create function pg_temp.run(p_after interval) returns integer language plpgsql as $$
begin
  update or_private.workout_changes set last_at = (select t from noon) - p_after, first_at = (select t from noon) - p_after;
  return auth.stage_workout_changes(100,(select t from noon));
end $$;
create function pg_temp.mails() returns bigint language sql as $$ select count(*) from auth.email_outbox where kind='workout_change' and user_id in (pg_temp.id(2),pg_temp.id(3)) $$;
create temp table said(v jsonb);
create function pg_temp.drag(p uuid, p_day integer, p_time time) returns void language sql as $$
  insert into said select or_private.calendar_change(id,revision,'one',pg_temp.day(p_day),p_time,kind,duration_minutes,true) from calendar_workouts where id=p $$;
select pg_temp.run('6 minutes');
select is(pg_temp.mails(),0::bigint,'booking and sending a program send no mail about a move');
delete from or_private.workout_changes;
select pg_temp.drag(pg_temp.id(43),5,'12:00');
select pg_temp.run('4 minutes');
select is(pg_temp.mails(),0::bigint,'four minutes after a drag nothing has left');
select pg_temp.run('5 minutes');
select pg_temp.run('9 minutes');
select is(pg_temp.mails(),1::bigint,'after five there is one mail, and it stays one');
select pg_temp.drag(pg_temp.id(43),3,'09:00');
select pg_temp.drag(pg_temp.id(43),3,'11:00');
select pg_temp.run('6 minutes');
select is(pg_temp.mails(),2::bigint,'two drags one after the other are one more');
delete from said;
select pg_temp.drag(pg_temp.id(43),7,'16:00');
select is(or_private.calendar_undo((select v->'undo' from said)),1,'a drag is taken back');
select pg_temp.run('6 minutes');
select is(pg_temp.mails(),2::bigint,'and sends nothing');
select is(pg_temp.shape(pg_temp.id(43)),'planned coach 60 true 11:00','the workout stands where it stood');
select * from finish();
rollback;
