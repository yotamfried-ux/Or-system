-- Trainees sign up for group workouts: a place, a request, the waiting list, an offer, leaving, and what the coach does meanwhile.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated, or_identity;
grant execute on all functions in schema extensions to authenticated, or_identity;
select no_plan();
create function pg_temp.id(k integer, n integer) returns uuid language sql immutable as $$ select format('d7c00000-0000-4000-80%s-0000000000%s', lpad(k::text,2,'0'), lpad(n::text,2,'0'))::uuid $$;
create function pg_temp.g(n integer) returns uuid language sql immutable as $$ select pg_temp.id(6,n) $$;
create function pg_temp.at(n integer, h time default '10:00') returns timestamptz language sql stable security definer as $$ select timezone('Asia/Jerusalem', (or_private.today() + n) + h) $$;
create function pg_temp.actor(n integer) returns void language sql as $$
 select set_config('request.jwt.claims', jsonb_build_object('sub',pg_temp.id(0,n),'session_id',pg_temp.id(1,n))::text, true) $$;
create function pg_temp.state(g integer, n integer) returns text language sql security definer as $$ select or_private.group_state(pg_temp.g(g),pg_temp.id(2,n)) $$;
create function pg_temp.last(g integer, n integer) returns text language sql security definer as $$
 select state from or_private.group_requests where group_session_id=pg_temp.g(g) and relationship_id=pg_temp.id(2,n) order by changed_at desc limit 1 $$;
create function pg_temp.request(g integer, n integer) returns uuid language sql security definer as $$
 select id from or_private.group_requests where group_session_id=pg_temp.g(g) and relationship_id=pg_temp.id(2,n) order by changed_at desc limit 1 $$;
create function pg_temp.mine(p_n integer, p_g integer) returns jsonb language plpgsql as $$ begin perform pg_temp.actor(p_n);
 return (select x from jsonb_array_elements(or_private.my_group_sessions()) x where x->>'id'=pg_temp.g(p_g)::text); end $$;
create function pg_temp.up(p_n integer, p_g integer) returns text language plpgsql as $$ begin perform pg_temp.actor(p_n); return or_private.group_sign_up(pg_temp.g(p_g)); end $$;
create function pg_temp.yes(p_n integer, p_g integer) returns text language plpgsql as $$ begin perform pg_temp.actor(p_n); return or_private.group_accept(pg_temp.g(p_g)); end $$;
create function pg_temp.out(p_n integer, p_g integer) returns text language plpgsql as $$ begin perform pg_temp.actor(p_n); perform or_private.group_leave(pg_temp.g(p_g)); return pg_temp.state(p_g,p_n); end $$;
create function pg_temp.open(p_g integer, p_sign text, p_cap integer) returns void language plpgsql as $$ begin perform pg_temp.actor(1);
 perform or_private.calendar_group_sign_up(pg_temp.g(p_g),(select revision from public.group_sessions where id=pg_temp.g(p_g)),p_sign,p_cap); end $$;
create function pg_temp.workout(g integer, n integer) returns public.calendar_workouts language sql security definer as $$
 select c from public.group_session_participants p join public.calendar_workouts c on c.id=p.calendar_workout_id where p.group_session_id=pg_temp.g(g) and p.relationship_id=pg_temp.id(2,n) order by p.enrolled_at desc, c.state='planned' desc limit 1 $$;
