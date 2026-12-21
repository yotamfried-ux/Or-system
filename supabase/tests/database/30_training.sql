begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
select plan(79);
select ok(not has_function_privilege('anon','or_private.exercise_link_coverage(boolean)','execute'),
  'anonymous visitors cannot read catalog coverage');
select ok(not has_function_privilege('service_role','or_private.exercise_link_coverage(boolean)','execute'),
  'workers cannot read coach coverage');

insert into auth.users(id, email) values
 ('30000000-0000-4000-8000-000000000001', 'training-coach@example.invalid'),
 ('30000000-0000-4000-8000-000000000002', 'training-trainee@example.invalid'),
 ('30000000-0000-4000-8000-000000000003', 'training-outsider@example.invalid');
update public.profiles set role = 'coach' where id = '30000000-0000-4000-8000-000000000001';
insert into auth.sessions(id,user_id) values
 ('30000000-0000-4000-8001-000000000001', '30000000-0000-4000-8000-000000000001'),
 ('30000000-0000-4000-8001-000000000002', '30000000-0000-4000-8000-000000000002'),
 ('30000000-0000-4000-8001-000000000003', '30000000-0000-4000-8000-000000000003');
insert into public.coach_trainees(id,coach_id,trainee_id) values
 ('30000000-0000-4000-8002-000000000001', '30000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002');

insert into public.memberships(relationship_id,tier,starts_on,ends_on,initial_months,initial_sessions,remaining_sessions)
values ('30000000-0000-4000-8002-000000000001','personal',or_private.today() - 1,or_private.today() + 30,3,4,4);

create function pg_temp.training_actor(p_user text, p_session text) returns void language sql as $$
 select set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'session_id', p_session)::text, true);
$$;
grant execute on function pg_temp.training_actor(text,text) to authenticated;
set local role authenticated;
do $$ begin perform pg_temp.training_actor('30000000-0000-4000-8000-000000000001','30000000-0000-4000-8001-000000000001'); end; $$;

select lives_ok($$select save_exercise_v1('30000000-0000-4000-8003-000000000001','Squat','legs',array['barbell'],'Brace','')$$,'coach owns a catalog exercise');
select lives_ok($$select save_exercise_v1('30000000-0000-4000-8003-000000000002','Split squat','legs',array['dumbbell'],'Balance','')$$,'coach can register an alternative');
select lives_ok($$select set_exercise_alternative_v2('30000000-0000-4000-8003-000000000001','30000000-0000-4000-8003-000000000002',true,1)$$,'coach links catalog alternatives');
select lives_ok($$select add_exercise_video_v1('30000000-0000-4000-8003-000000000001','30000000-0000-4000-8004-000000000001','https://example.invalid/demo','ai','')$$,'coach can register AI media for review');
select is((select has_alternative and not has_video from or_private.exercise_link_coverage(false)
  where exercise_id='30000000-0000-4000-8003-000000000001'),true,
  'own alternative counts but an unreviewed video does not');
select lives_ok($$select publish_program_v1('30000000-0000-4000-8005-000000000001','Strength',0,'[{"key":"A","name":"Strength A","classification":"full_body","groups":[{"type":"regular","exercises":[{"exercise_id":"30000000-0000-4000-8003-000000000001","sets":[{"reps":8,"rest_seconds":120,"rpe":8},{"reps":6,"rest_seconds":90,"rir":2}]}]}]}]')$$,'published recipe includes sets, rest, RPE and RIR');
select throws_ok($$select publish_program_v1('30000000-0000-4000-8005-000000000001','Strength',0,'[{"key":"A","name":"Strength A","classification":"full_body","groups":[{"type":"regular","exercises":[{"exercise_id":"30000000-0000-4000-8003-000000000001","sets":[{"reps":8,"rest_seconds":120}]}]}]}]')$$,'PT409','program_revision_conflict','stale publication cannot overwrite history');
select lives_ok($$select clone_program_v1('30000000-0000-4000-8005-000000000001',1,'30000000-0000-4000-8005-000000000002','Strength copy')$$,'any program can be cloned as a template');
select lives_ok($$select assign_program_v1('30000000-0000-4000-8006-000000000001','30000000-0000-4000-8002-000000000001','30000000-0000-4000-8005-000000000001',1)$$,'assignment pins a published version');
select lives_ok($$select schedule_workout_v1('30000000-0000-4000-8007-000000000001','30000000-0000-4000-8006-000000000001','A',now() + interval '3 days','Asia/Jerusalem')$$,'coach can schedule an assigned workout');

