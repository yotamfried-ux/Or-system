begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
select plan(28);

insert into auth.users(id, email) values
 ('50000000-0000-4000-8000-000000000001', 'group-coach@example.invalid'),
 ('50000000-0000-4000-8000-000000000002', 'group-first@example.invalid'),
 ('50000000-0000-4000-8000-000000000003', 'group-second@example.invalid'),
 ('50000000-0000-4000-8000-000000000004', 'group-ineligible@example.invalid'),
 ('50000000-0000-4000-8000-000000000005', 'group-unrelated-coach@example.invalid');
update public.profiles set role='coach' where id in (
 '50000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000005'
);
insert into auth.sessions(id,user_id) values
 ('50000000-0000-4000-8001-000000000001', '50000000-0000-4000-8000-000000000001'),
 ('50000000-0000-4000-8001-000000000002', '50000000-0000-4000-8000-000000000002'),
 ('50000000-0000-4000-8001-000000000003', '50000000-0000-4000-8000-000000000003'),
 ('50000000-0000-4000-8001-000000000004', '50000000-0000-4000-8000-000000000004'),
 ('50000000-0000-4000-8001-000000000005', '50000000-0000-4000-8000-000000000005');
insert into public.coach_trainees(id,coach_id,trainee_id) values
 ('50000000-0000-4000-8002-000000000001','50000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000002'),
 ('50000000-0000-4000-8002-000000000002','50000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000003'),
 ('50000000-0000-4000-8002-000000000003','50000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000004');
insert into public.memberships(relationship_id,tier,starts_on,ends_on,initial_months)
values
 ('50000000-0000-4000-8002-000000000001','group',or_private.today()-1,or_private.today()+30,3),
 ('50000000-0000-4000-8002-000000000002','group',or_private.today()-1,or_private.today()+30,3),
 ('50000000-0000-4000-8002-000000000003','basic',or_private.today()-1,or_private.today()+30,3);

create function pg_temp.group_actor(p_user text, p_session text) returns void language sql as $$
 select set_config('request.jwt.claims',jsonb_build_object('sub',p_user,'session_id',p_session)::text,true);
$$;
grant execute on function pg_temp.group_actor(text,text) to authenticated;
set local role authenticated;
do $$ begin
  perform pg_temp.group_actor('50000000-0000-4000-8000-000000000001','50000000-0000-4000-8001-000000000001');
  perform save_exercise_v1('50000000-0000-4000-8003-000000000001','Squat','legs','{}','','');
  perform publish_program_v1('50000000-0000-4000-8004-000000000001','Group program',0,
    '[{"key":"A","name":"Group A","classification":"full_body","groups":[{"type":"regular","exercises":[{"exercise_id":"50000000-0000-4000-8003-000000000001","sets":[{"reps":8,"rest_seconds":60}]}]}]}]');
  perform assign_program_v1('50000000-0000-4000-8005-000000000001','50000000-0000-4000-8002-000000000001','50000000-0000-4000-8004-000000000001',1);
  perform assign_program_v1('50000000-0000-4000-8005-000000000002','50000000-0000-4000-8002-000000000002','50000000-0000-4000-8004-000000000001',1);
  perform assign_program_v1('50000000-0000-4000-8005-000000000003','50000000-0000-4000-8002-000000000003','50000000-0000-4000-8004-000000000001',1);
end $$;

select lives_ok($$select create_group_session_v1('50000000-0000-4000-8006-000000000001','Training session',now()+interval '3 days','Asia/Jerusalem')$$,
 'coach creates a group session');
select lives_ok($$select enroll_group_session_v1('50000000-0000-4000-8006-000000000001','50000000-0000-4000-8005-000000000001','A', '50000000-0000-4000-8007-000000000001')$$,
 'coach enrolls an eligible trainee using their pinned program workout');
select lives_ok($$select enroll_group_session_v1('50000000-0000-4000-8006-000000000001','50000000-0000-4000-8005-000000000002','A', '50000000-0000-4000-8007-000000000002')$$,
 'coach enrolls another eligible trainee');
select throws_ok($$select enroll_group_session_v1('50000000-0000-4000-8006-000000000001','50000000-0000-4000-8005-000000000003','A', '50000000-0000-4000-8007-000000000003')$$,
 'PT409','group_membership_required','non-group membership cannot enroll');
select is((select (enroll_group_session_v1('50000000-0000-4000-8006-000000000001','50000000-0000-4000-8005-000000000001','A', '50000000-0000-4000-8007-000000000001')).calendar_workout_id),
 (select calendar_workout_id from group_session_participants where relationship_id='50000000-0000-4000-8002-000000000001'),
 'duplicate enroll request returns the original personal calendar workout');
select is((select count(*) from group_session_participants),2::bigint,'coach sees both participants in the roster');