create function pg_temp.alerts(n integer, k text) returns integer language sql security definer as $$ select count(*)::int from public.notifications where relationship_id=pg_temp.id(2,n) and kind=k and read_at is null $$;
create function pg_temp.sessions(n integer) returns integer language sql security definer as $$ select remaining_sessions from public.memberships where relationship_id=pg_temp.id(2,n) $$;
create function pg_temp.late(g integer, p_offer interval) returns void language sql security definer as $$ update or_private.group_requests set offer_until=now()+p_offer where group_session_id=pg_temp.g(g) and state='offered' $$;
create function pg_temp.old_mail() returns void language sql security definer as $$ update or_private.group_requests set changed_at=changed_at-interval '5 minutes' $$;
grant execute on all functions in schema pg_temp to authenticated, or_identity;
-- 1 the coach. 2 to 6 a group. 7 personal. 8 another coach. 9 a trainee of nobody.
insert into auth.users(id,email,email_confirmed_at) select pg_temp.id(0,n),'group'||n||'@example.invalid',now() from generate_series(1,9) n;
update profiles set role='coach' where id in (pg_temp.id(0,1),pg_temp.id(0,8));
update profiles set display_name='שם '||right(id::text,1) where id in (select pg_temp.id(0,n) from generate_series(2,7) n);
insert into auth.sessions(id,user_id) select pg_temp.id(1,n),pg_temp.id(0,n) from generate_series(1,9) n;
insert into or_private.owner_grants(profile_id) values (pg_temp.id(0,1));
insert into coach_trainees(id,coach_id,trainee_id) select pg_temp.id(2,n),pg_temp.id(0,1),pg_temp.id(0,n) from generate_series(2,7) n;
insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months,initial_sessions,remaining_sessions)
 select pg_temp.id(2,n),case n when 7 then 'personal' else 'group' end,or_private.today()-30,or_private.today()+90,3,8,8 from generate_series(2,7) n;
-- No quiet hours now, whatever the clock says.
insert into business_setting_versions(id,category,version,state,settings,effective_from,change_reason,published_at)
 select gen_random_uuid(),'notifications',coalesce(max(version),0)+1,'published',jsonb_build_object('quiet_hours',jsonb_build_object('start',to_char(timezone('Asia/Jerusalem',now())+interval '10 hours','HH24:00'),'end',to_char(timezone('Asia/Jerusalem',now())+interval '11 hours','HH24:00'))),now(),'test clock',now()
 from business_setting_versions where category='notifications';
set local role authenticated;
do $$ begin
  perform pg_temp.actor(1);
  perform or_private.calendar_book_group(pg_temp.g(n),'Group '||n,pg_temp.at(4+n),60,true) from generate_series(1,8) n;
  perform or_private.calendar_book_group(pg_temp.g(9),'Soon',now()+interval '20 hours',60,true);
end $$;

-- Closed until the coach opens it.
select is(pg_temp.mine(2,1),null,'a workout is not shown before the coach opens it');
select throws_ok($$select pg_temp.up(2,1)$$,'PT404','group_session_not_found','and nothing is said about it');
select throws_ok($$select pg_temp.open(1,'open',null)$$,'PT422','invalid_group_sign_up','sign-up needs a number of places');
select throws_ok($$select pg_temp.open(1,'open',41)$$,'PT422','invalid_group_sign_up','within the limit');
select lives_ok($$select pg_temp.open(n,'open',2) from generate_series(1,3) n$$,'the coach opens them');
select throws_ok($$select or_private.calendar_group_sign_up(pg_temp.g(1),0,'approval',2)$$,'PT409','group_revision_conflict','an old screen changes nothing');

-- Who sees it, and what.
select is(pg_temp.mine(2,1)-'id'-'at'-'label','{"minutes":60,"places":2,"taken":0,"signUp":"open","mine":null,"until":null,"costs":false,"ahead":null,"before":null}'::jsonb,'numbers only');
select is(pg_temp.mine(7,1),null,'another kind of membership does not show it');
select throws_ok($$select pg_temp.up(7,1)$$,'PT409','group_membership_required','and does not join');
select is(pg_temp.mine(9,1),null,'a stranger sees nothing');
select throws_ok($$select pg_temp.up(9,1)$$,'PT404','group_session_not_found','and joins nothing');
select throws_ok($$select pg_temp.up(8,1)$$,'PT404','group_session_not_found','nor does another coach');
select throws_ok($$select * from or_private.group_requests$$,'42501',null,'the list itself is closed to everyone');