select lives_ok($$select schedule_workout_v1('30000000-0000-4000-8007-000000000002','30000000-0000-4000-8006-000000000001','A',now() + interval '23 hours','Asia/Jerusalem')$$,'coach can schedule a physical session');
select throws_ok($$select publish_program_v1('30000000-0000-4000-8005-000000000003','Invalid',0,'{"groups":[]}')$$,
  'PT422','invalid_program_workouts','invalid prescription data is rejected before publication');

do $$ begin perform pg_temp.training_actor('30000000-0000-4000-8000-000000000002','30000000-0000-4000-8001-000000000002'); end; $$;
select is_empty($$select * from or_private.exercise_link_coverage(false)$$,
  'assigned trainee cannot inspect coach catalog coverage');
select is((select count(*) from exercise_videos),0::bigint,'trainee cannot read an unreviewed AI video');
select lives_ok($$select move_workout_v1('30000000-0000-4000-8007-000000000001',0,now() + interval '4 days')$$,'trainee can move a planned workout');
select is((select (move_workout_v1('30000000-0000-4000-8007-000000000001',0,now() + interval '4 days')).revision), 1::bigint,
  'replaying the same move after losing the response returns the accepted revision');
-- Synthetic opt-in only. Older signatures and programs must not change.
reset role;
insert into or_private.medical_policies(version,certificate_max_age_months,renewal_interval_months,
 declaration_interval_months,basis,approved_at,validity_basis,enforce_workout_start)
 values(99001,3,12,24,'synthetic gate',now(),'renewal',true);
insert into public.content_versions(id,kind,version,content,approved_at)
 values('30000000-0000-4000-8080-000000000001','health',99001,'{"questions":[{"id":"q","text":"synthetic"}]}',now());
set local role authenticated;
select throws_ok($$select open_workout_v1('30000000-0000-4000-8007-000000000001')$$,'PT409','health_review_required','missing declaration blocks a new workout under opt-in policy');
select is((select count(*) from workout_sessions),0::bigint,'no session created on refusal');
select lives_ok($$select submit_health_v1('30000000-0000-4000-8002-000000000001','30000000-0000-4000-8080-000000000001','Synthetic Test','{"q":false}',gen_random_uuid())$$,'current declaration submitted');
select is((select (open_workout_v1('30000000-0000-4000-8007-000000000001')).state),'active','trainee can open a planned workout');
select lives_ok($$select submit_health_v1('30000000-0000-4000-8002-000000000001','30000000-0000-4000-8080-000000000001','Synthetic Test','{"q":true}',gen_random_uuid())$$,'new disclosure requires review');
select throws_ok($$select open_workout_v1('30000000-0000-4000-8007-000000000002')$$,'PT409','health_review_required','unresolved clearance blocks another start');
select is((select (open_workout_v1('30000000-0000-4000-8007-000000000001')).id),(select id from workout_sessions),'opening twice returns the same session');
select is((select count(*) from workout_sets),2::bigint,'an opened session snapshots individual prescribed sets');
select throws_ok($$select move_workout_v1('30000000-0000-4000-8007-000000000002',0,now() + interval '2 days')$$,
  '22023','reschedule_notice_required','personal workout cannot move inside its 24-hour notice window');
select throws_ok($$update workout_sets set completed = true$$,'42501',null,'trainee cannot directly alter server-validated performance');

select lives_ok($$select sync_workout_v1(
 (select id from workout_sessions), '30000000-0000-4000-8008-000000000001', 0,
 jsonb_build_object('type','set','item_id',(select id from workout_items),'ordinal',1,'completed',true,'weight_kg',25,'reps',9)
)$$,'sync saves actual values for one set');
select is((select sync_workout_v1(
 (select id from workout_sessions), '30000000-0000-4000-8008-000000000001', 0,
 jsonb_build_object('type','set','item_id',(select id from workout_items),'ordinal',1,'completed',true,'weight_kg',25,'reps',9)
) ->> 'revision'),'1','reconnecting and replaying the same command returns its original revision');
select throws_ok($$select sync_workout_v1(
 (select id from workout_sessions), '30000000-0000-4000-8008-000000000001', 0,
 jsonb_build_object('type','set','item_id',(select id from workout_items),'ordinal',1,'completed',true,'weight_kg',27,'reps',9)
)$$,'PT409','idempotency_conflict','an operation ID cannot be reused with different data');
select throws_ok($$select sync_workout_v1(
 (select id from workout_sessions), '30000000-0000-4000-8008-000000000002', 0,
 '{"type":"finish","outcome":"partial"}'
)$$,'PT409','workout_revision_conflict','concurrent stale edits enter conflict instead of overwriting');
select is((select sync_workout_v1(
 (select id from workout_sessions), '30000000-0000-4000-8008-000000000002', 1,
 '{"type":"finish","outcome":"partial"}'
) ->> 'state'),'partial','an incomplete workout retains a distinct outcome');
select is((select weight_kg from workout_sets where ordinal=1),25::numeric,'partial finish retains actual performance');

