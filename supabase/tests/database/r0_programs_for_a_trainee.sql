-- A program built for one trainee: identities, drafts, sending, the notice, and sets in seconds, a range or three in a row.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
select no_plan();

insert into auth.users(id, email) select ('c0000000-0000-4000-8000-00000000000'||n)::uuid, 'draft-'||n||'@example.invalid' from generate_series(1,4) n;
update public.profiles set role = 'coach' where id in ('c0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000003');
insert into auth.sessions(id,user_id) select ('c0000000-0000-4000-8001-00000000000'||n)::uuid, ('c0000000-0000-4000-8000-00000000000'||n)::uuid from generate_series(1,4) n;
-- 2 and 4 train with coach 1.
insert into public.coach_trainees(id,coach_id,trainee_id) values
 ('c0000000-0000-4000-8002-000000000002', 'c0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000002'),
 ('c0000000-0000-4000-8002-000000000004', 'c0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000004');

create function pg_temp.actor(n text) returns void language sql as $$
 select set_config('request.jwt.claims', jsonb_build_object('sub', 'c0000000-0000-4000-8000-00000000000'||n, 'session_id', 'c0000000-0000-4000-8001-00000000000'||n)::text, true);
$$;
create function pg_temp.rel(n text) returns uuid language sql immutable as $$ select ('c0000000-0000-4000-8002-00000000000'||n)::uuid $$;
create function pg_temp.groups(ex text default '1', sets text default '[{"reps":8,"rest_seconds":60}]') returns jsonb language sql as $$
 select jsonb_build_array(jsonb_build_object('type','regular','exercises',jsonb_build_array(jsonb_build_object('exercise_id','c0000000-0000-4000-8003-00000000000'||ex,'sets',sets::jsonb))))
$$;
create function pg_temp.workout(k text, n text, i uuid default null, g jsonb default pg_temp.groups()) returns jsonb language sql as $$
 select case when i is null then '{}' else jsonb_build_object('id',i) end || jsonb_build_object('key',k,'name',n,'classification','other','groups',g)
$$;
create function pg_temp.at(n integer, h time default '10:00') returns timestamptz language sql as $$
 select timezone('Asia/Jerusalem', (or_private.today() + n) + h)
$$;
create function pg_temp.current(n text) returns uuid[] language sql as $$
 select coalesce(array_agg(id order by id),'{}') from public.program_assignments where relationship_id=pg_temp.rel(n) and ended_at is null
$$;
create function pg_temp.notices(n text) returns bigint language sql security definer as $$
 select count(*) from public.notifications where kind='program_ready' and relationship_id=pg_temp.rel(n)
$$;
grant execute on all functions in schema pg_temp to authenticated;
grant execute on function or_private.today(), or_private.workout_identity(uuid,jsonb) to authenticated;
set local role authenticated;
do $$ begin
  perform pg_temp.actor('1');
  perform save_exercise_v1(('c0000000-0000-4000-8003-00000000000'||n)::uuid,'Exercise '||n,'legs','{}','','') from generate_series(1,4) n;
end $$;

-- Prescriptions.
create function pg_temp.publish(g jsonb) returns text language sql as $$
 select (publish_program_v1(gen_random_uuid(),'Shape',0,jsonb_build_array(pg_temp.workout('A','A',null,g)))).workouts #>> '{0,groups,0,type}'
$$;
select lives_ok($$select pg_temp.publish(pg_temp.groups('1','[{"seconds":40,"rest_seconds":60}]'))$$,'seconds');
select lives_ok($$select pg_temp.publish(pg_temp.groups('1','[{"reps":8,"reps_max":12,"rest_seconds":60}]'))$$,'a range');
select throws_ok(format('select pg_temp.publish(pg_temp.groups(''1'',%L))',s),'PT422','invalid_prescribed_set','refused: '||s)
from unnest(array['[{"rest_seconds":60}]','[{"reps":8,"seconds":40,"rest_seconds":60}]','[{"reps":8,"reps_max":8,"rest_seconds":60}]','[{"seconds":0,"rest_seconds":60}]',
 '[{"seconds":40,"reps_max":50,"rest_seconds":60}]','[{"seconds":3601,"rest_seconds":60}]','[{"seconds":"40","rest_seconds":60}]']) s;
