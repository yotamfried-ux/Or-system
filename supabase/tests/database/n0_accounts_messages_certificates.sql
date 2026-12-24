begin;
set local timezone='Asia/Jerusalem';
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(31);
insert into auth.users(id,email) select ('97000000-0000-4000-8000-00000000000'||n)::uuid,'n0.'||n||'@example.test' from generate_series(1,4) n;
insert into auth.sessions(id,user_id) select ('97000000-0001-4000-8000-00000000000'||n)::uuid,('97000000-0000-4000-8000-00000000000'||n)::uuid from generate_series(1,4) n;
\set coach '97000000-0000-4000-8000-000000000001'
\set trainee '97000000-0000-4000-8000-000000000002'
\set coach2 '97000000-0000-4000-8000-000000000003'
\set trainee2 '97000000-0000-4000-8000-000000000004'
\set rel '97000000-0002-4000-8000-000000000001'
\set c1 '{"sub":"97000000-0000-4000-8000-000000000001","session_id":"97000000-0001-4000-8000-000000000001","role":"authenticated"}'
\set t1 '{"sub":"97000000-0000-4000-8000-000000000002","session_id":"97000000-0001-4000-8000-000000000002","role":"authenticated"}'
\set c2 '{"sub":"97000000-0000-4000-8000-000000000003","session_id":"97000000-0001-4000-8000-000000000003","role":"authenticated"}'
\set t2 '{"sub":"97000000-0000-4000-8000-000000000004","session_id":"97000000-0001-4000-8000-000000000004","role":"authenticated"}'
update public.profiles set role='coach' where id in (:'coach',:'coach2');
insert into public.coach_trainees(id,coach_id,trainee_id,active) values(:'rel',:'coach',:'trainee',true),
 ('97000000-0002-4000-8000-000000000002',:'coach2',:'trainee2',true);

-- Which area an account belongs to.
set local role or_identity;
select auth.account_role(:'coach') as coach_area,auth.account_role(:'trainee') as trainee_area \gset
insert into auth.passkeys(id,user_id,public_key) values(repeat('k',43),:'trainee',decode(repeat('01',77),'hex'));
reset role;
select is(:'coach_area'::text,'coach','a coach account opens the coach area');
select is(:'trainee_area'::text,'trainee','a trainee account opens the trainee area');
select is((select count(*) from auth.passkeys where user_id=:'trainee'),1::bigint,'the sign-in service stores a quick sign-in key');
set local role authenticated;
set local request.jwt.claims=:'t1';
select throws_ok(format('select auth.account_role(%L)',:'coach'),'42501',null,'accounts cannot ask about each other');
select throws_ok('select * from auth.passkeys','42501',null,'keys are not readable by accounts');
select throws_ok('select * from auth.passkey_challenges','42501',null,'challenges are not readable by accounts');
reset role;

-- One name.
insert into public.onboarding(relationship_id,full_name) values(:'rel','דני כהן');
select is((select display_name from public.profiles where id=:'trainee'),'דני כהן','the joining name becomes the account name');
set local role authenticated;
set local request.jwt.claims=:'t1';
select public.set_display_name_v1('דניאל כהן');
reset role;
select is((select full_name from public.onboarding where relationship_id=:'rel'),'דניאל כהן','a corrected account name reaches the coach''s file');
update public.onboarding set full_name=null where relationship_id=:'rel';
select is((select display_name from public.profiles where id=:'trainee'),'דניאל כהן','an emptied draft does not erase the name');

-- Unread messages.
set local role authenticated;
set local request.jwt.claims=:'t1';
select lives_ok(format('select public.send_chat_message_v1(%L,gen_random_uuid(),%L)',:'rel','היי'),'the trainee writes');
set local request.jwt.claims=:'c1';
select is((select count(*) from public.notifications where kind='chat_message' and read_at is null),1::bigint,'the coach has one new message');
set local request.jwt.claims=:'t2';
select throws_ok(format('select or_private.read_chat(%L)',:'rel'),'42501','relationship_unavailable','another trainee cannot mark it');
set local request.jwt.claims=:'c2';
select throws_ok(format('select or_private.read_chat(%L)',:'rel'),'42501','relationship_unavailable','another coach cannot mark it');
set local request.jwt.claims=:'t1';
select or_private.read_chat(:'rel');
set local request.jwt.claims=:'c1';
select is((select count(*) from public.notifications where kind='chat_message' and read_at is null),1::bigint,'the sender reading does not clear it for the coach');
select or_private.read_chat(:'rel');
select is((select count(*) from public.notifications where kind='chat_message' and read_at is null),0::bigint,'opening the conversation does');
reset role;
set local request.jwt.claims='{}';