-- A place at once, and the last place once.
select is(pg_temp.up(2,1),'in','she has a place at once');
select is(pg_temp.up(2,1),'in','a second press changes nothing');
select is((select count(*) from group_session_participants where group_session_id=pg_temp.g(1)),1::bigint,'one row');
select is((pg_temp.workout(1,2)).scheduled_at,pg_temp.at(5),'the workout is in her calendar');
select is((pg_temp.workout(1,2)).kind,'coach','with the coach');
select is(pg_temp.up(3,1),'in','the last place');
select is(pg_temp.up(4,1),'waiting','then the waiting list');
select is(pg_temp.up(5,1),'waiting','in order');
select is(pg_temp.mine(5,1)->>'ahead','1','she knows how many are before her');
select is(pg_temp.mine(5,1)->>'taken','2','and how many places are taken');
select ok(pg_temp.mine(5,1)::text !~ 'שם','and nobody''s name');
select throws_ok($$select pg_temp.yes(5,1)$$,'PT409','group_offer_over','there is nothing to accept yet');

-- A place opens.
select is(pg_temp.out(2,1),null,'leaving costs nothing');
select is(pg_temp.sessions(2),8,'also not a session');
select is((pg_temp.workout(1,2)).state,'cancelled','the workout leaves her calendar');
select is(pg_temp.alerts(2,'booking_cancelled'),1,'and the coach is told');
select is(pg_temp.state(1,4),'offered','the first in line is offered the place');
select is(pg_temp.state(1,5),'waiting','and the second waits');
select is(pg_temp.up(6,1),'waiting','nobody goes past the line');
select ok((pg_temp.mine(4,1)->>'until')::timestamptz > now()+interval '5 hours','she has time to answer');
select is(pg_temp.yes(4,1),'in','she takes it');
select is(pg_temp.yes(4,1),'in','twice is once');
select is(pg_temp.last(1,4),'joined','and the request is over');
select is(pg_temp.out(3,1),null,'another place opens');
select is(pg_temp.out(5,1),null,'and is declined');
select is(pg_temp.state(1,6),'offered','so it goes on to the next');
do $$ begin perform pg_temp.late(1,interval '-1 minute'); end $$;
select is(pg_temp.state(1,6),null,'an offer that ran out is over');
select is(pg_temp.mine(6,1)->>'before','passed','she sees why');
select throws_ok($$select pg_temp.yes(6,1)$$,'PT409','group_offer_over','and cannot take it any more');
select is(pg_temp.up(3,1),'in','the place is free for whoever comes');

-- The coach's side of a waiting list.
select is(pg_temp.up(2,2),'in','two');
select is(pg_temp.up(3,2),'in','full');
select is(pg_temp.up(4,2),'waiting','one waits');
select is(pg_temp.up(5,2),'waiting','two wait');
select pg_temp.actor(1);
select is((select string_agg(name||' '||state,', ' order by line) from or_private.group_requests_of(array[pg_temp.g(2)])),'שם 4 waiting, שם 5 waiting','the coach sees who waits');
select throws_ok($$select pg_temp.open(2,'open',1)$$,'PT409','group_capacity_below_people','she cannot have fewer places than people');
select lives_ok($$select pg_temp.open(2,'open',3)$$,'another place');
select is(pg_temp.state(2,4),'offered','goes to the first');
create temp table kept(k text primary key, v jsonb); grant all on kept to authenticated;
select pg_temp.actor(1);
insert into kept select 'left',or_private.calendar_leave_group(pg_temp.g(2),(pg_temp.workout(2,2)).id)->'undo';
select is(pg_temp.state(2,5),'offered','a person she removes makes a place too');
select lives_ok($$select or_private.calendar_undo((select v from kept where k='left'))$$,'and she can take that back');
select is(pg_temp.state(2,2),'in','the person has her place');
select is(pg_temp.state(2,5),'waiting','the offer that nobody was told about returns to the line');
select is(pg_temp.state(2,4),'offered','the older offer stays');
select throws_ok($$select or_private.calendar_join_group(pg_temp.g(2),jsonb_build_array(jsonb_build_object('rel',pg_temp.id(2,6),'request',gen_random_uuid())),true)$$,'PT409','group_capacity_reached','an offered place is taken, for the coach as well');
select lives_ok($$select or_private.calendar_join_group(pg_temp.g(2),jsonb_build_array(jsonb_build_object('rel',pg_temp.id(2,4),'request',gen_random_uuid())),true)$$,'but she may put in the person it was offered to');
select is(pg_temp.last(2,4),'joined','whose request is over then');
select lives_ok($$select pg_temp.open(2,null,3)$$,'she closes the sign-up');
select is(pg_temp.mine(6,2),null,'and nobody new sees it');
select is(pg_temp.mine(5,2)->>'mine','waiting','who waits still sees it');
select is(pg_temp.out(2,2),null,'and who is in can leave');
select is(pg_temp.state(2,5),'waiting','without a new offer');

