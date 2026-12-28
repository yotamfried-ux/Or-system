-- A trainee has one coach at a time: the second invitation neither replaces the first coach nor is used up.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public,extensions,or_private;
select plan(8);
insert into auth.users(id,email,email_confirmed_at) values
 ('7c000000-0000-4000-8000-000000000001','one.coach@example.test',now()),
 ('7c000000-0000-4000-8000-000000000002','two.coach@example.test',now()),
 ('7c000000-0000-4000-8000-000000000003','one.trainee@example.test',now());
insert into auth.sessions(id,user_id) values ('7c000000-0001-4000-8000-000000000003','7c000000-0000-4000-8000-000000000003');
update public.profiles set role='coach' where id in ('7c000000-0000-4000-8000-000000000001','7c000000-0000-4000-8000-000000000002');
insert into or_private.invitations(coach_id,email_digest,token_digest,expires_at)
 select c::uuid,digest('one.trainee@example.test','sha256'),digest(repeat(t,64),'sha256'),now()+interval '1 day'
 from (values ('7c000000-0000-4000-8000-000000000001','a'),('7c000000-0000-4000-8000-000000000002','b')) v(c,t);

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"7c000000-0000-4000-8000-000000000003","session_id":"7c000000-0001-4000-8000-000000000003","role":"authenticated"}',true);
select lives_ok($$select accept_invitation_v1(repeat('a',64))$$,'the first invitation is accepted');
select throws_ok($$select accept_invitation_v1(repeat('b',64))$$,'42501','trainee_has_coach','a second coach is refused');
select lives_ok($$select accept_invitation_v1(repeat('a',64))$$,'opening the first invitation again is harmless');
reset role;
select results_eq($$select coach_id from coach_trainees where trainee_id='7c000000-0000-4000-8000-000000000003' and active$$,
 $$values ('7c000000-0000-4000-8000-000000000001'::uuid)$$,'the first coach stays');
select is((select accepted_by from or_private.invitations where token_digest=digest(repeat('b',64),'sha256')),null::uuid,'the second invitation is not used up');

update coach_trainees set active=false,closed_at=clock_timestamp() where trainee_id='7c000000-0000-4000-8000-000000000003';
set local role authenticated;
select lives_ok($$select accept_invitation_v1(repeat('b',64))$$,'after the first coaching ends the same invitation works');
reset role;
select throws_ok($$update coach_trainees set active=true,closed_at=null where coach_id='7c000000-0000-4000-8000-000000000001' and trainee_id='7c000000-0000-4000-8000-000000000003'$$,
 '42501','trainee_has_coach','an ended coaching cannot come back beside the new one');
select is((select count(*) from coach_trainees where trainee_id='7c000000-0000-4000-8000-000000000003' and active),1::bigint,'one active coach');
select * from finish();
rollback;