-- Certificates: closed to the coach unless the approved policy names the coach.
select is((select count(*) from or_private.medical_policies where coach_reviews),0::bigint,'the migration approves no one');
insert into public.content_versions(id,kind,tier,version,content,approved_at) values
 ('97000000-0003-4000-8000-000000000001','health',null,99005,'{"questions":[{"id":"fixture","text":"Synthetic fixture"}]}',now()),
 ('97000000-0003-4000-8000-000000000002','collection_notice','health',99005,'{"text":"synthetic","controller":"synthetic","purpose":"test"}',now());
insert into or_private.medical_policies(version,certificate_max_age_months,renewal_interval_months,declaration_interval_months,basis,approved_at,validity_basis,coach_reviews)
 values(99010,3,12,24,'synthetic private',now(),'renewal',false);
set local role authenticated;
set local request.jwt.claims=:'t1';
select public.acknowledge_notice_v1('health','97000000-0003-4000-8000-000000000002');
select (public.submit_health_v1(:'rel','97000000-0003-4000-8000-000000000001','Synthetic Trainee','{"fixture":true}',gen_random_uuid())).id as decl \gset
select is((or_private.clearance_upload_context(:'rel')->>'coach')::boolean,false,'the form says the coach will not see it');
\set asset '97000000-0005-4000-8000-000000000001'
select or_private.clearance_upload(:'rel',:'decl',99010,'97000000-0003-4000-8000-000000000002',current_date,:'asset',false);
reset role;
insert into storage.objects(bucket_id,name) values('or-medical-documents',:'asset');
set local role authenticated;
select or_private.clearance_upload(:'rel',:'decl',99010,'97000000-0003-4000-8000-000000000002',current_date,:'asset',true);
reset role;
select id as cert from public.medical_clearances where media_id=:'asset' \gset
-- A later policy that names the coach does not open what was handed in before it.
insert into or_private.medical_policies(version,certificate_max_age_months,renewal_interval_months,declaration_interval_months,basis,approved_at,validity_basis,coach_reviews)
 values(99011,3,12,24,'synthetic coach review',now(),'renewal',true);
set local role authenticated;
set local request.jwt.claims=:'c1';
select is(or_private.certificate_for_review(:'rel'),null::jsonb,'an earlier certificate stays closed');
select throws_ok(format('select * from or_private.certificate_file(%L)',:'cert'),'42501','relationship_unavailable','so does its file');
select throws_ok(format('select or_private.decide_certificate(%L,false,null)',:'cert'),'42501','relationship_unavailable','and its decision');
reset role;
-- The same certificate, handed in under the policy that names the coach.
alter table public.medical_clearances disable trigger user;
update public.medical_clearances set submitted_policy_version=99011 where id=:'cert';
alter table public.medical_clearances enable trigger user;
set local role authenticated;
select is(or_private.certificate_for_review(:'rel')->>'state','pending','the coach sees it waiting');
select is((select object_name from or_private.certificate_file(:'cert')),:'asset','and can open it');
set local request.jwt.claims=:'c2';
select is(or_private.certificate_for_review(:'rel'),null::jsonb,'another coach sees nothing');
select throws_ok(format('select * from or_private.certificate_file(%L)',:'cert'),'42501','relationship_unavailable','another coach cannot open it');
set local request.jwt.claims=:'t1';
select throws_ok(format('select or_private.decide_certificate(%L,true,current_date+30)',:'cert'),'42501','relationship_unavailable','a trainee cannot approve their own certificate');
set local request.jwt.claims=:'c1';
select throws_ok(format('select or_private.decide_certificate(%L,true,current_date+4000)',:'cert'),'22023','invalid_clearance_validity','validity stays within the policy');
select lives_ok(format('select or_private.decide_certificate(%L,true,current_date+30)',:'cert'),'the coach accepts it');
set local request.jwt.claims=:'t1';
select is(public.health_status_v1(:'rel')->>'state','current','the trainee may train');
set local request.jwt.claims=:'c1';
select throws_ok(format('select or_private.decide_certificate(%L,false,null)',:'cert'),'55000','clearance_review_final','a decision is final');
reset role;
select is((select count(*) from or_private.audit_events where action='medical_document_viewed' and relationship_id=:'rel'),1::bigint,'each viewing is recorded');
select is(or_private.active_medical_policy() is not null,true,'fixture policy only');
select * from finish();
rollback;