select is((select sync_workout_v1(
 (select id from workout_sessions), '30000000-0000-4000-8008-000000000001', 0,
 jsonb_build_object('type','set','item_id',(select id from workout_items),'ordinal',1,'completed',true,'weight_kg',25,'reps',9)
) ->> 'revision'),'1','delayed replay remains stable even after finalization');

do $$ begin perform pg_temp.training_actor('30000000-0000-4000-8000-000000000001','30000000-0000-4000-8001-000000000001'); end; $$;
select lives_ok($$select approve_exercise_video_v2('30000000-0000-4000-8004-000000000001',true,2)$$,
 'coach records a professional review of the AI asset');
select lives_ok($$select publish_program_v1('30000000-0000-4000-8005-000000000001','Strength',1,
 '[{"key":"A","name":"New prescription","classification":"full_body","groups":[{"type":"regular","exercises":[{"exercise_id":"30000000-0000-4000-8003-000000000001","sets":[{"reps":12,"rest_seconds":60}]}]}]}]')$$,
 'coach can publish a new version without changing the old assignment');
select lives_ok($$select set_trainee_bonus_v1('30000000-0000-4000-8002-000000000001',
 '30000000-0000-4000-8003-000000000002','[{"reps":5,"rest_seconds":60}]')$$,'coach can preconfigure an optional bonus');

select throws_ok($$select set_trainee_bonus_v1('30000000-0000-4000-8002-000000000001',
 '30000000-0000-4000-8003-000000000002','[{"reps":99,"rest_seconds":60}]')$$,
 'PT409','bonus_revision_conflict','legacy add cannot silently replace an assigned bonus');
select throws_ok($$select set_trainee_bonus_v1('30000000-0000-4000-8002-000000000001',
 '30000000-0000-4000-8003-000000000002',null)$$,
 'PT409','bonus_revision_conflict','legacy call cannot remove an assignment without the observed version');
select ok(not has_function_privilege('authenticated','or_private.set_trainee_bonus_v1(uuid,uuid,jsonb)','execute'),
 'unchecked internal bonus writer is not callable');

create temp table observed_bonus as select relationship_id rel,exercise_id ex,activated_at stamp,prescription from trainee_bonuses;
select lives_ok($$select set_trainee_bonus_v2(rel,ex,prescription,stamp) from observed_bonus$$,
 'current activation can be updated');
select throws_ok($$select set_trainee_bonus_v2(rel,ex,null,stamp) from observed_bonus$$,
 'PT409','bonus_revision_conflict','stale removal fails');
select throws_ok($$select set_trainee_bonus_v2(rel,ex,prescription,stamp) from observed_bonus$$,
 'PT409','bonus_revision_conflict','stale edit fails');
select throws_ok($$select set_trainee_bonus_v2(relationship_id,exercise_id,'[]',activated_at) from trainee_bonuses$$,
 'PT422','invalid_prescription_set_count','prescription validation still applies');

do $$ begin perform pg_temp.training_actor('30000000-0000-4000-8000-000000000002','30000000-0000-4000-8001-000000000002'); end; $$;
select throws_ok($$select set_trainee_bonus_v2(rel,ex,null,stamp) from observed_bonus$$,
 'PT404','relationship_not_found','trainee cannot manage coach bonuses');

select is((select count(*) from exercise_videos),1::bigint,'trainee gets the vetted demonstration link');
select is((select count(*) from program_versions),1::bigint,'trainee sees the assigned version only');
reset role;
insert into or_private.medical_policies(version,certificate_max_age_months,renewal_interval_months,
 declaration_interval_months,basis,approved_at,validity_basis)
 values(99002,3,12,24,'synthetic policy without enforcement',now(),'renewal');
set local role authenticated;
do $$ begin perform set_config('test.second_training_session',(open_workout_v1('30000000-0000-4000-8007-000000000002')).id::text,true); end; $$;
select is((select count(*) from workout_sets where session_id=current_setting('test.second_training_session')::uuid),2::bigint,
 'a later workout from an older assignment keeps its original prescription');
select is((select p.weight_kg from prior_exercise_performance_v1(
 current_setting('test.second_training_session')::uuid,
 (select id from workout_items where session_id=current_setting('test.second_training_session')::uuid)
) p),25::numeric,'prior performance exposes the actual result from the finished partial workout');
select throws_ok($$select sync_workout_v1(current_setting('test.second_training_session')::uuid,
 '30000000-0000-4000-8008-000000000003',0,'{"type":"finish","outcome":"completed"}')$$,
 'PT409','prescribed_sets_incomplete','full completion cannot hide unfinished required sets');
