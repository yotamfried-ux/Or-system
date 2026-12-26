-- The facts of a trainee's situation, the list that filters by them, and the dates of a membership beside a payment.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
select no_plan();
create function pg_temp.td() returns date language sql stable as $$ select timezone('Asia/Jerusalem',now())::date $$;
create function pg_temp.u(k text, n int) returns uuid language sql immutable as $$ select ('e'||k||'000000-0000-4000-8000-0000000000'||lpad(n::text,2,'0'))::uuid $$;
insert into auth.users(id,email,email_confirmed_at) select pg_temp.u('1',n),'sit'||n||'@example.test',now() from generate_series(1,9) n;
update public.profiles set role='coach' where id in (pg_temp.u('1',1),pg_temp.u('1',2));
update public.profiles p set display_name='Sit'||n from generate_series(3,9) n where p.id=pg_temp.u('1',n);
insert into auth.sessions(id,user_id,aal) select pg_temp.u('2',n),pg_temp.u('1',n),'aal1' from generate_series(1,3) n;
insert into or_private.owner_grants(profile_id) values (pg_temp.u('1',1));
-- 3 joined; 4 trains; 5 starts in four days; 6 ended; 7 ends in five days; 8 left; 9 belongs to another coach.
insert into public.coach_trainees(id,coach_id,trainee_id) select pg_temp.u('3',n),pg_temp.u('1',case when n=9 then 2 else 1 end),pg_temp.u('1',n) from generate_series(3,9) n;
set session_replication_role=replica;
insert into public.onboarding(relationship_id,full_name,tier,completed_at) select pg_temp.u('3',n),'Sit'||n,'basic',now() from generate_series(4,9) n;
insert into public.memberships(id,relationship_id,tier,starts_on,ends_on,initial_months,status) select pg_temp.u('6',r),pg_temp.u('3',r),'basic',pg_temp.td()+a,pg_temp.td()+b,3,s from (values
  (4,-20,70,'active'),(5,4,94,'active'),(6,-100,-3,'expired'),(7,-85,5,'active'),(8,-40,50,'active')) x(r,a,b,s);
insert into public.programs(id,coach_id,name,latest_version) values (pg_temp.u('9',1),pg_temp.u('1',1),'x',1);
insert into public.program_assignments(id,relationship_id,program_id,program_version) values (pg_temp.u('a',4),pg_temp.u('3',4),pg_temp.u('9',1),1);
insert into public.calendar_workouts(id,relationship_id,assignment_id,workout_key,scheduled_at,time_zone,state,kind)
  select gen_random_uuid(),pg_temp.u('3',4),pg_temp.u('a',4),'A',now()+make_interval(days=>d),'Asia/Jerusalem',s,k from (values
  (-1,'planned','self'),(1,'cancelled','self'),(2,'planned','coach'),(3,'planned','self')) x(d,s,k);
set session_replication_role=origin;
update public.coach_trainees set active=false,closed_at=now() where id=pg_temp.u('3',8);
insert into public.notifications(recipient_id,relationship_id,kind,dedupe_key,urgency,read_at,snoozed_until) values
  (pg_temp.u('1',1),pg_temp.u('3',4),'pain_reported','pain:open','attention',null,null),
  (pg_temp.u('1',1),pg_temp.u('3',4),'checkin_pain','checkin-pain:read','attention',now(),null),
  (pg_temp.u('1',1),pg_temp.u('3',4),'inactivity','later','attention',null,now()+interval '1 day'),
  (pg_temp.u('1',4),pg_temp.u('3',4),'chat_message','of-the-trainee','normal',null,null);
insert into public.payment_records(id,relationship_id,membership_id,amount_minor,currency,method,received_on,recorded_by,request)
  values (pg_temp.u('7',1),pg_temp.u('3',8),pg_temp.u('6',8),10000,'ILS','bit',pg_temp.td(),pg_temp.u('1',1),'{}');
create function pg_temp.actor(n int) returns void language sql as $$
  select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.u('1',n),'session_id',pg_temp.u('2',n),'aal','aal1')::text,true) $$;
