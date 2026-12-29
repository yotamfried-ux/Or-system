-- A trainee's move waits for the coach: the request, both answers, and everything that can happen in between.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated, or_identity;
grant execute on all functions in schema extensions to authenticated, or_identity;
select no_plan();
create function pg_temp.id(k integer, n integer) returns uuid language sql immutable as $$ select format('d5c00000-0000-4000-80%s-0000000000%s', lpad(k::text,2,'0'), lpad(n::text,2,'0'))::uuid $$;
create function pg_temp.w(n integer) returns uuid language sql immutable as $$ select pg_temp.id(6,n) $$;
create function pg_temp.at(n integer, h time default '10:00') returns timestamptz language sql stable security definer as $$ select timezone('Asia/Jerusalem', (or_private.today() + n) + h) $$;
create function pg_temp.day(n integer) returns date language sql stable security definer as $$ select or_private.today() + n $$;
create function pg_temp.actor(n integer) returns void language sql as $$
 select set_config('request.jwt.claims', jsonb_build_object('sub',pg_temp.id(0,n),'session_id',pg_temp.id(1,n))::text, true) $$;
create function pg_temp.row_is(n integer) returns text language sql security definer as $$
 select concat_ws(' ', state, 'd'||(timezone('Asia/Jerusalem',scheduled_at)::date-or_private.today()), to_char(timezone('Asia/Jerusalem',scheduled_at),'HH24:MI'), 'r'||revision,
  move_state, 'd'||(timezone('Asia/Jerusalem',move_from)::date-or_private.today())) from public.calendar_workouts where id=pg_temp.w(n) $$;
create function pg_temp.rev(n integer) returns bigint language sql security definer as $$ select revision from public.calendar_workouts where id=pg_temp.w(n) $$;
create function pg_temp.move(n integer, p_to timestamptz) returns void language sql as $$ select or_private.trainee_change_booking(pg_temp.w(n),pg_temp.rev(n),p_to,true) $$;
create function pg_temp.open_notices(n integer) returns integer language sql security definer as $$
 select count(*)::int from public.notifications where split_part(dedupe_key,':',2)=pg_temp.w(n)::text and kind='booking_moved' and read_at is null $$;
create function pg_temp.sessions(n integer) returns integer language sql security definer as $$ select remaining_sessions from public.memberships where relationship_id=pg_temp.id(2,n) $$;
create function pg_temp.passed(n integer, p_at timestamptz, p_from timestamptz) returns void language plpgsql security definer as $$
begin
  alter table public.calendar_workouts disable trigger user;
  update public.calendar_workouts set scheduled_at=p_at, move_from=coalesce(p_from,move_from) where id=pg_temp.w(n);
  alter table public.calendar_workouts enable trigger user;
end $$;
grant execute on all functions in schema pg_temp to authenticated, or_identity;
-- 1 the coach. 2 personal, no signed terms. 3 under the signed terms, six sessions. 4 trains alone too. 5 a group. 6 another coach.
insert into auth.users(id,email,email_confirmed_at) select pg_temp.id(0,n),'approve'||n||'@example.invalid',now() from generate_series(1,6) n;
update profiles set role='coach' where id in (pg_temp.id(0,1),pg_temp.id(0,6));
insert into auth.sessions(id,user_id) select pg_temp.id(1,n),pg_temp.id(0,n) from generate_series(1,6) n;
insert into or_private.owner_grants(profile_id) values (pg_temp.id(0,1));
insert into coach_trainees(id,coach_id,trainee_id) select pg_temp.id(2,n),pg_temp.id(0,1),pg_temp.id(0,n) from generate_series(2,5) n;
insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months)
 select pg_temp.id(2,n),t,or_private.today()-30,or_private.today()+90,3 from (values (2,'personal'),(4,'basic'),(5,'group')) v(n,t);
insert into content_versions(id,kind,tier,version,content,approved_at) values(pg_temp.id(3,1),'terms','personal',978,'{"service_policy":"v2","text":"synthetic","disclaimer":"fixture"}',now());
insert into membership_policies(id,terms_id,freeze_max_days,freeze_notice_days,approved_at) values(pg_temp.id(3,2),pg_temp.id(3,1),14,0,now());
insert into consents(relationship_id,content_version_id,signed_name) values (pg_temp.id(2,3),pg_temp.id(3,1),'Example Test');
insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months,policy_id,initial_sessions,remaining_sessions)
 values (pg_temp.id(2,3),'personal',or_private.today()-30,or_private.today()+90,3,pg_temp.id(3,2),6,6);
