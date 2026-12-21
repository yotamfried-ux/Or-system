-- Run inside a transaction with a synthetic, isolated declaration version.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(8);

insert into auth.users(id,email) values
 ('95000000-0000-4000-8000-000000000001','declaration.coach@example.test'),
 ('95000000-0000-4000-8000-000000000002','declaration.trainee@example.test');
insert into auth.sessions(id,user_id) values
 ('95000000-0001-4000-8000-000000000001','95000000-0000-4000-8000-000000000001'),
 ('95000000-0001-4000-8000-000000000002','95000000-0000-4000-8000-000000000002');
update public.profiles set role='coach' where id='95000000-0000-4000-8000-000000000001';
insert into public.coach_trainees(id,coach_id,trainee_id,active)
 values('95000000-0002-4000-8000-000000000001','95000000-0000-4000-8000-000000000001','95000000-0000-4000-8000-000000000002',true);
insert into public.content_versions(id,kind,tier,version,content,approved_at) values
 ('95000000-0003-4000-8000-000000000001','health',null,99001,
  '{"questions":[{"id":"fixture","text":"Synthetic fixture"}]}',now());
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"95000000-0000-4000-8000-000000000002","session_id":"95000000-0001-4000-8000-000000000002","role":"authenticated"}',true);
select set_config('or.test.signed',(public.submit_health_v1(
  '95000000-0002-4000-8000-000000000001','95000000-0003-4000-8000-000000000001',
  'Synthetic Trainee','{"fixture":true}','95000000-0004-4000-8000-000000000001')).id::text,true);
select throws_ok($$select or_private.declaration_notes(current_setting('or.test.signed')::uuid,null,'  ')$$,
 '22023','details_required','a positive answer needs nonempty details');
select lives_ok($$select or_private.declaration_notes(current_setting('or.test.signed')::uuid,'first','detail')$$,'save details once');
select lives_ok($$select or_private.declaration_notes(current_setting('or.test.signed')::uuid,'first','detail')$$,'matching replay succeeds');
select throws_ok($$select or_private.declaration_notes(current_setting('or.test.signed')::uuid,'changed','detail')$$,
 '23505','health_request_conflict','changed limitations cannot be acknowledged as a replay');
select throws_ok($$select or_private.declaration_notes(current_setting('or.test.signed')::uuid,'first','other')$$,
 '23505','health_request_conflict','changed details cannot be acknowledged as a replay');
select is((select limitations||'/'||details from public.declaration_details where declaration_id=current_setting('or.test.signed')::uuid),
  'first/detail','first acknowledged notes are intact');
select set_config('request.jwt.claims','{"sub":"95000000-0000-4000-8000-000000000001","session_id":"95000000-0001-4000-8000-000000000001","role":"authenticated"}',true);
select is((select count(*) from public.declaration_details where declaration_id=current_setting('or.test.signed')::uuid),0::bigint,'coach cannot see private details');
select throws_ok($$select or_private.declaration_notes(current_setting('or.test.signed')::uuid,'changed','other')$$,
 '42501',null,'coach cannot attach or probe trainee notes');
select * from finish();
rollback;
