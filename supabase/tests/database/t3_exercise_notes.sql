-- What a trainee writes about an exercise: who may write and read it, once only, and an answer that ends the wait.
begin;
create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
set local search_path=public,extensions;
select no_plan();
\set rel '9e000000-0000-4000-c000-000000000001'
\set other '9e000000-0000-4000-c000-000000000002'
\set s1 '9e000000-0000-4000-f000-000000000001'
\set s2 '9e000000-0000-4000-f000-000000000002'
\set i1 '9e000000-0000-4000-9000-000000000001'
\set t1 '{"sub":"9e000000-0000-4000-a000-000000000001","session_id":"9e000000-0000-4000-b000-000000000001","role":"authenticated"}'
\set c1 '{"sub":"9e000000-0000-4000-a000-000000000002","session_id":"9e000000-0000-4000-b000-000000000002","role":"authenticated"}'
\set t2 '{"sub":"9e000000-0000-4000-a000-000000000003","session_id":"9e000000-0000-4000-b000-000000000003","role":"authenticated"}'
\set c2 '{"sub":"9e000000-0000-4000-a000-000000000004","session_id":"9e000000-0000-4000-b000-000000000004","role":"authenticated"}'
insert into auth.users(id,email) select ('9e000000-0000-4000-a000-00000000000'||n)::uuid,'note-'||n||'@example.test' from generate_series(1,4) n;
insert into auth.sessions(id,user_id) select ('9e000000-0000-4000-b000-00000000000'||n)::uuid,('9e000000-0000-4000-a000-00000000000'||n)::uuid from generate_series(1,4) n;
update public.profiles set role='coach' where id in ('9e000000-0000-4000-a000-000000000002','9e000000-0000-4000-a000-000000000004');
insert into public.coach_trainees(id,coach_id,trainee_id,active) values
  (:'rel','9e000000-0000-4000-a000-000000000002','9e000000-0000-4000-a000-000000000001',true),(:'other','9e000000-0000-4000-a000-000000000004','9e000000-0000-4000-a000-000000000003',true);
insert into public.exercises(id,coach_id,name,category) values ('9e000000-0000-4000-e000-000000000001','9e000000-0000-4000-a000-000000000002','press','x');
-- Only the notes are tested here, so the workouts are written directly.
set local session_replication_role=replica;
insert into public.calendar_workouts(id,relationship_id,scheduled_at,time_zone,state,kind)
  select ('9e000000-0000-4000-d000-00000000000'||n)::uuid,case when n=2 then :'other'::uuid else :'rel'::uuid end,now(),'Asia/Jerusalem','planned','coach' from generate_series(1,2) n;
insert into public.workout_sessions(id,relationship_id,calendar_workout_id,state,started_at) select ('9e000000-0000-4000-f000-00000000000'||n)::uuid,
  case when n=2 then :'other'::uuid else :'rel'::uuid end,('9e000000-0000-4000-d000-00000000000'||n)::uuid,'active',now() from generate_series(1,2) n;
insert into public.workout_items(id,session_id,group_order,exercise_order,group_type,kind,prescribed_exercise_id,prescribed_display_name,prescribed_instructions,exercise_id,display_name,instructions)
  select ('9e000000-0000-4000-9000-00000000000'||n)::uuid,('9e000000-0000-4000-f000-00000000000'||n)::uuid,1,1,'regular','prescribed','9e000000-0000-4000-e000-000000000001','press','','9e000000-0000-4000-e000-000000000001','press','' from generate_series(1,2) n;
set local session_replication_role=origin;
create function pg_temp.said(op text, s uuid, i uuid, b text) returns uuid language sql as $$ select or_private.write_exercise_note(('9e000000-0000-4000-7000-00000000000'||op)::uuid,s,i,b) $$;
create function pg_temp.answer(m text, r uuid, n uuid) returns uuid language sql as $$
  select (or_private.send_chat_message(r,('9e000000-0000-4000-6000-00000000000'||m)::uuid,'answer',jsonb_build_array(jsonb_build_object('kind','note','id',n)))).id $$;
grant execute on all functions in schema pg_temp to authenticated;
select ok(not has_function_privilege('anon','or_private.write_exercise_note(uuid,uuid,uuid,text)','execute') and not has_table_privilege('authenticated','public.exercise_notes','insert,update,delete'),
  'nothing without signing in, and no direct writes');

set local role authenticated;
set local request.jwt.claims=:'t1';
select throws_ok(format('select pg_temp.said(''1'',%L,%L,%L)',:'s1',:'i1',b),'22023','invalid_exercise_note','refused: '||left(b,5)) from (values (' '),(repeat('x',1001))) v(b);
select throws_ok(format('select pg_temp.said(''1'',%L,%L,''note'')',:'s2','9e000000-0000-4000-9000-000000000002'),'42501','workout_unavailable','not in a workout of somebody else');
select throws_ok(format('select pg_temp.said(''1'',%L,%L,''note'')',:'s1','9e000000-0000-4000-9000-000000000002'),'42501','workout_unavailable','not about an exercise of another workout');
select is(pg_temp.said('1',:'s1',:'i1',' too heavy '),pg_temp.said('1',:'s1',:'i1','too heavy'),'the same press again saves it once');
select throws_ok(format('select pg_temp.said(''1'',%L,%L,''another'')',:'s1',:'i1'),'23505','operation_already_used','one id belongs to one text');
select results_eq('select exercise_name,body from public.exercise_notes',$$values ('press'::text,'too heavy'::text)$$,'the trainee reads what was written');
select id as note from public.exercise_notes \gset

set local request.jwt.claims=:'c1';
select results_eq('select body from public.exercise_notes',array['too heavy'],'the coach reads it');
select is((select count(*) from public.notifications where kind='exercise_note' and dedupe_key='exercise-note:'||:'note' and read_at is null),1::bigint,'and is told once');
select is(or_private.situation_facts(array[:'rel'::uuid])->:'rel'->'alerts'->0->>0,'exercise_note','it waits in the list of clients too');
select throws_ok(format('select pg_temp.said(''2'',%L,%L,''note'')',:'s1',:'i1'),'42501','workout_unavailable','only the trainee writes it');
select throws_ok(format('select pg_temp.answer(''1'',%L,gen_random_uuid())',:'rel'),'42501','mention_unavailable','a note that does not exist');
select isnt(pg_temp.answer('2',:'rel',:'note'),null,'an answer with the note attached');
select is((select count(*) from public.notifications where kind='exercise_note' and read_at is null),0::bigint,'ends the wait');
set local request.jwt.claims=:'t1';
select is((select count(*) from public.chat_mentions where kind='note' and note_id=:'note'),1::bigint,'the trainee sees what the answer is about');

set local request.jwt.claims=:'c2';
select is((select count(*) from public.exercise_notes)+(select count(*) from public.chat_mentions),0::bigint,'another coach sees nothing');
select throws_ok(format('select pg_temp.answer(''3'',%L,%L)',:'other',:'note'),'42501','mention_unavailable','and cannot point to it');
reset role;
select is(or_private.subject_access_payload('9e000000-0000-4000-a000-000000000001')->'exercise_notes'->0->>'note','too heavy','it is part of what a person receives about themselves');
select * from finish();
rollback;
