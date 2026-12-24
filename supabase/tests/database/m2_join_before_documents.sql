-- Joining before the health declaration and the terms exist, and requiring each one again once it is published.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public,extensions,or_private;
select plan(8);
insert into auth.users(id,email) values
 ('2a000000-0000-4000-8000-000000000001','join.coach@example.test'),
 ('2a000000-0000-4000-8000-000000000002','join.first@example.test'),
 ('2a000000-0000-4000-8000-000000000003','join.second@example.test');
insert into auth.sessions(id,user_id) values
 ('2a000000-0001-4000-8000-000000000002','2a000000-0000-4000-8000-000000000002'),
 ('2a000000-0001-4000-8000-000000000003','2a000000-0000-4000-8000-000000000003');
update public.profiles set role='coach' where id='2a000000-0000-4000-8000-000000000001';
insert into public.coach_trainees(id,coach_id,trainee_id,active) values
 ('2a000000-0002-4000-8000-000000000001','2a000000-0000-4000-8000-000000000001','2a000000-0000-4000-8000-000000000002',true),
 ('2a000000-0002-4000-8000-000000000002','2a000000-0000-4000-8000-000000000001','2a000000-0000-4000-8000-000000000003',true);
select is(or_private.active_content('health',null),null::uuid,'no health declaration is published');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"2a000000-0000-4000-8000-000000000002","session_id":"2a000000-0001-4000-8000-000000000002","role":"authenticated"}',true);
select throws_ok($$select save_onboarding_v1('2a000000-0002-4000-8000-000000000001',0,'{"full_name":"First"}',true)$$,
 '22023','onboarding_fields_required','the basic details are required all the same');
select lives_ok($$select save_onboarding_v1('2a000000-0002-4000-8000-000000000001',0,'{"full_name":"First","birth_date":"1995-06-15","email":"join.first@example.test","phone":"050-0000000","preferred_address":"First","city":"City","tier":"basic"}',true)$$,
 'joining finishes while there is nothing to sign');
reset role;

insert into public.content_versions(id,kind,tier,version,content,approved_at) values
 ('2a000000-0003-4000-8000-000000000001','health',null,1,'{"questions":[{"id":"fixture","text":"Synthetic fixture"}]}',now());
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"2a000000-0000-4000-8000-000000000003","session_id":"2a000000-0001-4000-8000-000000000003","role":"authenticated"}',true);
select save_onboarding_v1('2a000000-0002-4000-8000-000000000002',0,'{"full_name":"Second","birth_date":"1995-06-15","email":"join.second@example.test","phone":"050-0000000","preferred_address":"Second","city":"City","tier":"basic"}',false);
prepare finish as select save_onboarding_v1('2a000000-0002-4000-8000-000000000002',1,'{}',true);
select throws_ok('execute finish','22023','onboarding_consents_required','a published declaration is required at once');
select lives_ok($$select submit_health_v1('2a000000-0002-4000-8000-000000000002','2a000000-0003-4000-8000-000000000001','Second','{"fixture":false}')$$,'the declaration is signed');
reset role;
insert into public.content_versions(id,kind,tier,version,content,approved_at) values
 ('2a000000-0003-4000-8000-000000000002','terms','basic',1,'{"text":"Synthetic fixture","disclaimer":"Synthetic fixture"}',now());
set local role authenticated;
select throws_ok('execute finish','22023','onboarding_consents_required','published terms are required at once');
select lives_ok($$select accept_terms_v1('2a000000-0002-4000-8000-000000000002','2a000000-0003-4000-8000-000000000002','Second')$$,'the terms are accepted');
select lives_ok('execute finish','joining finishes after both are signed');
select * from finish();
rollback;