create function pg_temp.many(t text, c integer) returns jsonb language sql as $$
 select jsonb_build_array(jsonb_build_object('type',t,'exercises',(select jsonb_agg(pg_temp.groups(n::text) #> '{0,exercises,0}') from generate_series(1,c) n)))
$$;
select is(pg_temp.publish(pg_temp.many('triset',3)),'triset','three in a row');
select throws_ok($$select pg_temp.publish(pg_temp.many('triset',2))$$,'PT422','invalid_program_group_size','which are exactly three');
select throws_ok($$select pg_temp.publish(pg_temp.many('superset',3))$$,'PT422','invalid_program_group_size','a pair stays a pair');

-- An older program of the first trainee, published by the page from before the identities.
do $$ begin
  perform publish_program_v1('c0000000-0000-4000-8004-000000000001','Strength',0,jsonb_build_array(pg_temp.workout('A','Legs'),pg_temp.workout('B','Back')));
  perform assign_program_v1('c0000000-0000-4000-8005-000000000001',pg_temp.rel('2'),'c0000000-0000-4000-8004-000000000001',1);
  perform schedule_workout_v1(('c0000000-0000-4000-8006-00000000000'||n)::uuid,'c0000000-0000-4000-8005-000000000001',k,t,'Asia/Jerusalem')
  from (values (1,'A',now()+interval '1 minute'),(2,'A',pg_temp.at(3)),(3,'B',pg_temp.at(4)),(4,'A',now()+interval '2 minutes')) v(n,k,t);
end $$;
select is(pg_temp.notices('2'),1::bigint,'four dates, one notice');
do $$ begin
  perform pg_temp.actor('2');
  perform open_workout_v1('c0000000-0000-4000-8006-000000000001');
  perform sync_workout_v1((select id from workout_sessions),gen_random_uuid(),0,'{"type":"finish","outcome":"partial"}');
  perform open_workout_v1('c0000000-0000-4000-8006-000000000004');
end $$;
select ok(read_draft is null,'a trainee reads no draft') from or_private.read_program_draft(pg_temp.rel('2')) read_draft;
select throws_ok($$select or_private.save_program_draft(pg_temp.rel('2'),0,gen_random_uuid(),'x','[{}]',false,'new',null,null)$$,'PT404','relationship_not_found','nor writes one');

-- Drafts.
do $$ begin perform pg_temp.actor('1'); end $$;
select is(or_private.save_program_draft(pg_temp.rel('2'),0,'c0000000-0000-4000-8007-000000000001','Strength','[{"unfinished":true}]',false,'current','c0000000-0000-4000-8004-000000000001',1),1,'an unfinished program is kept');
select is(or_private.save_program_draft(pg_temp.rel('2'),0,'c0000000-0000-4000-8007-000000000001','Strength','[{"unfinished":true}]',false,'current','c0000000-0000-4000-8004-000000000001',1),2,'the same page again, after an answer that was lost');
select throws_ok($$select or_private.save_program_draft(pg_temp.rel('2'),0,'c0000000-0000-4000-8007-000000000002','x','[{}]',false,'new',null,null)$$,'PT409','program_draft_changed','a second start does not replace it');
select is(or_private.save_program_draft(pg_temp.rel('2'),2,'c0000000-0000-4000-8007-000000000002','Phone','[{}]',false,'new',null,null),3,'another device goes on from what it read');
select throws_ok($$select or_private.save_program_draft(pg_temp.rel('2'),2,'c0000000-0000-4000-8007-000000000001','Computer','[{}]',false,'new',null,null)$$,'PT409','program_draft_changed','and the first one is told');
select is(or_private.read_program_draft(pg_temp.rel('2'))->>'source','current','where it started from does not change');
select is((select count(*) from or_private.program_draft_list()),1::bigint,'the list of trainees shows it');
select throws_ok($$select or_private.discard_program_draft(pg_temp.rel('2'),2)$$,'PT409','program_draft_changed','a stale page discards nothing');

-- Sending. Legs is gone, Back became the first letter, and there is a new workout under the second letter.
create function pg_temp.next_recipe() returns jsonb language sql as $$
 select jsonb_build_array(pg_temp.workout('A','Back and arms',or_private.workout_identity('c0000000-0000-4000-8004-000000000001','{"key":"B"}')),
  pg_temp.workout('B','New one','c0000000-0000-4000-8008-000000000009'))
$$;
create function pg_temp.send(req text, n text, rev integer, w jsonb, keep boolean default false, r uuid[] default null) returns jsonb language sql as $$
 select or_private.send_program_draft(('c0000000-0000-4000-8005-0000000000'||req)::uuid,pg_temp.rel(n),rev,'Sent',w,keep,coalesce(r,pg_temp.current(n)))
$$;
select throws_ok($$select pg_temp.send('11','2',2,pg_temp.next_recipe())$$,'PT409','program_draft_changed','only what she sees is sent');
select throws_ok($$select pg_temp.send('11','2',3,pg_temp.next_recipe(),false,'{}')$$,'PT409','assignment_changed','and only over the program she saw');
select throws_ok($$select pg_temp.send('11','2',3,'[]')$$,'PT422','invalid_program_workout_count','an empty program is refused');
select is(or_private.read_program_draft(pg_temp.rel('2'))->>'revision','3','and a refusal keeps the draft');
do $$ begin perform set_exercise_archived_v2('c0000000-0000-4000-8003-000000000001',true,(select revision from exercises where id='c0000000-0000-4000-8003-000000000001')); end $$;
select throws_ok($$select pg_temp.publish(pg_temp.groups('1'))$$,'PT404','exercise_not_found','an archived exercise is not for a new program');
create temp table sent as select pg_temp.send('11','2',3,pg_temp.next_recipe()) as r;
select is((select r->>'program_id'||' '||(r->>'version') from sent),'c0000000-0000-4000-8004-000000000001 2','a program she has alone gets a new version, also with an exercise from the archive');
select is((select (r->>'moved')||' '||(r#>>'{kept,0,name}') from sent),'1 Legs','the date of Back moves, the date of Legs is named');
select is((select program_version||c.workout_key from calendar_workouts c join program_assignments a on a.id=c.assignment_id where c.id='c0000000-0000-4000-8006-000000000003'),'2A','it follows the workout, not the letter');
select is((select program_version||c.workout_key||c.state from calendar_workouts c join program_assignments a on a.id=c.assignment_id where c.id='c0000000-0000-4000-8006-000000000002'),'1Aplanned','without a match it stays as it was planned');
select is((select string_agg(program_version||c.state,',' order by c.state) from calendar_workouts c join program_assignments a on a.id=c.assignment_id where c.id in ('c0000000-0000-4000-8006-000000000001','c0000000-0000-4000-8006-000000000004')),'1in_progress,1partial','a finished and a running workout stay');
select is(pg_temp.send('11','2',3,pg_temp.next_recipe())->>'version','2','the same request again sends nothing twice');
select is(or_private.read_program_draft(pg_temp.rel('2')),null,'the draft is done');
select is(pg_temp.notices('2'),1::bigint,'an update brings no second notice');

-- The running workout is synchronised after the replacement, also by a page that has no seconds.
do $$ begin perform pg_temp.actor('2'); end $$;
select is((select sync_workout_v1(s.id,gen_random_uuid(),0,jsonb_build_object('type','set','item_id',i.id,'ordinal',1,'completed',true,'weight_kg',20,'reps',9))->>'revision'
 from workout_sessions s join workout_items i on i.session_id=s.id where s.calendar_workout_id='c0000000-0000-4000-8006-000000000004'),'1','an offline workout of the program before still arrives');
select lives_ok($$select open_workout_v1('c0000000-0000-4000-8006-000000000002')$$,'and the date that stayed can be opened');

-- A page from before the identities publishes again: the letter carries the identity.
do $$ begin perform pg_temp.actor('1');
  perform publish_program_v1('c0000000-0000-4000-8004-000000000001','Old page',2,jsonb_build_array(pg_temp.workout('A','Back',null,pg_temp.groups('1')),pg_temp.workout('C','Third',null,pg_temp.groups('2')))); end $$;
select is((select workouts#>>'{0,id}' from program_versions where program_id='c0000000-0000-4000-8004-000000000001' and version=3),
 or_private.workout_identity('c0000000-0000-4000-8004-000000000001','{"key":"B"}')::text,'identity survives the older page');
select isnt((select workouts#>>'{1,id}' from program_versions where program_id='c0000000-0000-4000-8004-000000000001' and version=3),null,'and a new workout gets one');

-- Shared: the other trainee has the program too. A change for the first is her own copy.
do $$ begin
  perform assign_program_v1('c0000000-0000-4000-8005-000000000004',pg_temp.rel('4'),'c0000000-0000-4000-8004-000000000001',3);
  perform or_private.save_program_draft(pg_temp.rel('2'),0,gen_random_uuid(),'','[{}]',true,'current','c0000000-0000-4000-8004-000000000001',2);
end $$;
truncate sent;
insert into sent select pg_temp.send('12','2',1,pg_temp.next_recipe(),true);
select isnt((select r->>'program_id' from sent),'c0000000-0000-4000-8004-000000000001','a shared program is copied');
select is((select r->>'moved' from sent),'1','the booked date follows into the copy');
select is((select latest_version from programs where id='c0000000-0000-4000-8004-000000000001'),3,'the shared one is untouched');
select is((select program_version from program_assignments where id='c0000000-0000-4000-8005-000000000004'),3,'and so is the other trainee');
select is((select count(*) from deload_approvals d,sent where d.program_id=(r->>'program_id')::uuid),1::bigint,'an easier week is recorded');
select is((select reusable from programs p,sent where p.id=(r->>'program_id')::uuid),true,'kept for reuse, because she asked');
select is(pg_temp.notices('2'),1::bigint,'her copy is not announced as a new program');
do $$ begin perform or_private.save_program_draft(pg_temp.rel('2'),0,gen_random_uuid(),'','[{}]',false,'current',(select (r->>'program_id')::uuid from sent),1); end $$;
select isnt(pg_temp.send('13','2',1,pg_temp.next_recipe())->>'program_id',(select r->>'program_id' from sent),'a program kept for reuse does not change either');

-- A new program over it, with one matching date, is announced again; ending cancels everything in the chain.
do $$ begin perform or_private.save_program_draft(pg_temp.rel('2'),0,gen_random_uuid(),'','[{}]',false,'new',null,null); end $$;
select throws_ok($$select pg_temp.send('14','2',1,pg_temp.next_recipe())$$,'PT404','exercise_not_found','a new program takes no archived exercise');
select is(pg_temp.send('14','2',1,jsonb_build_array(pg_temp.workout('A','Fresh','c0000000-0000-4000-8008-000000000009',pg_temp.groups('2'))))->>'moved','0','nothing matches');
select is(pg_temp.notices('2'),1::bigint,'and it waits for a date');
do $$ begin perform schedule_workout_v1('c0000000-0000-4000-8006-000000000008','c0000000-0000-4000-8005-000000000014','A',pg_temp.at(9),'Asia/Jerusalem'); end $$;
select is(pg_temp.notices('2'),2::bigint,'which brings the notice');
do $$ begin perform end_program_assignment_v1('c0000000-0000-4000-8005-000000000014'); end $$;
select is((select count(*) from calendar_workouts where relationship_id=pg_temp.rel('2') and state='planned'),0::bigint,'ending also cancels what earlier programs left');

-- Sets in seconds, performed.
do $$ begin
  perform or_private.save_program_draft(pg_temp.rel('4'),0,gen_random_uuid(),'','[{}]',false,'new',null,null);
  perform pg_temp.send('21','4',1,jsonb_build_array(pg_temp.workout('A','Plank',null,
    pg_temp.groups('2','[{"seconds":40,"rest_seconds":60},{"seconds":40,"rest_seconds":60}]')||pg_temp.groups('3','[{"reps":8,"reps_max":12,"rest_seconds":60}]'))));
  perform schedule_workout_v1(('c0000000-0000-4000-8006-00000000002'||n)::uuid,'c0000000-0000-4000-8005-000000000021','A',now()+n*interval '1 minute','Asia/Jerusalem') from generate_series(1,2) n;
  perform pg_temp.actor('4');
  perform open_workout_v1('c0000000-0000-4000-8006-000000000021');
end $$;
create function pg_temp.log(cal text, g integer, n integer, body jsonb) returns text language sql as $$
 select sync_workout_v1(s.id,gen_random_uuid(),s.revision,jsonb_build_object('type','set','item_id',i.id,'ordinal',n)||body)->>'state'
 from workout_sessions s join workout_items i on i.session_id=s.id and i.group_order=g where s.calendar_workout_id=('c0000000-0000-4000-8006-0000000000'||cal)::uuid
$$;
select is((select prescribed_reps||'-'||prescribed_reps_max from workout_sets where prescribed_reps is not null and session_id in (select id from workout_sessions)),'8-12','the range reaches the workout');
select lives_ok($$select pg_temp.log('21',1,1,'{"completed":true,"seconds":45}')$$,'a time is recorded');
select lives_ok($$select pg_temp.log('21',1,2,'{"completed":true,"weight_kg":null,"reps":null}')$$,'a page without seconds completes the set');
select results_eq($$select seconds,reps from workout_sets where prescribed_seconds is not null and session_id in (select id from workout_sessions) order by ordinal$$,$$values (45,null::integer),(40,null)$$,'with the time that was planned');
select throws_ok($$select pg_temp.log('21',1,1,'{"reps":10}')$$,'PT422','invalid_workout_set_result','repetitions are refused there');
select throws_ok($$select pg_temp.log('21',2,1,'{"seconds":10}')$$,'PT422','invalid_workout_set_result','and a time on repetitions');
do $$ begin perform pg_temp.log('21',2,1,'{"completed":true}'); perform sync_workout_v1(s.id,gen_random_uuid(),s.revision,'{"type":"finish","outcome":"completed"}') from workout_sessions s; perform open_workout_v1('c0000000-0000-4000-8006-000000000022'); end $$;
select is((select string_agg(coalesce(p.seconds||'s',p.reps||'r'),',' order by i.group_order,p.set_ordinal) from workout_sessions s join workout_items i on i.session_id=s.id
 cross join lateral prior_exercise_performance_v2(s.id,i.id) p where s.calendar_workout_id='c0000000-0000-4000-8006-000000000022'),'45s,40s,8r','the time before is shown in its own measure');
select is((select count(*) from workout_sessions s join workout_items i on i.session_id=s.id cross join lateral prior_exercise_performance_v1(s.id,i.id) p where s.calendar_workout_id='c0000000-0000-4000-8006-000000000022'),1::bigint,'a page without seconds gets repetitions only');
do $$ begin perform pg_temp.log('22',1,1,'{"completed":true}'); end $$;
select is((select seconds from workout_sets w join workout_sessions s on s.id=w.session_id where s.calendar_workout_id='c0000000-0000-4000-8006-000000000022' and w.completed),45,'and completing repeats it');

-- Another coach.
do $$ begin perform pg_temp.actor('3'); end $$;
select throws_ok($$select or_private.set_program_reusable('c0000000-0000-4000-8004-000000000001',true)$$,'PT404','program_not_found','another coach marks nothing');
select throws_ok($$select or_private.save_program_draft(pg_temp.rel('4'),0,gen_random_uuid(),'','[{}]',false,'new',null,null)$$,'PT404','relationship_not_found','nor drafts for a trainee who is not hers');
select throws_ok($$select pg_temp.send('31','4',1,'[]')$$,'PT404','relationship_not_found','nor sends');
select * from finish();
rollback;
