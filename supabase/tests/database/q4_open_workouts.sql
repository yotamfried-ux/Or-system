-- A workout with Or without a program: booked, changed, marked by the coach, and counted wherever a workout counts.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
select no_plan();
create function pg_temp.id(k integer, n integer) returns uuid language sql immutable as $$ select format('d4c00000-0000-4000-80%s-0000000000%s', lpad(k::text,2,'0'), lpad(n::text,2,'0'))::uuid $$;
create function pg_temp.w(n integer) returns uuid language sql immutable as $$ select pg_temp.id(6,n) $$;
create function pg_temp.at(n integer, h time default '10:00') returns timestamptz language sql stable security definer as $$ select timezone('Asia/Jerusalem', (or_private.today() + n) + h) $$;
create function pg_temp.day(n integer) returns date language sql stable security definer as $$ select or_private.today() + n $$;
create function pg_temp.actor(n integer) returns void language sql as $$
 select set_config('request.jwt.claims', jsonb_build_object('sub',pg_temp.id(0,n),'session_id',pg_temp.id(1,n))::text, true) $$;
create function pg_temp.left_over(n integer) returns integer language sql as $$ select remaining_sessions from memberships where relationship_id=pg_temp.id(2,n) $$;
-- As if the days had passed. The clock of a test cannot be moved, the workout can.
create function pg_temp.passed(p_id uuid, p_at timestamptz) returns void language plpgsql security definer as $$
begin
  alter table public.calendar_workouts disable trigger user;
  update public.calendar_workouts set scheduled_at = p_at where id = p_id;
  alter table public.calendar_workouts enable trigger user;
end $$;
grant execute on all functions in schema pg_temp to authenticated;
-- 1 the coach, 2 personal without a program, 3 personal with sessions, 4 and 5 group, 6 basic, 7 another coach.
insert into auth.users(id,email) select pg_temp.id(0,n),'open'||n||'@example.invalid' from generate_series(1,7) n;
update profiles set role='coach' where id in (pg_temp.id(0,1),pg_temp.id(0,7));
update profiles set display_name='Noa '||right(id::text,1) where id in (pg_temp.id(0,4),pg_temp.id(0,5));
insert into auth.sessions(id,user_id) select pg_temp.id(1,n),pg_temp.id(0,n) from generate_series(1,7) n;
insert into or_private.owner_grants(profile_id) values (pg_temp.id(0,1));
insert into coach_trainees(id,coach_id,trainee_id) select pg_temp.id(2,n),pg_temp.id(0,1),pg_temp.id(0,n) from generate_series(2,6) n;
insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months,initial_sessions,remaining_sessions)
 select pg_temp.id(2,n),t,or_private.today()-30,or_private.today()+90,3,s,s from (values (2,'personal',null),(3,'personal',2),(4,'group',null),(5,'group',null),(6,'basic',null)) v(n,t,s);
create temp table kept(k text primary key, v jsonb); grant all on kept to authenticated;
set local role authenticated;
do $$ begin
  perform pg_temp.actor(1);
  perform save_exercise_v1(pg_temp.id(3,1),'Squat','legs','{}','','');
  perform publish_program_v1(pg_temp.id(4,1),'Strength',0,format('[{"key":"A","name":"Legs","classification":"other","groups":[{"type":"regular","exercises":[{"exercise_id":"%s","sets":[{"reps":8,"rest_seconds":60}]}]}]}]',pg_temp.id(3,1))::jsonb);
  perform assign_program_v1(pg_temp.id(5,4),pg_temp.id(2,4),pg_temp.id(4,1),1);
end $$;