-- Approval.
select lives_ok($$select pg_temp.open(4,'approval',1)$$,'she approves each one here');
select is(pg_temp.up(2,4),'asked','a request');
select is(pg_temp.alerts(2,'group_asked'),1,'the coach is told');
select is(pg_temp.up(3,4),'waiting','the place is held meanwhile');
select throws_ok($$select or_private.group_answer(pg_temp.request(4,2),true)$$,'PT404','group_session_not_found','a trainee approves nothing');
do $$ begin perform pg_temp.actor(8); end $$;
select throws_ok($$select or_private.group_answer(pg_temp.request(4,2),true)$$,'PT404','group_session_not_found','nor does another coach');
select is((select count(*) from or_private.group_requests_of()),0::bigint,'who sees none of it');
do $$ begin perform pg_temp.actor(1); perform or_private.group_answer(pg_temp.request(4,2),false); end $$;
select is(pg_temp.last(4,2),'declined','no');
select is(pg_temp.alerts(2,'group_asked'),0,'the alert is closed');
select is(pg_temp.state(4,3),'offered','and the next in line is offered the place');
select lives_ok($$select or_private.group_answer(pg_temp.request(4,2),null)$$,'the no is taken back');
select is(pg_temp.state(4,2),'asked','she waits for an answer again');
select is(pg_temp.alerts(2,'group_asked'),1,'and it is on the list again');
select is(pg_temp.state(4,3),'waiting','with the place');
select lives_ok($$select or_private.group_answer(pg_temp.request(4,2),true)$$,'yes');
select is(pg_temp.state(4,2),'in','she is in');
select is(pg_temp.alerts(2,'group_asked'),0,'nothing is left to answer');
select lives_ok($$select or_private.group_answer(pg_temp.request(4,2),true)$$,'twice is once');
select throws_ok($$select or_private.group_answer(pg_temp.request(4,2),false)$$,'PT409','group_request_changed','a new answer needs a new request');
select is(pg_temp.out(2,4),null,'she leaves');
select is(pg_temp.yes(3,4),'asked','who takes an offered place still needs approval');
select is(pg_temp.out(3,4),null,'a request can be withdrawn');
select is(pg_temp.alerts(3,'group_asked'),0,'and the coach is not asked any more');

-- What else is true about her.
reset role;
insert into booking_restrictions(id,relationship_id,actions,starts_at,reason,created_by) values (pg_temp.id(3,1),pg_temp.id(2,6),'{group_enroll}',now()-interval '1 hour','test',pg_temp.id(0,1));
set local role authenticated;
select is(pg_temp.mine(6,3),null,'a restriction hides it');
select throws_ok($$select pg_temp.up(6,3)$$,'PT409','booking_restricted','and refuses');
do $$ begin perform pg_temp.actor(1); perform or_private.calendar_book_open(array[pg_temp.id(7,1)],pg_temp.id(2,5),array[pg_temp.at(7,'10:30')],60,true); end $$;
select throws_ok($$select pg_temp.up(5,3)$$,'PT409','group_time_taken','she has another workout at that time');