create function pg_temp.fact(n int) returns jsonb language sql as $$ select or_private.situation_facts(null)->pg_temp.u('3',n)::text $$;
create function pg_temp.roster(f jsonb) returns jsonb language sql as $$ select or_private.roster_page(f,'name',0,50,true) $$;
create function pg_temp.who(f jsonb) returns text language sql as $$
  select string_agg(right(x->>'name',1),'' order by x->>'name') from jsonb_array_elements(pg_temp.roster(f)->'rows') x $$;
create function pg_temp.waiting(variadic n int[]) returns jsonb language sql as $$
  select jsonb_build_object('coach',pg_temp.u('1',1),'ids',(select jsonb_agg(pg_temp.u('3',k)) from unnest(n) k)) $$;
create function pg_temp.book() returns jsonb language sql security definer set search_path='' as $$
  select or_private.workbook_data('business',jsonb_build_object('from',pg_temp.td()-10,'to',pg_temp.td()),array['clients','payments']) $$;
grant execute on all functions in schema pg_temp to authenticated;
set local role authenticated;

select pg_temp.actor(3);
select throws_ok($$select or_private.situation_facts(null)$$,'42501','coach_required','a trainee cannot read it');
select throws_ok($$select or_private.contact_facts(array[pg_temp.u('3',3)])$$,'42501','coach_required','not even about themselves');
select pg_temp.actor(2);
select is((select string_agg(k,',') from jsonb_object_keys(or_private.situation_facts(null)) k),pg_temp.u('3',9)::text,'a coach reads their own trainees');
select is(or_private.situation_facts(array[pg_temp.u('3',4)]),'{}','and nobody else, asked by id');
select is(jsonb_array_length(or_private.contact_facts(array[pg_temp.u('3',4)])->'people'),0,'here either');

select pg_temp.actor(1);
select is(or_private.contact_facts(null),or_private.contact_facts(),'the contact list reads the same facts');
select is((select jsonb_agg(p order by p->>'id') from jsonb_array_elements(or_private.contact_facts(null)->'people') p where p->>'id' in (pg_temp.u('3',4)::text,pg_temp.u('3',7)::text)),
  (select jsonb_agg(p order by p->>'id') from jsonb_array_elements(or_private.contact_facts(array[pg_temp.u('3',4),pg_temp.u('3',7)])->'people') p),'a page of trainees gets what the whole list gets');
select is(pg_temp.fact(3)->>'form','false','the form is not finished');
select is(pg_temp.fact(3)->>'unsigned','false','and nothing is unsigned before there is a membership');
select is(pg_temp.fact(4)->>'form','true','the form is finished');
select is((pg_temp.fact(4)#>>'{booked,at}')::timestamptz::date,(now()+interval '2 days')::date,'the next workout, not a cancelled or a past one');
select is(pg_temp.fact(4)#>>'{booked,alone}','false','with the coach');
select is(pg_temp.fact(4)->'alerts','[["pain_reported", "pain:open"]]'::jsonb,'only alerts of the coach that are open now');
select is(pg_temp.fact(5)->>'begins',(pg_temp.td()+4)::text,'a membership that starts later');
select is(pg_temp.fact(4)->>'begins',null,'and one that started');
select is(pg_temp.fact(8),null,'nothing about somebody who left');

-- The list takes who waits from the rule, and counts the same people.
select is(pg_temp.who('{"quick":"attention"}'),'4','without the rule the open reports count, as before');
select is(pg_temp.who(jsonb_build_object('quick','attention','attention',pg_temp.waiting(3,5,6))),'356','with it, exactly these');
select is(pg_temp.roster(jsonb_build_object('quick','all','attention',pg_temp.waiting(3,5,6)))#>>'{counts,attention}','3','and the count above the list agrees');
select is(pg_temp.who(jsonb_build_object('quick','attention','attention',pg_temp.waiting(3,8))),'3','somebody who left does not wait');
select is(pg_temp.who('{"quick":"ending"}'),'7','a membership that did not start, or is over, is not ending');
select is(pg_temp.who('{"status":"onboarding"}'),'359','a membership that starts later is still joining');

-- The payment names its membership's dates. Closing the coaching ended it that day.
select is(pg_temp.book()#>>'{report,payments,0,starts_on}',(pg_temp.td()-40)::text,'the start');
select is(pg_temp.book()#>>'{report,payments,0,until}',pg_temp.td()::text,'and the day it really ended');
select * from finish();
rollback;
