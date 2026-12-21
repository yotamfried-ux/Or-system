begin;
-- Fixture slots and weekly summaries below are specified in UTC.
set local time zone 'UTC';
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
select plan(36);

select has_function('or_private', 'latest_checkin_slot',
  array['date','time without time zone','text','text','timestamp with time zone'],
  'calendar-driven slots are available to the scheduler');

insert into auth.users (id, email) values
 ('40000000-0000-4000-8000-000000000001', 'engagement-coach@example.test'),
 ('40000000-0000-4000-8000-000000000002', 'engagement-trainee@example.test'),
 ('40000000-0000-4000-8000-000000000003', 'engagement-outsider@example.test');
insert into auth.sessions (id, user_id) values
 ('40000000-0000-4000-8000-000000000011','40000000-0000-4000-8000-000000000001'),
 ('40000000-0000-4000-8000-000000000012','40000000-0000-4000-8000-000000000002'),
 ('40000000-0000-4000-8000-000000000013','40000000-0000-4000-8000-000000000003');
update public.profiles set role = 'coach' where id = '40000000-0000-4000-8000-000000000001';
insert into public.coach_trainees (id, coach_id, trainee_id, active) values
 ('40000000-0000-4000-8000-000000000021','40000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000002',true);
insert into public.memberships (id, relationship_id, tier, starts_on, ends_on, initial_months) values
 ('40000000-0000-4000-8000-000000000025', '40000000-0000-4000-8000-000000000021',
 'premium', current_date - 2, current_date + 90, 3);
insert into public.progress_metrics(relationship_id, measured_on, weight_kg, steps)
values ('40000000-0000-4000-8000-000000000021',current_date - 4,73,6000);
insert into public.exercises(id,coach_id,name,category) values
 ('40000000-0000-4000-8000-000000000041','40000000-0000-4000-8000-000000000001','Synthetic exercise','fixture'),
 ('40000000-0000-4000-8000-000000000042','40000000-0000-4000-8000-000000000001','Unassigned exercise','fixture');
insert into public.programs(id,coach_id,name,latest_version) values
 ('40000000-0000-4000-8000-000000000043','40000000-0000-4000-8000-000000000001','Synthetic program',1);
insert into public.program_versions(program_id,version,name,workouts)
values ('40000000-0000-4000-8000-000000000043',1,'Synthetic program','[]');
insert into or_private.program_version_exercises(program_id,version,exercise_id)
values ('40000000-0000-4000-8000-000000000043',1,'40000000-0000-4000-8000-000000000041');
insert into public.program_assignments(id,relationship_id,program_id,program_version)
values ('40000000-0000-4000-8000-000000000044','40000000-0000-4000-8000-000000000021',
 '40000000-0000-4000-8000-000000000043',1);
insert into public.calendar_workouts(id,relationship_id,assignment_id,workout_key,scheduled_at,time_zone,state)
values
 ('40000000-0000-4000-8000-000000000045','40000000-0000-4000-8000-000000000021',
  '40000000-0000-4000-8000-000000000044','fixture',(current_date-6+time '12:00') at time zone 'UTC','UTC','completed'),
 ('40000000-0000-4000-8000-000000000046','40000000-0000-4000-8000-000000000021',
  '40000000-0000-4000-8000-000000000044','fixture',(current_date-5+time '12:00') at time zone 'UTC','UTC','partial'),
 ('40000000-0000-4000-8000-000000000047','40000000-0000-4000-8000-000000000021',
  '40000000-0000-4000-8000-000000000044','fixture',(current_date-4+time '12:00') at time zone 'UTC','UTC','planned');
insert into public.workout_sessions(relationship_id,calendar_workout_id,state,started_at,finished_at)
select relationship_id,id,state,scheduled_at,scheduled_at + interval '1 hour'
from public.calendar_workouts where state in ('partial','completed');

