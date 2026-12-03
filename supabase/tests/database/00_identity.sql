begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant execute on all functions in schema extensions to authenticated;
select plan(12);
insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
 ('10000000-0000-4000-8000-000000000001','coach@example.test',now(),'{}'),
 ('10000000-0000-4000-8000-000000000002','trainee@example.test',now(),'{"role":"coach"}'),
 ('10000000-0000-4000-8000-000000000003','stranger@example.test',now(),'{}');
update public.profiles set role='coach' where id='10000000-0000-4000-8000-000000000001';
insert into auth.sessions(id,user_id) values
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001'),
 ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002'),
 ('20000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000003');

select is((select role from public.profiles where id='10000000-0000-4000-8000-000000000002'),'trainee','user metadata cannot set roles');
create temp table test_invite(label text primary key,token text);
grant select, insert on test_invite to authenticated;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","session_id":"20000000-0000-4000-8000-000000000001"}',true);
insert into test_invite select 'first',public.create_invitation_v1('TRAINEE@example.test')->>'token';
insert into test_invite select 'stale',public.create_invitation_v1('trainee@example.test')->>'token';
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000003","session_id":"20000000-0000-4000-8000-000000000003"}',true);
select throws_ok($$select public.accept_invitation_v1((select token from test_invite where label='first'))$$,'42501','invitation_unavailable','invite cannot be redeemed by the wrong identity');
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","session_id":"20000000-0000-4000-8000-000000000002"}',true);
select is(public.accept_invitation_v1((select token from test_invite where label='first')), public.accept_invitation_v1((select token from test_invite where label='first')), 'same actor can retry invite acceptance');
select is((select count(*) from public.coach_trainees),1::bigint,'trainee sees their own relationship');
select is((select count(*) from public.profiles),2::bigint,'participants see each other’s display profile');
select public.close_relationship_v1((select id from public.coach_trainees));
select throws_ok($$select public.accept_invitation_v1((select token from test_invite where label='stale'))$$,
  '42501','invitation_unavailable','an outstanding invitation cannot reopen a closed relationship');
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","session_id":"20000000-0000-4000-8000-000000000001"}',true);
insert into test_invite select 'new',public.create_invitation_v1('trainee@example.test')->>'token';
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","session_id":"20000000-0000-4000-8000-000000000002"}',true);
select lives_ok($$select public.accept_invitation_v1((select token from test_invite where label='new'))$$,'a new invite can deliberately reopen a closed relationship');
reset role;
update auth.users set banned_until=now()+interval '1 day' where id='10000000-0000-4000-8000-000000000002';
set local role authenticated;
select is((select count(*) from public.coach_trainees),0::bigint,'an active ban blocks even a live session');
reset role;
update auth.users set banned_until=null where id='10000000-0000-4000-8000-000000000002';
set local role authenticated;

select throws_ok($$update public.profiles set role='coach'$$,'42501',null,'direct role escalation blocked');
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000003","session_id":"20000000-0000-4000-8000-000000000003"}',true);
select is((select count(*) from public.coach_trainees),0::bigint,'unrelated actor cannot read relationships');
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","session_id":"20000000-0000-4000-8000-000000000003"}',true);
select is((select count(*) from public.coach_trainees),0::bigint,'session must match the actor');
reset role;
delete from auth.sessions where id='20000000-0000-4000-8000-000000000002';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","session_id":"20000000-0000-4000-8000-000000000002"}',true);
select is((select count(*) from public.coach_trainees),0::bigint,'revoked session cannot read relationships');
select * from finish();
rollback;
