-- The drafts of the earlier builder. No screen opens them now, but the version that is being replaced still does,
-- so they keep asking for a review of the exact revision before anything is published.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
select no_plan();

insert into auth.users(id, email) values ('d0000000-0000-4000-8000-000000000001', 'earlier@example.invalid');
update public.profiles set role = 'coach' where id = 'd0000000-0000-4000-8000-000000000001';
insert into auth.sessions(id, user_id) values ('d0000000-0000-4000-8001-000000000001', 'd0000000-0000-4000-8000-000000000001');
insert into public.exercises(id, coach_id, name, category) values ('d0000000-0000-4000-8003-000000000001', 'd0000000-0000-4000-8000-000000000001', 'Squat', 'legs');
create function pg_temp.body(reps integer default 8) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('key','A','name','A','classification','legs','groups',jsonb_build_array(jsonb_build_object('type','regular','exercises',
    jsonb_build_array(jsonb_build_object('exercise_id','d0000000-0000-4000-8003-000000000001','sets',jsonb_build_array(jsonb_build_object('reps',reps,'rest_seconds',60))))))))
$$;
grant execute on all functions in schema pg_temp to authenticated;
select set_config('request.jwt.claims', '{"sub":"d0000000-0000-4000-8000-000000000001","session_id":"d0000000-0000-4000-8001-000000000001"}', true);
set local role authenticated;

select is(or_private.save_training_draft('d0000000-0000-4000-8004-000000000001', 0, 'Draft', pg_temp.body(), 'אישה', 'נשים'), 1, 'a draft starts at revision 1');
select throws_ok($$select or_private.publish_training_draft('d0000000-0000-4000-8004-000000000001', 1, false)$$, '42501', 'template_review_required', 'it needs a review');
select throws_ok($$select * from public.publish_program_v1('d0000000-0000-4000-8004-000000000001', 'Draft', 0, pg_temp.body())$$, '42501', 'template_review_required', 'there is no way around the review');
select is(or_private.save_training_draft('d0000000-0000-4000-8004-000000000001', 1, 'Draft', pg_temp.body(10), 'אישה', 'נשים'), 2, 'a change is another revision');
select throws_ok($$select or_private.publish_training_draft('d0000000-0000-4000-8004-000000000001', 1, true)$$, '40001', 'stale_revision', 'an earlier revision is refused');
reset role;
update public.exercises set name = 'Squat with a bar' where id = 'd0000000-0000-4000-8003-000000000001';
set local role authenticated;
select throws_ok($$select or_private.publish_training_draft('d0000000-0000-4000-8004-000000000001', 2, true)$$, '40001', 'exercise_changed_review_again', 'a changed exercise is reviewed again');
select is(or_private.save_training_draft('d0000000-0000-4000-8004-000000000001', 2, 'Draft', pg_temp.body(10), 'אישה', 'נשים'), 3, 'saved with the new name');
select lives_ok($$select or_private.publish_training_draft('d0000000-0000-4000-8004-000000000001', 3, true)$$, 'the reviewed revision is published');
reset role;
select is((select count(*) from or_private.training_drafts d join public.program_versions v on v.program_id = d.id join public.template_tags t on t.program_id = d.id
  where d.revision = 3 and d.workouts = v.workouts and v.version = 1 and t.category = 'נשים' and d.approved_by = d.coach), 1::bigint, 'exactly as it was reviewed, with its labels');
select * from finish();
rollback;