select lives_ok($$select sync_workout_v1(current_setting('test.second_training_session')::uuid,
 '30000000-0000-4000-8008-000000000004',0,
 jsonb_build_object('type','set','item_id',(select id from workout_items
 where session_id=current_setting('test.second_training_session')::uuid),'ordinal',1,'completed',true))$$,
 'quick done uses the previous actual set result');
select is((select weight_kg from workout_sets where session_id=current_setting('test.second_training_session')::uuid and ordinal=1),
 25::numeric,'quick done saved prior weight');
select lives_ok($$select sync_workout_v1(current_setting('test.second_training_session')::uuid,
 '30000000-0000-4000-8008-000000000005',1,
 jsonb_build_object('type','set','item_id',(select id from workout_items
 where session_id=current_setting('test.second_training_session')::uuid),'ordinal',2,'completed',true))$$,
 'quick done without historical data falls back to the prescribed repetitions');
select lives_ok($$select sync_workout_v1(current_setting('test.second_training_session')::uuid,
 '30000000-0000-4000-8008-000000000006',2,
 '{"type":"bonus","exercise_id":"30000000-0000-4000-8003-000000000002","item_id":"30000000-0000-4000-8009-000000000001"}')$$,
 'trainee can append a preconfigured bonus while preserving existing sets');
select is((select sync_workout_v1(current_setting('test.second_training_session')::uuid,
 '30000000-0000-4000-8008-000000000007',3,'{"type":"finish","outcome":"completed"}') ->> 'state'),'completed',
 'all required sets complete marks a full workout even if optional bonus is unlogged');
select is((select sync_workout_v1(current_setting('test.second_training_session')::uuid,
 '30000000-0000-4000-8008-000000000007',3,'{"type":"finish","outcome":"completed"}') ->> 'revision'),'4',
 'retrying completion replays the original receipt');
do $$ begin perform pg_temp.training_actor('30000000-0000-4000-8000-000000000001','30000000-0000-4000-8001-000000000001'); end; $$;
select is((select count(*) from notifications where kind='workout_completed'),1::bigint,
 'a completed-workout event reaches the coach exactly once');
select is((select count(*) from membership_events where kind='session_used'),1::bigint,
 'retrying a physical completion records only one session debit');
select is((select remaining_sessions from memberships),3,
 'completion decrements the finite personal workout balance once');
select is((select count(*) from workout_progress_v1(
 '30000000-0000-4000-8002-000000000001','30000000-0000-4000-8003-000000000001',now()-interval '1 day',now()+interval '1 day'
)),2::bigint,'exercise analytics exposes both outcomes with actual performed sets');

select lives_ok($$select publish_program_v1('30000000-0000-4000-8005-000000000001','Training circuits',2,
 '[{"key":"B","name":"Circuit","classification":"full_body","groups":[
 {"type":"regular","exercises":[{"exercise_id":"30000000-0000-4000-8003-000000000001","sets":[{"reps":8,"rest_seconds":120}]}]},
 {"type":"superset","exercises":[
   {"exercise_id":"30000000-0000-4000-8003-000000000001","sets":[{"reps":8,"rest_seconds":0}]},
   {"exercise_id":"30000000-0000-4000-8003-000000000002","sets":[{"reps":8,"rest_seconds":120}]}]},
 {"type":"drop_set","exercises":[
   {"exercise_id":"30000000-0000-4000-8003-000000000001","sets":[{"reps":8,"rest_seconds":0},{"reps":6,"rest_seconds":100}]}]},
 {"type":"giant_set","exercises":[
   {"exercise_id":"30000000-0000-4000-8003-000000000001","sets":[{"reps":8,"rest_seconds":0}]},
   {"exercise_id":"30000000-0000-4000-8003-000000000002","sets":[{"reps":8,"rest_seconds":0}]},
   {"exercise_id":"30000000-0000-4000-8003-000000000001","sets":[{"reps":8,"rest_seconds":0}]},
   {"exercise_id":"30000000-0000-4000-8003-000000000002","sets":[{"reps":8,"rest_seconds":120}]}]}
 ]}]')$$,'all four prescription group types are accepted');
select lives_ok($$select assign_program_v1('30000000-0000-4000-8006-000000000002','30000000-0000-4000-8002-000000000001',
 '30000000-0000-4000-8005-000000000001',3)$$,'new assignment can pin a newer edition');
