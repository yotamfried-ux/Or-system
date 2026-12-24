begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
select plan(37);
select ok(not has_function_privilege('anon','or_private.my_invitations()','execute'),'visitors cannot list invitations');
select ok(not has_function_privilege('anon','or_private.invitee_known(text)','execute'),'visitors cannot ask about an address');

-- c1 and c2 are coaches. a,b,m are clients of c1; x is a client of c2.
create temp table p(who text primary key,id uuid,rel uuid default gen_random_uuid(),tomorrow date default or_private.today()+1);
insert into p(who,id) values('c1',gen_random_uuid()),('c2',gen_random_uuid()),('a',gen_random_uuid()),('b',gen_random_uuid()),('m',gen_random_uuid()),('x',gen_random_uuid());
create temp table tok(label text primary key,id uuid,token text);
grant select on p to authenticated; grant select,insert on tok to authenticated;
insert into auth.users(id,email,email_confirmed_at) select id,who||'.o4@example.test',now() from p;
insert into auth.sessions(id,user_id) select id,id from p;
update profiles set role='coach' where id in (select id from p where who in ('c1','c2'));
update profiles set display_name='דנה' where id=(select id from p where who='a');
insert into coach_trainees(id,coach_id,trainee_id) select rel,(select id from p where who=case when t.who='x' then 'c2' else 'c1' end),id
  from p t where who in ('a','b','m','x');
insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months)
  select rel,case who when 'm' then 'premium' else 'basic' end,or_private.today()-10,or_private.today()+90,3 from p where who in ('a','b','m');
create function pg_temp.be(name text) returns void language sql as $$
  select set_config('request.jwt.claims',json_build_object('sub',id,'session_id',id,'role','authenticated')::text,true) from p where who=name $$;
grant execute on function pg_temp.be(text) to authenticated;

set local role authenticated;
select pg_temp.be('c1');
insert into tok select 'n1',(j->>'id')::uuid,j->>'token' from create_invitation_v1('New.One@example.test') j;
insert into tok select 'n2',(j->>'id')::uuid,j->>'token' from create_invitation_v1('new.one@example.test') j;
insert into tok select 'old',(j->>'id')::uuid,j->>'token' from create_invitation_v1('old@example.test') j;
insert into tok select 'active',(j->>'id')::uuid,j->>'token' from create_invitation_v1('a.o4@example.test') j;
reset role;
update or_private.invitations set expires_at=now()-interval '1 day' where id=(select id from tok where label='old');
insert into auth.email_outbox(idempotency_key,kind,recipient_email,subject,body_text,status,delivery_status)
  select 'invitation:'||id,'invite','new.one@example.test','s','b','sent','bounced' from tok where label='n2';
set local role authenticated;
select results_eq('select (select label from tok where tok.id=i.id),email,returned,expires_at>now() from or_private.my_invitations() i',
  $$values ('n2','new.one@example.test',true,true),('old',null,false,false)$$,'one row for each address, live first, without active clients');
select pg_temp.be('c2');
select is((select count(*)::int from or_private.my_invitations()),0,'another coach sees none of them');
select throws_ok(format('select or_private.cancel_invitation(%L)',(select id from tok where label='n2')),'42501','invitation_missing','nor can she cancel them');
select pg_temp.be('a');
select is((select count(*)::int from or_private.my_invitations()),0,'a trainee has no list');
select throws_ok(format('select or_private.cancel_invitation(%L)',(select id from tok where label='n2')),'42501','coach_required','a trainee cannot cancel');
select pg_temp.be('c1');
select lives_ok(format('select or_private.cancel_invitation(%L)',(select id from tok where label='n2')),'the coach cancels');
select lives_ok(format('select or_private.cancel_invitation(%L)',(select id from tok where label='n2')),'cancelling again is safe');
select is((select count(*)::int from or_private.my_invitations()),1,'it left the list');
reset role;
select is((select count(*)::int from or_private.invitations where id in (select id from tok where label in ('n1','n2')) and expires_at<=now() and cancelled_at is not null),2,
  'the earlier link to that address stops working too');
insert into auth.users(id,email,email_confirmed_at) values('0a000000-0000-4000-8000-000000000001','new.one@example.test',now());
insert into auth.sessions(id,user_id) values('0a000000-0000-4000-8000-000000000001','0a000000-0000-4000-8000-000000000001');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"0a000000-0000-4000-8000-000000000001","session_id":"0a000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select throws_ok(format('select accept_invitation_v1(%L)',(select token from tok where label='n1')),'42501','invitation_unavailable','a cancelled invitation cannot be used');