-- Soon, and cancelled.
select lives_ok($$select pg_temp.open(9,'open',1)$$,'tomorrow');
select is(pg_temp.up(2,9),'in','a place');
select is(pg_temp.up(3,9),'waiting','and one who waits');
select is(pg_temp.mine(2,9)->>'costs','false','leaving late costs nothing until the coach confirms the terms');
select is(pg_temp.out(2,9),null,'so she leaves');
select is(pg_temp.sessions(2),8,'and no session is used');
select ok((pg_temp.mine(3,9)->>'until')::timestamptz <= now()+interval '10 hours','close to the workout an offer is shorter');
do $$ begin perform pg_temp.actor(1); perform or_private.cancel_group_session_v1(pg_temp.g(9),(select revision from group_sessions where id=pg_temp.g(9))); end $$;
select is(pg_temp.last(9,3),'closed','a cancelled workout ends the line');
select is(pg_temp.mine(3,9),null,'and is not shown');

-- Only the commands are open, and the rule of late leaving has one place.
reset role;
select ok(not has_function_privilege('authenticated','or_private.settle_group(uuid)','execute') and not has_function_privilege('authenticated','or_private.take_group_place(public.group_sessions,uuid)','execute')
 and not has_function_privilege('authenticated','auth.group_mail_content(uuid,timestamptz)','execute'),'the inner steps are closed');
select ok(not or_private.group_leaving_costs(now()+interval '1 hour'),'switched off');
create or replace function or_private.group_leaving_costs(p_at timestamptz) returns boolean language sql stable set search_path='' as $$ select p_at <= now() + interval '48 hours' $$;
set local role authenticated;
do $$ begin perform pg_temp.actor(1); perform or_private.calendar_book_group(pg_temp.g(10),'Late',now()+interval '30 hours',60,true); end $$;
select lives_ok($$select pg_temp.open(10,'open',2)$$,'with the rule switched on');
select is(pg_temp.up(3,10),'in','she joins');
select is(pg_temp.mine(3,10)->>'costs','true','she is told');
select throws_ok($$select pg_temp.out(3,10)$$,'PT409','late_credit_confirmation_required','and asked');
select lives_ok($$select or_private.group_leave(pg_temp.g(10),true)$$,'before');
select is(pg_temp.sessions(3),7,'one session is used');

-- Mail.
reset role;
delete from or_private.group_mails; delete from auth.email_outbox where kind='group_notice';
delete from or_private.group_requests;
set local role authenticated;
select lives_ok($$select pg_temp.open(5,'approval',1)$$,'mail');
do $$ begin perform pg_temp.up(2,5); perform pg_temp.up(3,5); end $$;
set local role or_identity;
select is(auth.stage_group_mail(50),0,'a moment first');
do $$ begin perform pg_temp.old_mail(); end $$;
select is(auth.stage_group_mail(50),1,'the coach is written to, and who only waits is not');
select is(auth.stage_group_mail(50),0,'once');
reset role;
select is((select user_id from auth.email_outbox where kind='group_notice'),pg_temp.id(0,1),'the coach');
select ok((select body_text !~ 'שם' from auth.email_outbox where kind='group_notice'),'the queue holds no name');
select is((select auth.group_mail_content(id)#>'{items,0}'->>'name' from auth.email_outbox where kind='group_notice'),'שם 2','it is read when the mail is sent');
set local role authenticated;
do $$ begin perform pg_temp.out(2,5); end $$;
reset role;
select is((select auth.group_mail_content(id) from auth.email_outbox where kind='group_notice'),null,'and what is withdrawn is not sent');
select pg_temp.old_mail();
select is(auth.stage_group_mail(50),1,'the offer is a mail to the next in line');
select is((select auth.group_mail_content(id)#>'{items,0}'->>'kind' from auth.email_outbox where kind='group_notice' and user_id=pg_temp.id(0,3)),'offered','about the place');
select ok((select not (auth.group_mail_content(id)#>'{items,0}' ? 'name') from auth.email_outbox where kind='group_notice' and user_id=pg_temp.id(0,3)),'without a name');
select pg_temp.late(5,interval '-1 minute');
select is((select auth.group_mail_content(id) from auth.email_outbox where kind='group_notice' and user_id=pg_temp.id(0,3)),null,'and not after it ran out');
select * from finish();
rollback;
