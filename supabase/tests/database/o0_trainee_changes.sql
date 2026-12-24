-- A trainee's change of a workout reaches the coach, and a day can be taken out of the protein diary.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
set local time zone 'Asia/Jerusalem';
select plan(16);
\set rel 'a7700000-0000-4000-8002-000000000001'
\set coach '{"sub":"a7700000-0000-4000-8000-000000000001","session_id":"a7700000-0000-4000-8001-000000000001","role":"authenticated"}'
\set trainee '{"sub":"a7700000-0000-4000-8000-000000000002","session_id":"a7700000-0000-4000-8001-000000000002","role":"authenticated"}'
insert into auth.users(id,email) values
 ('a7700000-0000-4000-8000-000000000001','alerts-coach@example.test'),
 ('a7700000-0000-4000-8000-000000000002','alerts-client@example.test');
insert into auth.sessions(id,user_id) values
 ('a7700000-0000-4000-8001-000000000001','a7700000-0000-4000-8000-000000000001'),
 ('a7700000-0000-4000-8001-000000000002','a7700000-0000-4000-8000-000000000002');
update profiles set role='coach' where id='a7700000-0000-4000-8000-000000000001';
insert into coach_trainees(id,coach_id,trainee_id)
 values(:'rel','a7700000-0000-4000-8000-000000000001','a7700000-0000-4000-8000-000000000002');
select set_config('fixture.'||k,((current_date+n)::timestamp+time '10:00')::timestamptz::text,true) from (values('a',5),('b',6),('c',7)) v(k,n);
select extract(epoch from current_setting('fixture.a')::timestamptz)::bigint a,extract(epoch from current_setting('fixture.b')::timestamptz)::bigint b,extract(epoch from current_setting('fixture.c')::timestamptz)::bigint c \gset
create temp view waiting as select kind||' '||split_part(dedupe_key,':',4)||'>'||split_part(dedupe_key,':',5) as alert from public.notifications
  where relationship_id='a7700000-0000-4000-8002-000000000001' and kind like 'booking\_%' and read_at is null;
set local role authenticated;
set local request.jwt.claims=:'coach';
select save_exercise_v1('a7700000-0000-4000-8011-000000000001','Exercise','legs',array['barbell'],'Brace','');
select publish_program_v1('a7700000-0000-4000-8012-000000000001','Test',0,'[{"key":"A","name":"Session A","classification":"full_body","groups":[{"type":"regular","exercises":[{"exercise_id":"a7700000-0000-4000-8011-000000000001","sets":[{"reps":8,"rest_seconds":60}]}]}]}]');
select assign_program_v1('a7700000-0000-4000-8006-000000000001',:'rel','a7700000-0000-4000-8012-000000000001',1);
select schedule_workout_v1('a7700000-0000-4000-8007-000000000001','a7700000-0000-4000-8006-000000000001','A',current_setting('fixture.a')::timestamptz,'Asia/Jerusalem');
select throws_ok($$select or_private.trainee_change_booking('a7700000-0000-4000-8007-000000000001',0,null,false)$$,'PT404','calendar_workout_not_found','the coach does not use the trainee''s path');
set local request.jwt.claims=:'trainee';
select lives_ok($$select or_private.trainee_change_booking('a7700000-0000-4000-8007-000000000001',0,current_setting('fixture.b')::timestamptz,false)$$,'the trainee moves a workout');
select lives_ok($$select or_private.trainee_change_booking('a7700000-0000-4000-8007-000000000001',0,current_setting('fixture.b')::timestamptz,false)$$,'the same request again is accepted');
reset role;
select results_eq('select alert from waiting',format('values(%L)','booking_moved '||:'a'||'>'||:'b'),'the coach has one alert, with the old and the new time');
select is((select recipient_id::text||' '||urgency from notifications where relationship_id=:'rel' and kind='booking_moved'),'a7700000-0000-4000-8000-000000000001 attention','it is for the coach');
set local role authenticated;
select lives_ok($$select or_private.trainee_change_booking('a7700000-0000-4000-8007-000000000001',1,current_setting('fixture.c')::timestamptz,false)$$,'moved a second time');
reset role;
select results_eq('select alert from waiting',format('values(%L)','booking_moved '||:'a'||'>'||:'c'),'still one alert, from the time the coach knew');
set local role authenticated;
select lives_ok($$select or_private.trainee_change_booking('a7700000-0000-4000-8007-000000000001',2,current_setting('fixture.a')::timestamptz,false)$$,'moved back');
reset role;
select is_empty('select alert from waiting','nothing changed for the coach, so nothing is waiting');
set local role authenticated;
select lives_ok($$select or_private.trainee_change_booking('a7700000-0000-4000-8007-000000000001',3,null,false)$$,'cancelled');
reset role;
select results_eq('select alert from waiting',format('values(%L)','booking_cancelled '||:'a'||'>'),'the coach sees the cancellation');

insert into protein_entries(relationship_id,consumed_on,grams) values(:'rel',current_date,90),(:'rel',current_date-1,100);
set local role authenticated;
set local request.jwt.claims=:'coach';
select throws_ok(format('select or_private.remove_protein(%L,current_date)',:'rel'),'42501','relationship_unavailable','the coach cannot remove a day');
set local request.jwt.claims=:'trainee';
select lives_ok(format('select or_private.remove_protein(%L,current_date)',:'rel'),'the trainee removes a day');
select lives_ok(format('select or_private.remove_protein(%L,current_date)',:'rel'),'a day that is already gone stays gone');
reset role;
select is((select sum(grams) from protein_entries where relationship_id=:'rel'),100::numeric,'the other day stays');
set local role anon;
select throws_ok(format('select or_private.remove_protein(%L,current_date)',:'rel'),'42501',null,'a visitor cannot call it');
reset role;
select * from finish();
rollback;
