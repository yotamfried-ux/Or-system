-- A trainee corrects and removes a measurement, and changes the fixed side of one limb.
begin;
create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
set local search_path=public,extensions;
select no_plan();
\set rel '9b000000-0000-4000-c000-000000000001'
\set t1 '{"sub":"9b000000-0000-4000-a000-000000000001","session_id":"9b000000-0000-4000-b000-000000000001","role":"authenticated"}'
\set c1 '{"sub":"9b000000-0000-4000-a000-000000000002","session_id":"9b000000-0000-4000-b000-000000000002","role":"authenticated"}'
\set t2 '{"sub":"9b000000-0000-4000-a000-000000000003","session_id":"9b000000-0000-4000-b000-000000000003","role":"authenticated"}'
insert into auth.users(id,email) select ('9b000000-0000-4000-a000-00000000000'||n)::uuid,'mc-'||n||'@example.test' from generate_series(1,3) n;
insert into auth.sessions(id,user_id) select ('9b000000-0000-4000-b000-00000000000'||n)::uuid,('9b000000-0000-4000-a000-00000000000'||n)::uuid from generate_series(1,3) n;
update public.profiles set role='coach' where id='9b000000-0000-4000-a000-000000000002';
insert into public.coach_trainees(id,coach_id,trainee_id,active) values(:'rel','9b000000-0000-4000-a000-000000000002','9b000000-0000-4000-a000-000000000001',true);
insert into public.progress_metrics(relationship_id,measured_on,weight_kg,steps,circumferences_cm,note,updated_at) values
  (:'rel',or_private.today()-7,64,null,'{}',null,'2026-01-01'),(:'rel',or_private.today(),635,9000,'{"waist":71}','n','2026-01-02');
select or_private.today() as today \gset

select ok(not has_function_privilege('anon','or_private.remove_measurement(uuid,date,timestamptz)','execute'),'no anonymous removal');
set local role authenticated;
set local request.jwt.claims=:'t2';
select throws_ok(format('select or_private.amend_measurement(%L,%L,%L,%L,1,null,null,%L,null)',:'rel',:'today','2026-01-02',:'today','{}'),'42501','relationship_unavailable','another trainee cannot correct');
select throws_ok(format('select or_private.remove_measurement(%L,%L,%L)',:'rel',:'today','2026-01-02'),'42501','relationship_unavailable','nor remove');
select throws_ok(format('select or_private.set_measurement_side(%L,%L,%L)',:'rel','arm','left'),'42501','relationship_unavailable','nor change a side');
set local request.jwt.claims=:'c1';
select throws_ok(format('select or_private.remove_measurement(%L,%L,%L)',:'rel',:'today','2026-01-02'),'42501','relationship_unavailable','the coach does not remove it');
set local request.jwt.claims=:'t1';
select throws_ok(format('select or_private.amend_measurement(%L,%L,%L,%L,63.5,null,null,%L,null)',:'rel',:'today','2026-01-01',:'today','{}'),'PT409','stale_revision','a row that changed since is kept');
select throws_ok(format('select or_private.amend_measurement(%L,%L,%L,%L,63.5,null,null,%L,null)',:'rel',:'today','2026-01-02',:'today'::date+1,'{}'),'22023','invalid_measurement_date','not in the future');
select throws_ok(format('select or_private.amend_measurement(%L,%L,%L,%L,null,null,null,%L,%L)',:'rel',:'today','2026-01-02',:'today','{}',' '),'22023','invalid_measurement','an empty row is not a correction');
select throws_ok(format('select or_private.amend_measurement(%L,%L,%L,%L,63.5,null,null,%L,null)',:'rel',:'today','2026-01-02',:'today'::date-7,'{}'),'PT409','measurement_date_taken','two measurements do not share a day');
select lives_ok(format('select or_private.amend_measurement(%L,%L,%L,%L,63.5,null,null,%L,null)',:'rel',:'today','2026-01-02',:'today'::date-1,'{"waist":70}'),'values and date are corrected');
select lives_ok(format('select or_private.amend_measurement(%L,%L,%L,%L,63.5,null,null,%L,null)',:'rel',:'today','2026-01-02',:'today'::date-1,'{"waist":70}'),'sending it again changes nothing');
select results_eq(format('select weight_kg,steps,circumferences_cm,note from public.progress_metrics where relationship_id=%L and measured_on=%L',:'rel',:'today'::date-1),
  $$values (63.5::numeric,null::int,'{"waist":70}'::jsonb,null::text)$$,'cleared values are gone');
select throws_ok(format('select or_private.remove_measurement(%L,%L,%L)',:'rel',:'today'::date-7,'2026-01-02'),'PT409','stale_revision','removal checks what was seen');
reset role;
insert into or_private.legal_holds(id,profile_id,reason) values(gen_random_uuid(),'9b000000-0000-4000-a000-000000000001','synthetic');
set local role authenticated;
select throws_ok(format('select or_private.remove_measurement(%L,%L,%L)',:'rel',:'today'::date-7,'2026-01-01'),'PT409','measurement_on_hold','a legal hold keeps it');
reset role;
update or_private.legal_holds set released_at=now() where profile_id='9b000000-0000-4000-a000-000000000001';
set local role authenticated;
select lives_ok(format('select or_private.remove_measurement(%L,%L,%L)',:'rel',:'today'::date-7,'2026-01-01'),'its trainee removes it');
select lives_ok(format('select or_private.remove_measurement(%L,%L,%L)',:'rel',:'today'::date-7,'2026-01-01'),'removing it again changes nothing');
select is((select count(*) from public.progress_metrics where relationship_id=:'rel'),1::bigint,'only that row is gone');
select lives_ok(format('select or_private.set_measurement_side(%L,%L,%L)',:'rel','arm','left'),'a side is chosen');
select lives_ok(format('select or_private.set_measurement_side(%L,%L,%L)',:'rel','leg','right'),'for one limb at a time');
select lives_ok(format('select or_private.set_measurement_side(%L,%L,%L)',:'rel','arm','right'),'and can be changed');
select results_eq(format('select arm,leg from public.trainee_preferences where relationship_id=%L',:'rel'),$$values ('right'::text,'right'::text)$$,'the other limb stays');
select throws_ok(format('select or_private.set_measurement_side(%L,%L,%L)',:'rel','arm','up'),'23514',null,'only right or left');
reset role;
select is((select count(*) from or_private.audit_events where relationship_id=:'rel' and action in ('measurement_corrected','measurement_removed')),2::bigint,'both are on record, without values');
select * from finish();
rollback;