create temp table kept(k text primary key, v jsonb); grant all on kept to authenticated;
set local role authenticated;
do $$ begin
  perform pg_temp.actor(1);
  perform save_exercise_v1(pg_temp.id(4,1),'Squat','legs','{}','','');
  perform publish_program_v1(pg_temp.id(4,2),'Strength',0,format('[{"key":"A","name":"Legs","classification":"other","groups":[{"type":"regular","exercises":[{"exercise_id":"%s","sets":[{"reps":8,"rest_seconds":60}]}]}]}]',pg_temp.id(4,1))::jsonb);
  perform assign_program_v1(pg_temp.id(5,4),pg_temp.id(2,4),pg_temp.id(4,2),1);
  perform or_private.calendar_book_open(array[pg_temp.w(1),pg_temp.w(2),pg_temp.w(3)],pg_temp.id(2,2),array[pg_temp.at(5),pg_temp.at(12),pg_temp.at(19)],60,false);
  perform or_private.calendar_book_open(array[pg_temp.w(4)],pg_temp.id(2,3),array[now()+interval '30 hours'],60,true);
  perform or_private.calendar_book(array[pg_temp.w(5)],pg_temp.id(5,4),'A',array[pg_temp.at(6)],'self',60,true,false);
  perform or_private.calendar_book_open(array[pg_temp.w(6)],pg_temp.id(2,2),array[pg_temp.at(25)],60,false);
end $$;

-- The request.
do $$ begin perform pg_temp.actor(2); perform pg_temp.move(1,pg_temp.at(6,'12:00')); end $$;
select is(pg_temp.row_is(1),'planned d6 12:00 r1 waiting d5','it stands at the new time at once, and waits');
select is(pg_temp.open_notices(1),1,'and the coach is told');
do $$ begin perform pg_temp.move(1,pg_temp.at(7,'12:00')); end $$;
select is(pg_temp.row_is(1),'planned d7 12:00 r2 waiting d5','a second move still goes back to the first time');
do $$ begin perform pg_temp.move(1,pg_temp.at(5)); end $$;
select is(pg_temp.row_is(1),'planned d5 10:00 r3','back where it was there is nothing to approve');
select is(pg_temp.open_notices(1),0,'and nothing to tell');
do $$ begin perform pg_temp.move(1,pg_temp.at(6,'12:00')); end $$;
select throws_ok($$select or_private.calendar_answer_move(pg_temp.w(1),4,true,false)$$,'PT404','calendar_workout_not_found','she does not approve it herself');
do $$ begin perform pg_temp.actor(6); end $$;
select throws_ok($$select or_private.calendar_answer_move(pg_temp.w(1),4,true,false)$$,'PT404','calendar_workout_not_found','nor does another coach');

-- Approval.
do $$ begin perform pg_temp.actor(1); end $$;
select throws_ok($$select or_private.calendar_answer_move(pg_temp.w(1),2,true,false)$$,'PT409','move_request_changed','an answer to a time that has changed since is refused');
select is(or_private.calendar_answer_move(pg_temp.w(1),4,true,false),'{}'::jsonb,'approved');
select is(or_private.calendar_answer_move(pg_temp.w(1),4,true,false),'{}'::jsonb,'approved twice is approved');
select is(pg_temp.row_is(1),'planned d6 12:00 r4','an ordinary workout from now on');
select is(pg_temp.open_notices(1),0,'the notice is gone');
select throws_ok($$select or_private.calendar_answer_move(pg_temp.w(1),4,false,false)$$,'PT409','move_request_changed','and cannot be declined afterwards');

-- Decline, and its undo.
do $$ begin perform pg_temp.actor(2); perform pg_temp.move(1,pg_temp.at(8,'12:00')); perform pg_temp.actor(1); end $$;
insert into kept values ('no', or_private.calendar_answer_move(pg_temp.w(1),5,false,false));
select is(pg_temp.row_is(1),'planned d6 12:00 r6 declined d8','declined: back to the earlier time, and the trainee can see which one was not approved');
select is(or_private.calendar_answer_move(pg_temp.w(1),5,false,false),'{}'::jsonb,'declined twice is declined');
select is(pg_temp.open_notices(1),0,'nothing is left to answer');
do $$ begin perform or_private.calendar_undo((select v->'undo' from kept where k='no')); end $$;
select is(pg_temp.row_is(1),'planned d8 12:00 r7 waiting d6','undone, it waits again');
select is(pg_temp.open_notices(1),1,'and is on the list again');