do $$ begin perform pg_temp.group_actor('50000000-0000-4000-8000-000000000002','50000000-0000-4000-8001-000000000002'); end $$;
select is((select count(*) from group_sessions),1::bigint,'trainee sees their one entitled group summary');
select is((select count(*) from group_session_participants),1::bigint,'trainee sees only their own participation');
select is((select count(*) from calendar_workouts),1::bigint,'trainee never receives the other attendee calendar row');
select throws_ok($$select move_workout_v1((select id from calendar_workouts),0,now()+interval '2 days')$$,
 'PT409','group_calendar_requires_group_command','individual rescheduling cannot split the shared group time');

do $$ begin perform pg_temp.group_actor('50000000-0000-4000-8000-000000000004','50000000-0000-4000-8001-000000000004'); end $$;
select is((select count(*) from group_sessions),0::bigint,'unregistered trainee sees no group summary');

do $$ begin perform pg_temp.group_actor('50000000-0000-4000-8000-000000000005','50000000-0000-4000-8001-000000000005'); end $$;
select is((select count(*) from group_session_participants),0::bigint,'unrelated coach sees no roster');
select throws_ok($$select move_group_session_v1('50000000-0000-4000-8006-000000000001',0,now()+interval '2 days')$$,
 'PT404','group_session_not_found','unrelated coach cannot move group session');

do $$ begin perform pg_temp.group_actor('50000000-0000-4000-8000-000000000001','50000000-0000-4000-8001-000000000001'); end $$;
select throws_ok($$select cancel_workout_v1((select calendar_workout_id from group_session_participants limit 1),0)$$,
 'PT409','group_calendar_requires_group_command','coach cannot silently cancel an enrolled calendar outside the roster command');
select lives_ok($$select move_group_session_v1('50000000-0000-4000-8006-000000000001',0,now()+interval '4 days')$$,
 'coach moves the group and every enrolled calendar');
select is((select count(*) from calendar_workouts where scheduled_at=now()+interval '4 days'),2::bigint,
 'both individual workout dates match the new group time');
select is((select (move_group_session_v1('50000000-0000-4000-8006-000000000001',0,now()+interval '4 days')).revision),1::bigint,
 'an unacknowledged group move can be replayed');
select lives_ok($$select remove_group_session_participant_v1('50000000-0000-4000-8006-000000000001',
 (select calendar_workout_id from group_session_participants where relationship_id='50000000-0000-4000-8002-000000000002'))$$,
 'coach can remove before start, preserving cancelled calendar history');
select isnt((select (enroll_group_session_v1('50000000-0000-4000-8006-000000000001',
 '50000000-0000-4000-8005-000000000002','A','50000000-0000-4000-8007-000000000002')).removed_at),
 null::timestamptz,'delayed enrollment replay keeps the original removed participation');
select is((select count(*) from group_session_participants where removed_at is null),1::bigint,
 'delayed enrollment replay does not silently reactivate the removed trainee');
select lives_ok($$select enroll_group_session_v1('50000000-0000-4000-8006-000000000001','50000000-0000-4000-8005-000000000002','A', '50000000-0000-4000-8007-000000000005')$$,
 'previously removed trainee can enroll in a new individual workout');

do $$ begin
  perform pg_temp.group_actor('50000000-0000-4000-8000-000000000002','50000000-0000-4000-8001-000000000002');
  perform open_workout_v1((select id from calendar_workouts where state='planned'));
end $$;
do $$ begin perform pg_temp.group_actor('50000000-0000-4000-8000-000000000001','50000000-0000-4000-8001-000000000001'); end $$;
select throws_ok($$select move_group_session_v1('50000000-0000-4000-8006-000000000001',1,now()+interval '5 days')$$,
 'PT409','group_workout_already_started','coach cannot move a group with a started workout');
select is((select count(*) from calendar_workouts where scheduled_at=now()+interval '4 days'),3::bigint,
 'failed group move rolls back all calendars');
select throws_ok($$select cancel_group_session_v1('50000000-0000-4000-8006-000000000001',1)$$,
 'PT409','group_workout_already_started','group cancellation cannot erase started performance');

do $$ begin
  perform create_group_session_v1('50000000-0000-4000-8006-000000000002','Second group',now()+interval '6 days','Asia/Jerusalem');
  perform enroll_group_session_v1('50000000-0000-4000-8006-000000000002','50000000-0000-4000-8005-000000000002','A', '50000000-0000-4000-8007-000000000006');
end $$;
select is((select (cancel_group_session_v1('50000000-0000-4000-8006-000000000002',0)).state),'cancelled',
 'coach can cancel a group whose trainees have not started');
select is((select w.state from calendar_workouts w join group_session_participants p on p.calendar_workout_id=w.id
 where p.group_session_id='50000000-0000-4000-8006-000000000002'),'cancelled','linked calendar is cancelled atomically');
select is((select (cancel_group_session_v1('50000000-0000-4000-8006-000000000002',0)).revision),1::bigint,
 'replayed group cancel is idempotent');
select throws_ok($$select enroll_group_session_v1('50000000-0000-4000-8006-000000000002','50000000-0000-4000-8005-000000000001','A', '50000000-0000-4000-8007-000000000007')$$,
 'PT409','group_session_not_planned','cancelled group cannot add attendees');
select * from finish();
rollback;
