-- Joining before the health declaration and the terms exist, and requiring each one again once it is published.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public,extensions,or_private;
select plan(21);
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

-- Someone who joined before the documents existed.
select is(or_private.my_missing_documents('2a000000-0002-4000-8000-000000000002'),'{"health":false,"terms":false}'::jsonb,'nothing is missing after both signatures');
select throws_ok($$select or_private.my_missing_documents('2a000000-0002-4000-8000-000000000001')$$,'42501','relationship_unavailable','another trainee''s state is private');
select throws_ok($$select or_private.missing_documents('2a000000-0002-4000-8000-000000000001')$$,'42501',null,'the internal check is not callable');
select set_config('request.jwt.claims','{"sub":"2a000000-0000-4000-8000-000000000002","session_id":"2a000000-0001-4000-8000-000000000002","role":"authenticated"}',true);
select is(or_private.my_missing_documents('2a000000-0002-4000-8000-000000000001'),'{"health":true,"terms":true}'::jsonb,'both are asked from someone who joined earlier');
reset role;
create temp table started(relationship_id uuid);
create trigger start_check before insert on started for each row execute function or_private.check_workout_health();
select throws_ok($$insert into started values('2a000000-0002-4000-8000-000000000001')$$,'PT409','documents_required','a new workout waits for the signatures');
select lives_ok($$insert into started values('2a000000-0002-4000-8000-000000000002')$$,'a workout starts after both are signed');
insert into public.content_versions(kind,tier,version,content,approved_at) values
 ('terms','basic',2,'{"text":"Later fixture","disclaimer":"Synthetic fixture"}',now());
select is(or_private.missing_documents('2a000000-0002-4000-8000-000000000002')->>'terms','false','a later version does not void a signed agreement');
update public.health_declarations set expires_on=or_private.today() where relationship_id='2a000000-0002-4000-8000-000000000002';
select is(or_private.missing_documents('2a000000-0002-4000-8000-000000000002')->>'health','true','an expired declaration is asked for again');

-- The same terms are published for every plan: one signature covers a change of plan. Different terms are signed again.
insert into public.content_versions(id,kind,tier,version,content,approved_at)
select ('2a000000-0004-4000-8000-00000000000'||n)::uuid,'terms',t,10,jsonb_build_object('text',x,'disclaimer','Synthetic fixture','service_policy','v2'),now()
from (values(1,'basic','Same'),(2,'premium','Same'),(3,'personal','Other')) v(n,t,x);
insert into public.membership_policies(terms_id,freeze_max_days,freeze_notice_days,approved_at)
select id,14,0,now() from public.content_versions where version=10 and kind='terms';
insert into public.consents(relationship_id,content_version_id,signed_name)
values('2a000000-0002-4000-8000-000000000002','2a000000-0004-4000-8000-000000000001','Second');
select ok(or_private.agreed_terms('2a000000-0002-4000-8000-000000000002','2a000000-0004-4000-8000-000000000002'),'the same terms of another plan are covered');
select ok(not or_private.agreed_terms('2a000000-0002-4000-8000-000000000002','2a000000-0004-4000-8000-000000000003'),'different terms are not covered');
select ok(not or_private.agreed_terms('2a000000-0002-4000-8000-000000000001','2a000000-0004-4000-8000-000000000001'),'a signature covers only the person who signed');
prepare open_plan(text) as insert into public.memberships(relationship_id,tier,starts_on,ends_on,initial_months,policy_id)
  select '2a000000-0002-4000-8000-000000000002',$1,or_private.today(),or_private.today()+90,3,p.id
  from public.membership_policies p join public.content_versions c on c.id=p.terms_id where c.tier=$1 and c.version=10;
select throws_ok('execute open_plan(''personal'')','PT409','signed_terms_required','a plan with different terms waits for its signature');
select lives_ok('execute open_plan(''premium'')','a plan with the same terms opens without a second signature');
select * from finish();
rollback;
