begin;
set local timezone='Asia/Jerusalem';
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(45);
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

-- The health declaration: open to the client's own coach once its trainee signed or shared it as such.
insert into public.content_versions(id,kind,tier,version,content,approved_at) values
 ('97000000-0003-4000-8000-000000000001','health',null,99005,'{"questions":[{"id":"a","text":"First"},{"id":"b","text":"Second"}]}',now());
\set decl '97000000-0004-4000-8000-000000000001'
insert into public.health_declarations(id,relationship_id,content_version_id,signed_name,expires_on,answers,clearance_required)
 values(:'decl',:'rel','97000000-0003-4000-8000-000000000001','Synthetic Signer',current_date+700,'{"a":false,"b":true}',true);
insert into public.declaration_details(declaration_id,details) values(:'decl','Synthetic detail');
set local role authenticated;
set local request.jwt.claims=:'c1';
select is(or_private.client_declaration(:'rel'),'{"shared":false}'::jsonb,'an unshared declaration tells the coach nothing');
select is((select count(*) from public.health_declarations where id=:'decl'),0::bigint,'the table itself stays closed to the coach');
select throws_ok(format('select or_private.share_declaration(%L)',:'decl'),'42501','relationship_unavailable','the coach cannot open it alone');
set local request.jwt.claims=:'t2';
select throws_ok(format('select or_private.share_declaration(%L)',:'decl'),'42501','relationship_unavailable','another trainee cannot share it');
select is(or_private.declaration_shared(:'decl'),false,'another trainee learns nothing');
set local request.jwt.claims=:'t1';
select throws_ok(format('select or_private.client_declaration(%L)',:'rel'),'42501','relationship_unavailable','the coach view is for the coach');
select lives_ok(format('select or_private.share_declaration(%L)',:'decl'),'its trainee shares it');
select lives_ok(format('select or_private.share_declaration(%L)',:'decl'),'sharing again changes nothing');
select is(or_private.declaration_shared(:'decl'),true,'the trainee sees that it is shared');
set local request.jwt.claims=:'c1';
select is(or_private.client_declaration(:'rel')->'answers','[{"yes":false,"text":"First"},{"yes":true,"text":"Second"}]'::jsonb,'the coach reads the answers in order');
select is(or_private.client_declaration(:'rel')->>'details','Synthetic detail','and the detail');
select is((select count(*) from public.notifications where relationship_id=:'rel' and kind='health_declared'),1::bigint,'the coach is told once');
set local request.jwt.claims=:'c2';
select throws_ok(format('select or_private.client_declaration(%L)',:'rel'),'42501','relationship_unavailable','another coach cannot read it');
reset role;

-- The certificate attached to it.
\set png '\\x89504e470d0a1a0a0000000000000000'
\set cert '97000000-0005-4000-8000-000000000001'
select or_private.today() as today,(or_private.today()-interval '3 months')::date-3 as stale \gset
set local role authenticated;
set local request.jwt.claims=:'t1';
select is(or_private.certificate_state(:'rel'),'{"needed":true,"files":[]}'::jsonb,'a yes needs a certificate');
select throws_ok(format('select or_private.attach_certificate(%L,%L,%L,%L,%L)',:'rel',:'cert',:'today'::date+1,'image/png',:'png'),'22023','certificate_date','not issued in the future');
select throws_ok(format('select or_private.attach_certificate(%L,%L,%L,%L,%L)',:'rel',:'cert',:'stale'::date,'image/png',:'png'),'22023','certificate_date','not older than three months');
select lives_ok(format('select or_private.attach_certificate(%L,%L,%L,%L,%L)',:'rel',:'cert',:'today','image/png',:'png'),'its trainee attaches it');
select lives_ok(format('select or_private.attach_certificate(%L,%L,%L,%L,%L)',:'rel',:'cert',:'today','image/png',:'png'),'sending it again changes nothing');
select throws_ok(format('select or_private.attach_certificate(%L,%L,%L,%L,%L)',:'rel',:'cert',:'today'::date-1,'image/png',:'png'),'22023','invalid_certificate','an id belongs to one file');
select is(jsonb_array_length(or_private.certificate_state(:'rel')->'files'),1,'one file is kept');
select throws_ok('select * from or_private.certificates','42501',null,'the table is closed');
set local request.jwt.claims=:'t2';
select is((select count(*) from or_private.certificate_file(:'cert')),0::bigint,'another trainee gets no file');
select throws_ok(format('select or_private.certificate_state(%L)',:'rel'),'42501','relationship_unavailable','nor its state');
select throws_ok(format('select or_private.remove_certificate(%L)',:'cert'),'42501','relationship_unavailable','nor removes it');
set local request.jwt.claims=:'c2';
select is((select count(*) from or_private.certificate_file(:'cert')),0::bigint,'another coach gets no file');
set local request.jwt.claims=:'c1';
select is((select file from or_private.certificate_file(:'cert')),:'png'::bytea,'the coach opens the exact file');
select throws_ok(format('select or_private.remove_certificate(%L)',:'cert'),'42501','relationship_unavailable','the coach does not remove it');
select is((select count(*) from public.notifications where relationship_id=:'rel' and kind='certificate_attached' and read_at is null),1::bigint,'the coach is told');
set local request.jwt.claims=:'t1';
select lives_ok(format('select or_private.remove_certificate(%L)',:'cert'),'its trainee takes out a wrong file');
reset role;
select is((select count(*) from public.notifications where relationship_id=:'rel' and kind='certificate_attached' and read_at is null),0::bigint,'and the alert goes with it');
select * from finish();
rollback;