select lives_ok($$select schedule_workout_v1('30000000-0000-4000-8007-000000000003',
 '30000000-0000-4000-8006-000000000002','B',now() + interval '5 days','Asia/Jerusalem')$$,'new edition can be scheduled');
select lives_ok($$select schedule_workout_v1('30000000-0000-4000-8007-000000000004',
 '30000000-0000-4000-8006-000000000002','B',now() + interval '6 days','Asia/Jerusalem')$$,'future calendar can contain another occurrence');
select lives_ok($$select save_exercise_v3('30000000-0000-4000-8003-000000000001','Updated squat','legs',
 array['barbell'],'Updated instructions','','','','',3)$$,'catalog can be edited after publication');

do $$ begin perform pg_temp.training_actor('30000000-0000-4000-8000-000000000002','30000000-0000-4000-8001-000000000002'); end; $$;
do $$ begin perform set_config('test.third_training_session',(open_workout_v1('30000000-0000-4000-8007-000000000003')).id::text,true); end; $$;
select is((select array_agg(distinct group_type order by group_type)
 from workout_items where session_id=current_setting('test.third_training_session')::uuid),
 array['drop_set','giant_set','regular','superset'],'opened workouts preserve all group types and grouping keys');
select is((select count(*) from workout_sets where session_id=current_setting('test.third_training_session')::uuid),9::bigint,
 'each prescribed round or drop stage has its own result slot');
do $$ begin perform set_config('test.training_regular_item',(select id::text from workout_items
 where session_id=current_setting('test.third_training_session')::uuid and group_order=1),true); end; $$;
select lives_ok($$select sync_workout_v1(current_setting('test.third_training_session')::uuid,
 '30000000-0000-4000-8008-000000000008',0,jsonb_build_object('type','swap','item_id',current_setting('test.training_regular_item'),
 'exercise_id','30000000-0000-4000-8003-000000000002'))$$,'trainee can substitute a prescribed exercise with a configured replacement');
select lives_ok($$select sync_workout_v1(current_setting('test.third_training_session')::uuid,
 '30000000-0000-4000-8008-000000000009',1,jsonb_build_object('type','swap','item_id',current_setting('test.training_regular_item'),
 'exercise_id','30000000-0000-4000-8003-000000000001'))$$,'trainee can revert a substitution before recording results');
select is((select display_name from workout_items where session_id=current_setting('test.third_training_session')::uuid and group_order=1),
 'Squat','reverting a substitution restores the exact immutable published label');
select lives_ok($$select sync_workout_v1(current_setting('test.third_training_session')::uuid,
 '30000000-0000-4000-8008-000000000010',2,jsonb_build_object('type','set','item_id',current_setting('test.training_regular_item'),
 'ordinal',1,'weight_kg',null))$$,'trainee can intentionally record an unknown external load');
select lives_ok($$select sync_workout_v1(current_setting('test.third_training_session')::uuid,
 '30000000-0000-4000-8008-000000000011',3,jsonb_build_object('type','set','item_id',current_setting('test.training_regular_item'),
 'ordinal',1,'completed',true))$$,'quick done preserves an explicit empty load field');
select is((select weight_kg from workout_sets where session_id=current_setting('test.third_training_session')::uuid
 and item_id=current_setting('test.training_regular_item')::uuid),null::numeric,'quick done leaves the load empty');
select throws_ok($$select sync_workout_v1(current_setting('test.third_training_session')::uuid,
 '30000000-0000-4000-8008-000000000012',4,jsonb_build_object('type','swap','item_id',current_setting('test.training_regular_item'),
 'exercise_id','30000000-0000-4000-8003-000000000002'))$$,
 'PT409','cannot_swap_logged_exercise','swapping cannot rewrite recorded performance history');

do $$ begin perform pg_temp.training_actor('30000000-0000-4000-8000-000000000001','30000000-0000-4000-8001-000000000001'); end; $$;
select lives_ok($$select end_program_assignment_v1('30000000-0000-4000-8006-000000000002')$$,
 'coach can end a previous assignment without deleting data');
select is((select state from calendar_workouts where id='30000000-0000-4000-8007-000000000004'),
 'cancelled','ending an assignment removes its unstarted sessions from the plan');
select is((select state from calendar_workouts where id='30000000-0000-4000-8007-000000000003'),
 'in_progress','ending an assignment preserves an already started workout');

do $$ begin perform pg_temp.training_actor('30000000-0000-4000-8000-000000000003','30000000-0000-4000-8001-000000000003'); end; $$;
select is((select count(*) from workout_sets),0::bigint,'a different trainee cannot read any set from this workout');
select * from finish();
rollback;
