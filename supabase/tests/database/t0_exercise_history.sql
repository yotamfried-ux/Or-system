-- The last time and the most ever for an exercise: completed sets of finished workouts of one trainee, before a moment.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
select plan(8);
create function pg_temp.id(k integer, n integer) returns uuid language sql immutable as $$ select format('d7c00000-0000-4000-80%s-0000000000%s', lpad(k::text,2,'0'), lpad(n::text,2,'0'))::uuid $$;
create function pg_temp.actor(n integer) returns void language sql as $$
 select set_config('request.jwt.claims', jsonb_build_object('sub',pg_temp.id(0,n),'session_id',pg_temp.id(1,n))::text, true) $$;
grant execute on all functions in schema pg_temp to authenticated;
-- 1 the coach. 2 and 3 her trainees. 4 another coach.
insert into auth.users(id,email,email_confirmed_at) select pg_temp.id(0,n),'history'||n||'@example.invalid',now() from generate_series(1,4) n;
update profiles set role='coach' where id in (pg_temp.id(0,1),pg_temp.id(0,4));
insert into auth.sessions(id,user_id) select pg_temp.id(1,n),pg_temp.id(0,n) from generate_series(1,4) n;
insert into coach_trainees(id,coach_id,trainee_id) select pg_temp.id(2,n),pg_temp.id(0,1),pg_temp.id(0,n) from generate_series(2,3) n;
set local session_replication_role = replica;
-- 1 and 2 finished, 3 is running, 4 belongs to the other trainee.
insert into workout_sessions(id,relationship_id,calendar_workout_id,state,started_at,finished_at) values
 (pg_temp.id(5,1),pg_temp.id(2,2),pg_temp.id(6,1),'completed',now()-interval '10 days',now()-interval '10 days'),
 (pg_temp.id(5,2),pg_temp.id(2,2),pg_temp.id(6,2),'partial',now()-interval '5 days',now()-interval '5 days'),
 (pg_temp.id(5,3),pg_temp.id(2,2),pg_temp.id(6,3),'active',now(),null),
 (pg_temp.id(5,4),pg_temp.id(2,3),pg_temp.id(6,4),'completed',now()-interval '1 day',now()-interval '1 day');
insert into workout_items(id,session_id,group_order,exercise_order,group_type,kind,exercise_id,prescribed_exercise_id,display_name,prescribed_display_name,instructions,prescribed_instructions)
 select pg_temp.id(7,n),pg_temp.id(5,n),1,1,'regular','prescribed',pg_temp.id(8,1),pg_temp.id(8,1),'x','x','','' from generate_series(1,4) n;
insert into workout_sets(session_id,item_id,ordinal,prescribed_reps,rest_seconds,weight_kg,reps,completed) values
 (pg_temp.id(5,1),pg_temp.id(7,1),1,8,60,50,8,true),(pg_temp.id(5,1),pg_temp.id(7,1),2,8,60,90,8,false),
 (pg_temp.id(5,2),pg_temp.id(7,2),2,8,60,45,9,true),(pg_temp.id(5,2),pg_temp.id(7,2),1,8,60,40,8,true),
 (pg_temp.id(5,3),pg_temp.id(7,3),1,8,60,70,8,true),(pg_temp.id(5,4),pg_temp.id(7,4),1,8,60,99,8,true);
set local session_replication_role = origin;
create function pg_temp.seen(p_before timestamptz default now()) returns text language sql as $$
 select string_agg(concat_ws('/',weight_kg::float8,reps,(select string_agg(x->>'weightKg',',') from jsonb_array_elements(last_sets) x)),' ')
 from or_private.exercise_history(pg_temp.id(2,2),array[pg_temp.id(8,1),pg_temp.id(8,2)],p_before) $$;
grant execute on function pg_temp.seen(timestamptz) to authenticated;
set local role authenticated;
select pg_temp.actor(2);
select is(pg_temp.seen(),'50/9/40,45','completed sets of finished workouts of this trainee, the last time in order');
select is(pg_temp.seen(now()-interval '6 days'),'50/8/50','nothing from after the moment');
select is(pg_temp.seen(now()-interval '20 days'),null,'nothing before the first time');
select throws_ok($$select * from or_private.exercise_history(pg_temp.id(2,3),array[pg_temp.id(8,1)],now())$$,'PT404','relationship_not_found','not of another trainee');
select pg_temp.actor(1);
select is(pg_temp.seen(),'50/9/40,45','the coach of the trainee');
select pg_temp.actor(4);
select throws_ok($$select pg_temp.seen()$$,'PT404','relationship_not_found','not another coach');
select set_config('request.jwt.claims','{}',true);
select throws_ok($$select pg_temp.seen()$$,'PT404','relationship_not_found','not without a sign-in');
reset role;
select ok(not has_function_privilege('anon','or_private.exercise_history(uuid,uuid[],timestamptz)','execute'),'closed to visitors');
select * from finish();
rollback;