select is(or_private.latest_checkin_slot('2028-01-31','09:00','Asia/Jerusalem','monthly','2028-02-29 12:00Z'),
 '2028-02-29 07:00Z'::timestamptz,'last-day monthly recurrence clamps in February');
select is(or_private.latest_checkin_slot('2028-01-31','09:00','Asia/Jerusalem','monthly','2028-03-31 12:00Z'),
 '2028-03-31 06:00Z'::timestamptz,'monthly anchor is preserved past short months, in local time');
select is(or_private.latest_checkin_slot('2026-03-20','08:00','Asia/Jerusalem','weekly','2026-03-27 08:00Z'),
 '2026-03-27 05:00Z'::timestamptz,'weekly recurrence retains local time over DST');
select is(or_private.latest_checkin_slot('2026-03-20','08:00','Asia/Jerusalem','weekly','2026-03-27 04:59Z'),
 '2026-03-20 06:00Z'::timestamptz,'slot is not selected a minute early');

set local role authenticated;
select set_config('request.jwt.claims',
 '{"sub":"40000000-0000-4000-8000-000000000001","session_id":"40000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
select lives_ok($$select public.configure_checkin_v1(null, 'premium', 'weekly', current_date,
 '00:00', 'UTC', true, 24)$$,'coach configures a tier cadence');
select throws_ok($$select public.configure_checkin_v1(null, 'basic', 'weekly', current_date,
 '00:00', 'UTC', true, 24)$$,'22023','premium_cadence_must_be_more_frequent','premium tier has a more frequent cadence');
select lives_ok($$select public.configure_inactivity_v1(1)$$,'coach can opt in to an inactivity window');

reset role;
update public.checkin_schedules set effective_at = now() - interval '1 day';
update public.inactivity_rules set effective_at = now() - interval '7 days';
select is((or_private.run_engagement_jobs(now())->>'checkins_created')::int, 1,'due check-in generated once');
select is((or_private.run_engagement_jobs(now())->>'checkins_created')::int, 0,'same scheduled work is deduplicated');
select is((or_private.run_engagement_jobs(now()+interval '25 hours')->>'checkins_overdue')::int,
 1,'explicit overdue deadline transitions the pending check-in');
select ok(not has_function_privilege('authenticated','public.run_engagement_jobs()','execute'),
 'ordinary users cannot run scheduled work');

set local role authenticated;
select set_config('request.jwt.claims',
 '{"sub":"40000000-0000-4000-8000-000000000002","session_id":"40000000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select throws_ok($$select public.submit_checkin_v1((select id from public.checkins),
  '{"weight_kg":71,"average_steps":7100,"energy":2,"sleep":5,"load":4,"recovery":3,"hunger":4,"fullness":3,"habits":5,"pain":true,"pain_notes":"Synthetic report","worked":"A","challenge":"B"}')$$,
 '22023','protein_required','Premium rejects a check-in without protein');
select lives_ok($$select public.submit_checkin_v1((select id from public.checkins),
  '{"weight_kg":71,"average_steps":7100,"protein_grams":110,"energy":2,"sleep":5,"load":4,"recovery":3,"hunger":4,"fullness":3,"habits":5,"pain":true,"pain_notes":"Synthetic report","worked":"A","challenge":"B"}')$$,
 'trainee can submit a check-in with required fields');
select lives_ok($$select public.submit_checkin_v1((select id from public.checkins),
  '{"weight_kg":71,"average_steps":7100,"protein_grams":110,"energy":2,"sleep":5,"load":4,"recovery":3,"hunger":4,"fullness":3,"habits":5,"pain":true,"pain_notes":"Synthetic report","worked":"A","challenge":"B"}')$$,
 'submitting an identical answer payload replays the accepted check-in');
select is((select status from public.checkins), 'submitted','check-in state persisted');
select is((select previous_weight_kg from public.checkins),73::numeric,'check-in carries the prior measured weight');
select is((select array[planned_workouts,completed_workouts,partial_workouts] from public.checkins),
 array[3,1,1],'check-in tracks planned, completed and partial workouts separately');