-- Booking.
select is(or_private.calendar_book_open(array[pg_temp.w(1)],pg_temp.id(2,2),array[pg_temp.at(3)],50,false)#>>'{undo,0,state}','cancelled','booked for a person without a program, with its undo');
select is((select concat_ws(' ',state,kind,duration_minutes,coalesce(workout_key,'none')) from calendar_workouts where id=pg_temp.w(1)),'planned coach 50 none','with the coach');
select ok(or_private.calendar_book_open(array[pg_temp.w(1)],pg_temp.id(2,2),array[pg_temp.at(3)],50,false) ? 'undo','the same request again is one workout');
select is(or_private.calendar_book_open(array[pg_temp.w(2)],pg_temp.id(2,3),array[pg_temp.at(3,'10:20')],60,false)#>>'{busy,next}',(select to_jsonb(pg_temp.at(3,'11:00'))#>>'{}'),'the coach''s time is checked');
select ok(or_private.calendar_book_open(array[pg_temp.w(3),pg_temp.w(4)],pg_temp.id(2,3),array[pg_temp.at(4),pg_temp.at(11)],60,false) ? 'undo','a weekly series');
select is((select count(*) from calendar_workouts where series_id=pg_temp.w(3)),2::bigint,'of two');
select throws_ok($$select or_private.calendar_book_open(array[pg_temp.w(5)],pg_temp.id(2,2),array[pg_temp.at(5)],14,false)$$,'PT422','invalid_workout_schedule','fourteen minutes are refused');
select ok(or_private.calendar_book_open(array[pg_temp.w(5)],pg_temp.id(2,2),array[pg_temp.at(5)],240,false) ? 'undo','four hours are not');
select throws_ok($$select or_private.calendar_book_open(array[gen_random_uuid()],pg_temp.id(2,2),array[now()-interval '1 day'],60,true)$$,'PT422','invalid_workout_schedule','the past is refused');
select throws_ok($$select or_private.calendar_change(pg_temp.w(1),0,'one',pg_temp.day(3),'10:00','self',50,false)$$,'PT422','self_workout_needs_program','alone, a trainee needs a program');
select ok(or_private.calendar_change(pg_temp.w(1),0,'one',pg_temp.day(3),'12:00','coach',60,false) ? 'undo','it is moved like any other');
select ok(or_private.calendar_cancel(pg_temp.w(1),1,'one') ? 'undo','and cancelled');
select ok(or_private.calendar_restore(pg_temp.w(1),2,false) ? 'undo','and restored');
do $$ begin perform pg_temp.actor(7); end $$;
select throws_ok($$select or_private.calendar_book_open(array[gen_random_uuid()],pg_temp.id(2,2),array[pg_temp.at(6)],60,true)$$,'42501','relationship_unavailable','another coach books nothing');
select throws_ok($$select or_private.calendar_mark(pg_temp.w(1),3,true)$$,'PT404','calendar_workout_not_found','and marks nothing');
do $$ begin perform pg_temp.actor(2); end $$;
select throws_ok($$select or_private.calendar_mark(pg_temp.w(1),3,true)$$,'PT404','calendar_workout_not_found','neither does the trainee');
select is((select count(*) from calendar_workouts where id=pg_temp.w(1)),1::bigint,'who sees it');
select throws_ok($$select open_workout_v1(pg_temp.w(1))$$,'PT409','workout_without_program','and has nothing to start');

-- Took place, or did not.
do $$ begin perform pg_temp.actor(1); end $$;
select throws_ok($$select or_private.calendar_mark(pg_temp.w(3),0,true)$$,'PT409','workout_still_ahead','not before its day');
do $$ begin perform pg_temp.passed(pg_temp.w(3), pg_temp.at(-2)); end $$;
select is(or_private.calendar_mark(pg_temp.w(3),0,true),1::bigint,'took place');
select is(or_private.calendar_mark(pg_temp.w(3),0,true),1::bigint,'pressed twice, said once');
select is((select state from calendar_workouts where id=pg_temp.w(3)),'completed','it is done');
select is((select finished_at-started_at from workout_sessions where calendar_workout_id=pg_temp.w(3)),interval '1 hour','with a record of its length');
select is(pg_temp.left_over(3),1,'one session of the package');
select is(or_private.calendar_mark(pg_temp.w(3),1,null),2::bigint,'taken back');
select is(pg_temp.left_over(3)||' '||(select count(*) from workout_sessions where calendar_workout_id=pg_temp.w(3)),'2 0','the session and the record too');
select is(or_private.calendar_mark(pg_temp.w(3),2,true),3::bigint,'and marked again');
select is(or_private.calendar_mark(pg_temp.w(3),3,false),4::bigint,'corrected to: did not take place');
select is(pg_temp.left_over(3)||' '||(select state||' '||(missed_at is not null) from calendar_workouts where id=pg_temp.w(3)),'2 planned true','which costs nothing');
select throws_ok($$select or_private.calendar_mark(pg_temp.w(3),3,true)$$,'PT409','calendar_revision_or_state_conflict','an old screen is refused');
do $$ begin perform or_private.calendar_mark(pg_temp.w(3),4,true); end $$;
do $$ begin perform pg_temp.passed(pg_temp.w(4), pg_temp.at(-1)); perform or_private.calendar_mark(pg_temp.w(4),0,true); end $$;
do $$ begin perform or_private.calendar_book_open(array[pg_temp.w(6)],pg_temp.id(2,3),array[pg_temp.at(9)],60,false); perform pg_temp.passed(pg_temp.w(6), pg_temp.at(-3)); perform or_private.calendar_mark(pg_temp.w(6),0,true); end $$;
select is(pg_temp.left_over(3),0,'a package does not go below zero');
do $$ begin perform or_private.calendar_mark(pg_temp.w(6),1,null); end $$;
select is(pg_temp.left_over(3),0,'and what it did not give does not come back');

-- Moved to another time, "did not take place" is not true any more.
do $$ begin perform or_private.calendar_mark(pg_temp.w(6),2,false); end $$;
do $$ begin perform or_private.calendar_change(pg_temp.w(6),3,'one',pg_temp.day(9),'15:00','coach',60,false); end $$;
select ok((select missed_at is null from calendar_workouts where id=pg_temp.w(6)),'a new time is a new workout to mark');

-- Lists.
reset role;
select is(or_private.calendar_item_name(null,null),'אימון פרונטלי','it has a name');
select is((select count(*) from calendar_workouts where assignment_id is null and scheduled_at < now()),2::bigint,'two are behind us');
do $$ begin perform pg_temp.actor(1); end $$;
do $$ begin perform or_private.calendar_book_open(array[pg_temp.w(7)],pg_temp.id(2,2),array[pg_temp.at(9,'18:00')],60,false); perform pg_temp.passed(pg_temp.w(7), pg_temp.at(-4)); end $$;
select is((select p->'workouts' from jsonb_array_elements(or_private.contact_facts()->'people') p where p->>'id'=pg_temp.id(2,2)::text),'[]'::jsonb,'a workout that nobody marked is not a miss');
select is((select p->>'program' from jsonb_array_elements(or_private.contact_facts()->'people') p where p->>'id'=pg_temp.id(2,2)::text),'true','and nobody waits for a program that was not planned');
do $$ begin perform or_private.calendar_mark(pg_temp.w(7),0,false); end $$;
select is((select p#>>'{workouts,0,1}' from jsonb_array_elements(or_private.contact_facts()->'people') p where p->>'id'=pg_temp.id(2,2)::text),'false','a marked one is');

-- Groups: several people at once, with a program and without.
set local role authenticated;
do $$ begin perform or_private.calendar_book_group(pg_temp.id(7,1),'Morning',pg_temp.at(20),75,false); end $$;
do $$ begin perform or_private.calendar_book_open(array[pg_temp.w(8)],pg_temp.id(2,5),array[pg_temp.at(20,'10:30')],60,true); end $$;
insert into kept values ('people', jsonb_build_array(jsonb_build_object('rel',pg_temp.id(2,4),'assignment',pg_temp.id(5,4),'key','A','request',pg_temp.id(8,1)),
  jsonb_build_object('rel',pg_temp.id(2,5),'request',pg_temp.id(8,2))));
select is(or_private.calendar_join_group(pg_temp.id(7,1),(select v from kept where k='people'),false),'{"people":["Noa 5"]}'::jsonb,'who already has a workout then is named');
select is((select count(*) from group_session_participants),0::bigint,'and nobody is added yet');
select is(or_private.calendar_join_group(pg_temp.id(7,1),(select v from kept where k='people'),true),'{}'::jsonb,'both are added');
select is(or_private.calendar_join_group(pg_temp.id(7,1),(select v from kept where k='people'),false),'{}'::jsonb,'the same request again adds nobody');
select is(array(select c.duration_minutes||coalesce(c.workout_key,'-') from group_session_participants p join calendar_workouts c on c.id=p.calendar_workout_id order by 1),'{75-,75A}'::text[],'one with a program, one without');
select throws_ok(format('select or_private.calendar_join_group(%L,%L,true)',pg_temp.id(7,1),jsonb_build_array(jsonb_build_object('rel',pg_temp.id(2,6),'request',gen_random_uuid()))),'PT409','group_membership_required','the group stays for the group membership');
select throws_ok(format('select or_private.calendar_join_group(%L,%L,true)',pg_temp.id(7,1),jsonb_build_array(jsonb_build_object('rel',pg_temp.id(2,5),'request',gen_random_uuid()))),'PT409','group_participant_already_enrolled','nobody is there twice');
select throws_ok(format('select or_private.calendar_join_group(%L,%L,true)',pg_temp.id(7,1),jsonb_build_array(jsonb_build_object('rel',pg_temp.id(2,5),'assignment',pg_temp.id(5,4),'key','A','request',gen_random_uuid()))),'PT404','assignment_not_found','nor with the program of another');
insert into kept values ('group', or_private.calendar_change_group(pg_temp.id(7,1),0,pg_temp.at(21),60,true));
select is((select count(*) from calendar_workouts where scheduled_at=pg_temp.at(21) and duration_minutes=60),2::bigint,'the group moves with both');
do $$ begin perform or_private.calendar_undo((select v->'undo' from kept where k='group')); end $$;
select is((select count(*) from calendar_workouts where scheduled_at=pg_temp.at(20) and duration_minutes=75),2::bigint,'and back');

-- The lengths that the coach uses.
select lives_ok($$select save_business_setting_draft_v1(gen_random_uuid(),'booking',null,'{"session_minutes":50,"session_lengths":[30,50,75]}')$$,'her own list');
select throws_ok(format('select save_business_setting_draft_v1(gen_random_uuid(),%L,null,%L)','booking',s),'22023','invalid_settings','refused: '||s)
 from unnest(array['{"session_lengths":[]}','{"session_lengths":[10]}','{"session_lengths":[241]}','{"session_lengths":[45.5]}','{"session_lengths":["60"]}','{"session_lengths":60}']) s;
-- The reminder reaches it like any other workout.
do $$ begin perform or_private.calendar_book_open(array[pg_temp.w(9)],pg_temp.id(2,2),array[pg_temp.at(40)],60,false); end $$;
reset role;
update auth.users set email_confirmed_at=now() where id=pg_temp.id(0,2);
select auth.stage_reminders(1000,pg_temp.at(39,'10:05'));
select is((select count(*) from or_private.mail_items m join auth.email_outbox o on o.id=m.mail_id where o.kind='reminder' and o.user_id=pg_temp.id(0,2) and m.item_key like '%'||pg_temp.w(9)||'%'),1::bigint,'a reminder waits for a workout without a program');
-- The rows of before.
select throws_ok(format('insert into calendar_workouts(id,relationship_id,assignment_id,scheduled_at,time_zone,kind) values (gen_random_uuid(),%L,%L,now(),%L,%L)',pg_temp.id(2,4),pg_temp.id(5,4),'Asia/Jerusalem','coach'),'23514',null,'a program always comes with its workout');
select * from finish();
rollback;