-- The earlier time was taken meanwhile, or is over.
do $$ begin perform or_private.calendar_book_open(array[pg_temp.w(7)],pg_temp.id(2,3),array[pg_temp.at(6,'12:30')],60,false); end $$;
select ok(or_private.calendar_answer_move(pg_temp.w(1),7,false,false) ? 'busy','a decline says that the earlier time is taken');
select is(pg_temp.row_is(1),'planned d8 12:00 r7 waiting d6','and changes nothing');
select ok(or_private.calendar_answer_move(pg_temp.w(1),7,false,true) ? 'undo','she may put both there');
do $$ begin perform pg_temp.actor(2); perform pg_temp.move(1,pg_temp.at(8,'12:00')); perform pg_temp.actor(1); perform pg_temp.passed(1,pg_temp.at(8,'12:00'),now()-interval '1 hour'); end $$;
select is(or_private.calendar_answer_move(pg_temp.w(1),pg_temp.rev(1),false,true),'{"past":true}'::jsonb,'nothing goes back into the past');
insert into kept values ('chosen', or_private.calendar_change(pg_temp.w(1),pg_temp.rev(1),'one',pg_temp.day(9),'16:00','coach',60,false));
select is(pg_temp.row_is(1),'planned d9 16:00 r10','a time that the coach chooses is an answer');
select is(pg_temp.open_notices(1),0,'and settles the notice');
do $$ begin perform or_private.calendar_undo((select v->'undo' from kept where k='chosen')); end $$;
select matches(pg_temp.row_is(1),'^planned d8 12:00 r11 waiting','its undo brings the request back');
-- Never after 23:00: the mails below are checked as of 23:30 today, and for them this workout has passed too.
do $$ begin perform pg_temp.passed(1,least(now()-interval '1 minute',pg_temp.at(0,'23:00')),null); end $$;
select throws_ok($$select or_private.calendar_answer_move(pg_temp.w(1),11,true,false)$$,'PT409','move_time_passed','once its time has come there is nothing to answer');

-- What the coach and the trainee do meanwhile.
do $$ begin perform pg_temp.actor(2); perform pg_temp.move(2,pg_temp.at(13)); perform pg_temp.actor(1);
  perform or_private.calendar_change(pg_temp.w(2),1,'one',pg_temp.day(13),'10:00','coach',45,false); end $$;
select is(pg_temp.row_is(2),'planned d13 10:00 r2 waiting d12','another length is no answer');
insert into kept values ('gone', or_private.calendar_cancel(pg_temp.w(2),2,'one'));
select is(pg_temp.row_is(2),'cancelled d13 10:00 r3','a cancelled workout waits for nothing');
do $$ begin perform or_private.calendar_undo((select v->'undo' from kept where k='gone')); end $$;
select is(pg_temp.row_is(2),'planned d13 10:00 r4 waiting d12','the undo of it does');
insert into kept values ('series', or_private.calendar_change(pg_temp.w(2),4,'following',pg_temp.day(14),'10:00','coach',45,false));
select is(pg_temp.row_is(2)||' / '||pg_temp.row_is(3),'planned d14 10:00 r5 / planned d20 10:00 r1','moved with its series it is answered');
do $$ begin perform or_private.calendar_undo((select v->'undo' from kept where k='series')); end $$;
select is(pg_temp.row_is(2)||' / '||pg_temp.row_is(3),'planned d13 10:00 r6 waiting d12 / planned d19 10:00 r2','and the undo of the series brings it back');
do $$ begin perform pg_temp.actor(2); perform pg_temp.move(2,null); end $$;
select is(pg_temp.row_is(2),'cancelled d13 10:00 r7','cancelled by the trainee it is no request');
do $$ begin perform pg_temp.actor(4); perform pg_temp.move(5,pg_temp.at(7)); end $$;
select is(pg_temp.row_is(5),'planned d7 10:00 r1','a workout alone needs no approval');
do $$ begin perform pg_temp.actor(1); end $$;
select is(or_private.calendar_change(pg_temp.w(6),0,'one',pg_temp.day(26),'10:00','coach',60,false) ? 'undo',true,'the coach moves');
select is(pg_temp.row_is(6),'planned d26 10:00 r1','without asking herself');

