-- Or's feedback (Dec 2026): exercise detail fields (save_exercise_v2) and the progress "general feeling" note (record_progress_metrics_v2).
begin;
create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to authenticated, service_role;
grant execute on all functions in schema extensions to authenticated, service_role;
set local search_path = public, extensions;
select no_plan();

select has_column('public', 'exercises', 'name_en', 'exercises store an English name');
select has_column('public', 'exercises', 'key_points', 'exercises store key points');
select has_column('public', 'exercises', 'common_mistakes', 'exercises store common mistakes');
select has_column('public', 'progress_metrics', 'note', 'measurements store a general-feeling note');
select ok(not has_function_privilege('anon', 'public.save_exercise_v2(uuid,text,text,text,text[],text,text,text,text)', 'execute'), 'anon cannot save exercises');
select ok(not has_function_privilege('anon', 'public.record_progress_metrics_v2(uuid,date,numeric,integer,numeric,jsonb,text,boolean)', 'execute'), 'anon cannot record measurements');

insert into auth.users (id, email) values
  ('9a000000-0000-4000-a000-000000000001', 'fb-trainee@example.test'),
  ('9a000000-0000-4000-a000-000000000002', 'fb-coach@example.test'),
  ('9a000000-0000-4000-a000-000000000003', 'fb-other-coach@example.test');
insert into auth.sessions (id, user_id) values
  ('9a000000-0000-4000-b000-000000000001', '9a000000-0000-4000-a000-000000000001'),
  ('9a000000-0000-4000-b000-000000000002', '9a000000-0000-4000-a000-000000000002'),
  ('9a000000-0000-4000-b000-000000000003', '9a000000-0000-4000-a000-000000000003');
update public.profiles set role = 'coach' where id in ('9a000000-0000-4000-a000-000000000002', '9a000000-0000-4000-a000-000000000003');
insert into public.coach_trainees (id, coach_id, trainee_id, active) values
  ('9a000000-0000-4000-c000-000000000001', '9a000000-0000-4000-a000-000000000002', '9a000000-0000-4000-a000-000000000001', true);

set local role authenticated;
-- coach
set local request.jwt.claims = '{"sub":"9a000000-0000-4000-a000-000000000002","session_id":"9a000000-0000-4000-b000-000000000002","role":"authenticated"}';
select lives_ok($$select public.save_exercise_v2('9a000000-0000-4000-d000-000000000001', 'סקוואט', 'Back squat', 'רגליים', array['מוט'], 'ירידה עד מקביל', 'חזה פתוח · ברכיים החוצה', 'עקבים מתרוממים', '')$$,
  'coach saves an exercise with Hebrew + English names, key points and mistakes');
select results_eq($$select name, name_en, category, key_points, common_mistakes from public.exercises where id = '9a000000-0000-4000-d000-000000000001'$$,
  $$values ('סקוואט'::text, 'Back squat'::text, 'רגליים'::text, 'חזה פתוח · ברכיים החוצה'::text, 'עקבים מתרוממים'::text)$$, 'all detail fields are stored');
select throws_ok($$select public.save_exercise_v1('9a000000-0000-4000-d000-000000000001', 'סקוואט עם מוט', 'רגליים', array['מוט'], 'ירידה עד מקביל', '')$$,
  'PT409','exercise_revision_conflict','legacy saves cannot overwrite existing rows');
select is((select name_en from public.exercises where id = '9a000000-0000-4000-d000-000000000001'), 'Back squat', 'a v1 save keeps the v2-only fields');
select throws_ok($$select public.save_exercise_v2('9a000000-0000-4000-d000-000000000002', 'x', repeat('a', 161), 'y', '{}', '', '', '', '')$$,
  '23514', null, 'English name is limited to 160 characters');

-- P06/Q08. Neither omitted revisions nor older clients may replace a saved row.
select throws_ok($$select save_exercise_v3('9a000000-0000-4000-d000-000000000001','overwrite','legs','{}','','')$$,
  'PT409','exercise_revision_conflict','omitted revision is insert-only');
select throws_ok($$select save_exercise_v2('9a000000-0000-4000-d000-000000000001','overwrite','','legs','{}','','','','')$$,
  'PT409','exercise_revision_conflict','v2 cannot overwrite');
select throws_ok($$select set_exercise_archived_v2('9a000000-0000-4000-d000-000000000001',true,null)$$,
  'PT409','exercise_revision_conflict','archive requires revision');