select throws_ok($$select public.submit_checkin_v1((select id from public.checkins),
  '{"weight_kg":72}')$$, '23505','checkin_already_submitted','a different submission cannot change an accepted check-in');
select lives_ok($$select public.send_chat_message_v1('40000000-0000-4000-8000-000000000021',
 '40000000-0000-4000-8000-000000000031', 'Synthetic message', '[]')$$,
 'trainee can post in their own conversation');
select lives_ok($$select public.send_chat_message_v1('40000000-0000-4000-8000-000000000021',
 '40000000-0000-4000-8000-000000000031', 'Synthetic message', '[]')$$,
 'same client message retries successfully');
select is((select count(*) from public.chat_messages),1::bigint, 'idempotent send leaves one message');
select throws_ok($$select public.send_chat_message_v1('40000000-0000-4000-8000-000000000021',
 '40000000-0000-4000-8000-000000000032', 'Synthetic mention',
 '[{"kind":"workout","id":"40000000-0000-4000-8000-000000000099"}]')$$,
 '42501','mention_unavailable','unresolvable mention is rejected without exposing the target');
select lives_ok($$select public.send_chat_message_v1('40000000-0000-4000-8000-000000000021',
 '40000000-0000-4000-8000-000000000035', 'Synthetic valid mentions',
 '[{"kind":"workout","id":"40000000-0000-4000-8000-000000000045"},{"kind":"exercise","id":"40000000-0000-4000-8000-000000000041"}]')$$,
 'trainee can mention both their own scheduled workout and an assigned exercise');
select is((select count(*) from public.chat_mentions),2::bigint,'two authorized links resolve');
select throws_ok($$select public.send_chat_message_v1('40000000-0000-4000-8000-000000000021',
 '40000000-0000-4000-8000-000000000036','Synthetic unauthorized exercise',
 '[{"kind":"exercise","id":"40000000-0000-4000-8000-000000000042"}]')$$,
 '42501','mention_unavailable','an unassigned exercise in the same coach catalog is unavailable');
select throws_ok($$update public.chat_messages set body = 'Changed'$$,
 '42501',null,'direct updates cannot bypass immutable message delivery');
select lives_ok($$select public.report_pain_v1('40000000-0000-4000-8000-000000000021',
 '40000000-0000-4000-8000-000000000037',null,'Synthetic report outside check-in')$$,
 'trainee can report pain immediately outside the check-in');
select lives_ok($$select public.report_pain_v1('40000000-0000-4000-8000-000000000021',
 '40000000-0000-4000-8000-000000000037',null,'Synthetic report outside check-in')$$,
 'retrying the standalone report returns the existing report');

select set_config('request.jwt.claims',
 '{"sub":"40000000-0000-4000-8000-000000000003","session_id":"40000000-0000-4000-8000-000000000013","role":"authenticated"}', true);
select is((select count(*) from public.chat_messages),0::bigint, 'another trainee cannot read messages');
select is((select count(*) from public.chat_mentions),0::bigint, 'another trainee cannot resolve links');
select throws_ok($$select public.coach_weekly_summary_v1(current_date-6,'UTC')$$,
 '42501','coach_required','only coaches can query weekly summaries');

select set_config('request.jwt.claims',
 '{"sub":"40000000-0000-4000-8000-000000000001","session_id":"40000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
select is((select count(*) from public.notifications where kind in ('checkin_pain','checkin_low_score')),2::bigint,
 'coach receives transactional urgent pain and attention alerts');
select is((select count(*) from public.notifications where kind = 'pain_reported' and urgency = 'urgent'),1::bigint,
 'standalone pain reports notify the coach once with urgent priority');
select is((select count(*) from public.notifications where kind = 'inactivity'),1::bigint,
 'job emits one inactivity notice for the same inactivity streak');
select is((select completed_workouts from public.coach_weekly_summary_v1(current_date-6,'UTC')),1::bigint,
 'weekly coach summary counts completed workouts');

select * from finish();
rollback;