-- Inside the 48 hours of the signed terms a move uses a session, as before. Declined, it did not happen.
do $$ begin perform pg_temp.actor(3); end $$;
select throws_ok($$select or_private.trainee_change_booking(pg_temp.w(4),0,pg_temp.at(10),false)$$,'PT409','late_credit_confirmation_required','the rule of 48 hours stays');
do $$ begin perform pg_temp.move(4,pg_temp.at(10)); end $$;
select is(pg_temp.sessions(3),5,'and uses a session');
do $$ begin perform pg_temp.actor(1); end $$;
insert into kept values ('late', or_private.calendar_answer_move(pg_temp.w(4),1,false,true));
select is(pg_temp.sessions(3),6,'a move that was not approved gives it back');
do $$ begin perform or_private.calendar_undo((select v->'undo' from kept where k='late')); end $$;
select is(pg_temp.sessions(3),5,'the undo takes it again');
select is(or_private.calendar_answer_move(pg_temp.w(4),3,false,true) ? 'undo',true,'declined once more');
select is(pg_temp.sessions(3),6,'and back once');
do $$ begin perform pg_temp.actor(3); perform pg_temp.move(4,pg_temp.at(11)); perform pg_temp.actor(1); perform or_private.calendar_answer_move(pg_temp.w(4),5,true,false); end $$;
select is(pg_temp.sessions(3),5,'an approved late move keeps the rule');

-- A group moves with the coach only, so nothing in it ever waits.
do $$ begin perform or_private.calendar_book_group(pg_temp.id(7,1),'Morning',pg_temp.at(15),60,false);
  perform or_private.calendar_join_group(pg_temp.id(7,1),jsonb_build_array(jsonb_build_object('rel',pg_temp.id(2,5),'request',pg_temp.id(8,1))),false);
  perform or_private.calendar_change_group(pg_temp.id(7,1),0,pg_temp.at(16),60,false); end $$;
select is((select count(*) from calendar_workouts c join group_session_participants p on p.calendar_workout_id=c.id where c.move_state is not null),0::bigint,'the group moved, and nobody waits');

-- The mail to the coach.
reset role;
do $$ begin perform pg_temp.actor(2); perform pg_temp.move(3,pg_temp.at(20)); perform pg_temp.actor(3); perform pg_temp.move(7,pg_temp.at(21)); end $$;
create temp table mails as select id from auth.email_outbox;
set local role or_identity;
select is(auth.stage_move_requests(10,pg_temp.at(0,'23:30')),0,'not at night');
select is(auth.stage_move_requests(10,pg_temp.at(1,'10:00')),1,'one mail');
select is(auth.stage_move_requests(10,pg_temp.at(1,'10:10')),0,'once');
reset role;
create temp table mail as select id,recipient_email,body_text from auth.email_outbox where kind='move_request' and id not in (select id from mails);
select is((select recipient_email from mail),'approve1@example.invalid','to the coach');
select is(jsonb_array_length((select auth.move_request_content(id) from mail)->'items'),2,'with both requests');
do $$ begin perform pg_temp.actor(1); perform or_private.calendar_answer_move(pg_temp.w(3),pg_temp.rev(3),true,false); end $$;
select is(jsonb_array_length((select auth.move_request_content(id) from mail)->'items'),1,'an answered one is left out');
do $$ begin perform pg_temp.actor(3); perform pg_temp.move(7,pg_temp.at(22)); end $$;
select is((select auth.move_request_content(id) from mail),null,'a mail about a time that has changed is not sent');
select is(auth.stage_move_requests(10,pg_temp.at(1,'10:20')),1,'the new time has its own');
do $$ begin perform pg_temp.passed(7,pg_temp.at(1,'07:30'),pg_temp.at(5)); end $$;
select is(auth.stage_move_requests(10,pg_temp.at(1,'01:00')),1,'at night only for a workout that begins before the morning could help');
select ok(not has_function_privilege('authenticated','auth.move_request_content(uuid,timestamptz)','execute') and not has_function_privilege('authenticated','auth.stage_move_requests(integer,timestamptz)','execute')
 and not has_table_privilege('authenticated','or_private.move_mails','select'),'nobody else reads or sends them');
select * from finish();
rollback;