select pg_temp.be('c1');
select is(or_private.invitee_known(' C1.O4@example.test '),'{"self":true}'::jsonb,'her own address');
select is(or_private.invitee_known('A.o4@example.test')->>'name','דנה','her own active client');
select is(or_private.invitee_known('x.o4@example.test'),null,'nothing about another coach''s client');
select is(or_private.invitee_known('c2.o4@example.test'),null,'nothing about another coach');
select is(or_private.invitee_known('nobody@example.test'),null,'nothing about an unknown address');
select pg_temp.be('x');
select is(or_private.invitee_known('x.o4@example.test'),null,'a trainee learns nothing');

select pg_temp.be('c1');
select is(or_private.send_chat_to_many('0b000000-0000-4000-8000-000000000001',(select array_agg(rel) from p where who in ('a','b')),'  שלום  '),2,'two clients');
select is(or_private.send_chat_to_many('0b000000-0000-4000-8000-000000000001',(select array_agg(rel) from p where who in ('a','b','m')),'שלום'),3,'a repeated batch with one more');
select results_eq($$select who,count(m.id)::int from p left join chat_messages m on m.relationship_id=rel where who in ('a','b','m') group by who order by who$$,
  $$values ('a',1),('b',1),('m',1)$$,'each conversation has one private message');
select throws_ok(format('select or_private.send_chat_to_many(gen_random_uuid(),%L::uuid[],''x'')',(select array_agg(rel) from p where who in ('a','x'))),
  '42501','recipient_unavailable','somebody else''s client stops the whole batch');
select is((select count(*)::int from chat_messages where relationship_id=(select rel from p where who='a')),1,'and nobody received it');
select throws_ok($$select or_private.send_chat_to_many(gen_random_uuid(),'{}','x')$$,'22023','invalid_recipients','nobody chosen');
select pg_temp.be('a');
select is((select count(*)::int from notifications where kind='chat_message'),1,'the client is told once');
select throws_ok(format('select or_private.send_chat_to_many(gen_random_uuid(),%L::uuid[],''x'')',(select array_agg(rel) from p where who='a')),'42501','coach_required','a trainee cannot use it');

select pg_temp.be('c1');
select throws_ok(format('select or_private.set_followup_cadence(%L,current_date,''08:00'',''weekly'',true)',(select rel from p where who='a')),'42501','invalid_followup','weekly stays part of PREMIUM');
select throws_ok(format('select or_private.set_followup_cadence(%L,current_date,''08:00'',''monthly'',true)',(select rel from p where who='x')),'42501','invalid_followup','not her client');
select lives_ok(format('select or_private.set_followup_cadence(%L,%L,''08:00'',''fortnightly'',true)',(select rel from p where who='a'),(select max(tomorrow) from p)),'every two weeks for one person');
select throws_ok($$select or_private.set_followup_rhythm(current_date,'08:00','weekly',true)$$,'22023','invalid_followup','weekly is not a rhythm for everyone');
select lives_ok($$select or_private.set_followup_rhythm((select max(tomorrow) from p),'08:00','monthly',true)$$,'monthly for everyone');
reset role;
select or_private.run_engagement_jobs(((or_private.today()+1)+time '09:00') at time zone 'Asia/Jerusalem');
select or_private.run_engagement_jobs(((or_private.today()+15)+time '09:00') at time zone 'Asia/Jerusalem');
select results_eq($$select scheduled_date-or_private.today(),scheduled_date-period_start from checkins where relationship_id=(select rel from p where who='a') order by 1$$,
  $$values (1,14),(15,14)$$,'a two-week questionnaire arrives every two weeks');
select is((select count(*)::int from checkins where relationship_id=(select rel from p where who='b')),1,'the monthly client got one');

-- Ending: access closes for both, the history stays, and only a new invitation opens it again.
set local role authenticated;
select pg_temp.be('c1');
select lives_ok(format('select close_relationship_v1(%L)',(select rel from p where who='a')),'the coach ends the coaching');
select is((select count(*)::int from chat_messages where relationship_id=(select rel from p where who='a')),0,'the conversation is closed to reading');
reset role;
select is((select count(*)::int from chat_messages where relationship_id=(select rel from p where who='a')),1,'and it is still stored');
select is((select status from memberships where relationship_id=(select rel from p where who='a')),'active','the package record is untouched');
select * from finish();
rollback;