select throws_ok($$select edit_exercise_v1('9a000000-0000-4000-d000-000000000001',1,'change','legs','{}','','','','','','new','invalid',false)$$,
  '23514',null,'invalid video rolls back the whole edit');
select results_eq($$select revision,name,muscles from exercises where id='9a000000-0000-4000-d000-000000000001'$$,
  $$values (1,'סקוואט'::text,''::text)$$,'no partial edit persisted');
select ok(not has_function_privilege('authenticated','or_private.exercise_muscles(uuid,text)','execute'), 'no standalone muscle edit');
select ok(not has_function_privilege('authenticated','public.set_exercise_archived_v1(uuid,boolean)','execute'), 'no legacy archive');
select ok(not has_function_privilege('anon','public.save_exercise_v3(uuid,text,text,text[],text,text,text,text,text,integer)','execute'), 'no anonymous write');
select lives_ok($$select set_exercise_archived_v2('9a000000-0000-4000-d000-000000000001',true,1)$$,'owner archives');
select throws_ok($$select edit_exercise_v1('9a000000-0000-4000-d000-000000000001',1,'change','legs','{}','','','','','','new',null,false)$$,
  'PT409','exercise_revision_conflict','archiving invalidates open edits');

-- another coach cannot overwrite it
set local request.jwt.claims = '{"sub":"9a000000-0000-4000-a000-000000000003","session_id":"9a000000-0000-4000-b000-000000000003","role":"authenticated"}';
select throws_ok($$select public.save_exercise_v2('9a000000-0000-4000-d000-000000000001', 'hijack', '', 'x', '{}', '', '', '', '')$$,
  'PT404', 'exercise_not_found', 'another coach cannot edit the exercise');

-- trainee cannot save exercises, but records a measurement with a note
set local request.jwt.claims = '{"sub":"9a000000-0000-4000-a000-000000000001","session_id":"9a000000-0000-4000-b000-000000000001","role":"authenticated"}';
select throws_ok($$select public.save_exercise_v2('9a000000-0000-4000-d000-000000000003', 'x', '', 'x', '{}', '', '', '', '')$$,
  'PT403', 'coach_required', 'a trainee cannot write the exercise catalog');
select lives_ok($$select public.record_progress_metrics_v2('9a000000-0000-4000-c000-000000000001', '2026-12-01', 63.2, p_note => 'ישנתי טוב, אנרגיה גבוהה')$$,
  'trainee records weight with a general-feeling note');
select lives_ok($$select public.record_progress_metrics_v2('9a000000-0000-4000-c000-000000000001', '2026-12-02', p_note => 'כאב קל בברך')$$,
  'a note alone is a valid entry');
select lives_ok($$select public.record_progress_metrics_v2('9a000000-0000-4000-c000-000000000001', '2026-12-01', p_steps => 7000)$$,
  'a later merge without a note keeps the earlier note');
select results_eq($$select measured_on::text, weight_kg, steps, note from public.progress_metrics where relationship_id = '9a000000-0000-4000-c000-000000000001' order by measured_on$$,
  $$values ('2026-12-01'::text, 63.20::numeric, 7000, 'ישנתי טוב, אנרגיה גבוהה'::text), ('2026-12-02'::text, null::numeric, null::integer, 'כאב קל בברך'::text)$$,
  'notes and merged values are stored per day');
select throws_ok($$select public.record_progress_metrics_v2('9a000000-0000-4000-c000-000000000001', '2026-12-03', p_note => '   ')$$,
  '22023', 'invalid_measurement', 'an empty entry (blank note only) is rejected');
select throws_ok($$select public.record_progress_metrics_v2('9a000000-0000-4000-c000-000000000001', '2026-12-03', p_note => repeat('א', 1001))$$,
  '22023', 'invalid_measurement', 'a note over 1000 characters is rejected');

-- the coach cannot record measurements for the trainee
set local request.jwt.claims = '{"sub":"9a000000-0000-4000-a000-000000000002","session_id":"9a000000-0000-4000-b000-000000000002","role":"authenticated"}';
select throws_ok($$select public.record_progress_metrics_v2('9a000000-0000-4000-c000-000000000001', '2026-12-04', 60)$$,
  '42501', 'relationship_unavailable', 'only the trainee records measurements');

select * from finish();
rollback;
