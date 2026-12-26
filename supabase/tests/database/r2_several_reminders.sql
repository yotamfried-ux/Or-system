-- Several reminders before a workout: what is accepted, for whom, when each leaves, once, and never late.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
select no_plan();

create temp table k as select or_private.today() + 2 as d; -- the day on which the job runs
create function pg_temp.at(p_days int, p_time time) returns timestamptz language sql as $$ select (d + p_days + p_time) at time zone 'Asia/Jerusalem' from k $$;
create function pg_temp.id(n int) returns uuid language sql immutable as $$ select ('d3000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.actor(n int) returns void language sql as $$
  select set_config('request.jwt.claims', case when n is null then '' else jsonb_build_object('sub', pg_temp.id(n), 'session_id', pg_temp.id(n), 'role', 'authenticated')::text end, true) $$;
-- 1 coach, 2 and 3 trainees, 4 another coach
insert into auth.users(id, email, email_confirmed_at) select pg_temp.id(n), 'leads-' || n || '@example.invalid', now() from generate_series(1,4) n;
insert into auth.sessions(id, user_id) select pg_temp.id(n), pg_temp.id(n) from generate_series(1,4) n;
update profiles set role = 'coach' where id in (pg_temp.id(1), pg_temp.id(4));
insert into coach_trainees(id, coach_id, trainee_id) values (pg_temp.id(12), pg_temp.id(1), pg_temp.id(2)), (pg_temp.id(13), pg_temp.id(1), pg_temp.id(3));
insert into memberships(relationship_id, tier, starts_on, ends_on, initial_months) select pg_temp.id(n), 'basic', d - 10, d + 90, 3 from k, (values (12),(13)) v(n);
insert into programs(id, coach_id, name, latest_version) values (pg_temp.id(20), pg_temp.id(1), 'p', 1);
insert into program_versions(program_id, version, name, workouts) values (pg_temp.id(20), 1, 'p', '[]');
insert into program_assignments(id, relationship_id, program_id, program_version) values (pg_temp.id(22), pg_temp.id(12), pg_temp.id(20), 1), (pg_temp.id(23), pg_temp.id(13), pg_temp.id(20), 1);
create function pg_temp.book(n int, p_rel int, p_at timestamptz) returns void language sql as $$
  insert into calendar_workouts(id, relationship_id, assignment_id, workout_key, scheduled_at, time_zone) values (pg_temp.id(n), pg_temp.id(p_rel), pg_temp.id(p_rel + 10), 'a', p_at, 'Asia/Jerusalem') $$;
-- The times at which mails about workouts leave for a person when the job runs every five minutes over a stretch of time.
create function pg_temp.run(n int, p_from timestamptz, p_to timestamptz) returns text language plpgsql as $$
declare t timestamptz := p_from; begin
  while t <= p_to loop perform auth.stage_reminders(1000, t); perform auth.stage_reminders(1000, t); t := t + interval '5 minutes'; end loop;
  return (select string_agg(x, ', ' order by x) from (select distinct (created_at at time zone 'Asia/Jerusalem')::date - (select d from k) || ' ' || to_char(created_at at time zone 'Asia/Jerusalem', 'HH24:MI') as x
    from or_private.mail_items where trainee_id = pg_temp.id(n) and kind = 'workout') y); end $$;
create function pg_temp.mails(n int) returns int language sql as $$ select count(*)::int from auth.email_outbox where user_id = pg_temp.id(n) and kind = 'reminder' $$;
grant execute on function pg_temp.actor(int), pg_temp.id(int) to authenticated;
insert into or_private.reminder_settings(coach_id, measurements, followup) values (pg_temp.id(1), false, false);

-- What a reminder can be
select ok(or_private.valid_leads(x), x::text || ' is accepted') from (values ('{}'::text[]), ('{P1D}'), ('{P14D,PT48H,PT179M,PT15M,PT1H}'), ('{P1D,PT24H}')) v(x);
select ok(not coalesce(or_private.valid_leads(x), false), coalesce(x::text, 'nothing') || ' is refused')
  from (values (null::text[]), ('{P1D,P1D}'), ('{NULL}'), ('{P15D}'), ('{P0D}'), ('{PT49H}'), ('{PT14M}'), ('{PT60M}'), ('{PT180M}'), ('{PT1.5H}'), ('{P1M}'), ('{x}'), ('{P1D,P2D,P3D,P4D,P5D,P6D}'), ('{{P1D},{P2D}}')) v(x);

-- Who can choose
set local role authenticated;
select pg_temp.actor(1);
select is(or_private.trainee_reminders(pg_temp.id(12)), '{"revision":0,"own":null,"general":["P1D"]}'::jsonb, 'a trainee has what holds for everyone');
select is(or_private.trainee_reminders(pg_temp.id(12), 0, '{PT2H,P1D}'), '{"revision":1,"own":["P1D","PT2H"],"general":["P1D"]}'::jsonb, 'two reminders for one trainee, saved at once');
select is(or_private.trainee_reminders(pg_temp.id(12), 0, '{P1D,PT2H}')->>'revision', '1', 'the same choice twice is one choice');
select throws_ok($$select or_private.trainee_reminders(pg_temp.id(12), 0, '{PT1H}')$$, '40001', 'stale_revision', 'an old screen does not overwrite');
select throws_ok($$select or_private.trainee_reminders(pg_temp.id(12), 1, '{nonsense}')$$, '22023', 'invalid_reminders', 'an impossible time is refused');
select is(or_private.trainee_reminders(pg_temp.id(13))->'own', 'null'::jsonb, 'another trainee keeps the default');
select is(or_private.save_reminders(1, '{PT30M,PT3H}', true, false, false) - 'revision', '{"workout_lead":"hours","workout_leads":["PT3H","PT30M"],"workout_changes":true,"followup":false,"measurements":false}'::jsonb, 'several for everyone');
select is(or_private.trainee_reminders(pg_temp.id(12)), '{"revision":1,"own":["P1D","PT2H"],"general":["PT3H","PT30M"]}'::jsonb, 'which leaves the personal choice alone');
select throws_ok($$select or_private.save_reminders(1, '{P1D}', true, false, false)$$, '40001', 'stale_revision', 'an old settings screen does not overwrite');
select throws_ok($$select or_private.save_reminders(2, null, true, false, false)$$, '22023', 'invalid_reminders', 'no list is no choice');
-- The version of the application that knows one choice
select is(or_private.save_reminder_settings(2, 'hours', true, false, true)->'workout_leads', '["PT3H","PT30M"]'::jsonb, 'another switch in the previous version keeps the list');
select is(or_private.save_reminder_settings(3, 'day', true, false, false)->'workout_leads', '["P1D"]'::jsonb, 'its own choice is one reminder');
select pg_temp.actor(4);
select throws_ok($$select or_private.trainee_reminders(pg_temp.id(12))$$, '42501', 'relationship_unavailable', 'another coach reads nothing');
select throws_ok($$select or_private.trainee_reminders(pg_temp.id(12), 1, '{}')$$, '42501', 'relationship_unavailable', 'and changes nothing');
select pg_temp.actor(2);
select throws_ok($$select or_private.trainee_reminders(pg_temp.id(12))$$, '42501', 'relationship_unavailable', 'nor does the trainee');
select throws_ok($$select or_private.save_reminders(4, '{}', true, true, true)$$, '42501', 'coach_required', 'and the default is the coach''s');
reset role;
select ok(not has_table_privilege('authenticated', 'or_private.trainee_reminders', 'select') and not has_function_privilege('anon', 'or_private.trainee_reminders(uuid,integer,text[])', 'execute'), 'nobody reads the table');
select pg_temp.actor(null);

-- A day and two hours before, for one trainee; a day before for the other
select pg_temp.book(31, 12, pg_temp.at(1, '18:00')), pg_temp.book(32, 13, pg_temp.at(1, '18:00'));
delete from or_private.workout_changes;
savepoint booked;
select is(pg_temp.run(2, pg_temp.at(0, '08:00'), pg_temp.at(1, '18:30')), '0 09:00, 1 16:00', 'a day and two hours before, once each');
select is(pg_temp.mails(2), 2, 'two mails');
select is(pg_temp.run(3, pg_temp.at(1, '18:30'), pg_temp.at(1, '18:30')), '0 09:00', 'the default for the other trainee');
rollback to booked;
update or_private.trainee_reminders set workout_leads = null;
select is(pg_temp.run(2, pg_temp.at(0, '08:00'), pg_temp.at(1, '18:30')), '0 09:00', 'back to the default: one');
rollback to booked;
update or_private.trainee_reminders set workout_leads = '{}';
select is(pg_temp.run(2, pg_temp.at(0, '08:00'), pg_temp.at(1, '18:30')), null, 'none for a trainee for whom none was chosen');
rollback to booked;
select auth.set_reminders(pg_temp.id(2), false);
select is(pg_temp.run(2, pg_temp.at(0, '08:00'), pg_temp.at(1, '18:30')), null, 'whoever turned reminders off gets none of them');
rollback to booked;
update or_private.trainee_reminders set workout_leads = '{P7D,P1D,PT24H,PT90M,PT15M}';
select is(pg_temp.run(2, pg_temp.at(0, '08:00'), pg_temp.at(1, '18:30')), '0 09:00, 0 18:00, 1 16:30, 1 17:45', 'minutes, hours and days, and none for a week that has passed');
rollback to booked;

-- Between two reminders the workout changes
select pg_temp.run(2, pg_temp.at(0, '09:00'), pg_temp.at(0, '09:00'));
savepoint first;
update calendar_workouts set state = 'cancelled', revision = revision + 1 where id = pg_temp.id(31);
select is(pg_temp.run(2, pg_temp.at(1, '08:00'), pg_temp.at(1, '18:30')), '0 09:00', 'a cancelled workout has no second reminder');
rollback to first;
update calendar_workouts set state = 'completed', revision = revision + 1 where id = pg_temp.id(31);
select is(pg_temp.run(2, pg_temp.at(1, '08:00'), pg_temp.at(1, '18:30')), '0 09:00', 'nor one that was done');
rollback to first;
update calendar_workouts set scheduled_at = pg_temp.at(1, '20:00'), revision = revision + 1 where id = pg_temp.id(31);
select is(pg_temp.run(2, pg_temp.at(1, '08:00'), pg_temp.at(1, '20:30')), '0 09:00, 1 18:00', 'after a move the second one follows the new time');
rollback to first;
select pg_temp.actor(1);
update calendar_workouts set scheduled_at = pg_temp.at(1, '20:00'), revision = revision + 1 where id = pg_temp.id(31);
select pg_temp.actor(null);
update or_private.workout_changes set first_at = pg_temp.at(0, '11:53'), last_at = pg_temp.at(0, '11:54');
select auth.stage_workout_changes(1000, pg_temp.at(0, '12:00'));
select is(pg_temp.run(2, pg_temp.at(0, '12:00'), pg_temp.at(1, '20:30')), '0 09:00, 1 18:00', 'a move that was told by mail replaces the reminder before it, not the one after it');
rollback to first;
update calendar_workouts set kind = 'self', scheduled_at = pg_temp.at(1, '23:59'), revision = revision + 1 where id = pg_temp.id(31);
select is(pg_temp.run(2, pg_temp.at(1, '08:00'), pg_temp.at(1, '21:55')), '0 09:00', 'a workout without an hour has none');
rollback to booked;

-- Booked after the time of a reminder
select pg_temp.book(33, 12, pg_temp.at(3, '18:00'));
update or_private.trainee_reminders set workout_leads = '{PT3H,PT2H}';
savepoint late;
select is(pg_temp.run(2, pg_temp.at(3, '15:20'), pg_temp.at(3, '18:30')), '3 15:20, 3 16:00', 'a little late is still a reminder');
rollback to late;
select is(pg_temp.run(2, pg_temp.at(3, '15:40'), pg_temp.at(3, '18:30')), '3 16:00', 'not when the next one is nearer');
rollback to late;
select is(pg_temp.run(2, pg_temp.at(3, '17:05'), pg_temp.at(3, '18:30')), null, 'nor when most of its time has passed');
rollback to late;
update or_private.trainee_reminders set workout_leads = '{P1D,PT2H}';
select is(pg_temp.run(2, pg_temp.at(3, '08:00'), pg_temp.at(3, '18:30')), '3 16:00', 'the one of the day before does not come on the day itself');
rollback to late;
select pg_temp.run(2, pg_temp.at(3, '16:00'), pg_temp.at(3, '16:00'));
select isnt(auth.reminder_content((select id from auth.email_outbox where user_id = pg_temp.id(2) and kind = 'reminder'), pg_temp.at(3, '16:30')), null, 'a mail that waits a little is still sent');
select is(auth.reminder_content((select id from auth.email_outbox where user_id = pg_temp.id(2) and kind = 'reminder'), pg_temp.at(3, '17:00')), null, 'and dropped once it is late');
rollback to late;

-- Several at one moment, and nights
update or_private.trainee_reminders set workout_leads = '{PT4H,PT2H,PT30M}';
select pg_temp.book(34, 12, pg_temp.at(5, '09:00')), pg_temp.book(35, 12, pg_temp.at(6, '07:00'));
select is(pg_temp.run(2, pg_temp.at(4, '08:00'), pg_temp.at(4, '23:55')), '4 20:00', 'what falls in the night comes together the evening before');
select is((select count(distinct mail_id) || '/' || count(*) from or_private.mail_items where trainee_id = pg_temp.id(2) and kind = 'workout'), '1/2', 'in one mail');
select is(pg_temp.run(2, pg_temp.at(5, '00:00'), pg_temp.at(5, '09:30')), '4 20:00, 5 08:30', 'and what does not, in its time');
select is(pg_temp.run(2, pg_temp.at(5, '09:35'), pg_temp.at(6, '07:30')), '4 20:00, 5 08:30, 5 20:00', 'never at night, and never after it');
rollback to booked;
update or_private.trainee_reminders set workout_leads = '{P1D,PT4H}';
select pg_temp.book(36, 12, pg_temp.at(0, '13:00'));
select is(pg_temp.run(2, pg_temp.at(0, '09:00'), pg_temp.at(0, '13:00')), '0 09:00', 'reminders of two workouts at one moment are one mail');
select is(pg_temp.mails(2), 1, 'exactly one');
select is((select count(*)::int from jsonb_array_elements(auth.reminder_content((select id from auth.email_outbox where user_id = pg_temp.id(2) and kind = 'reminder'), pg_temp.at(0, '09:01'))->'items')), 2, 'about both');
rollback to booked;

-- A change of the choice counts for a mail that already waits
select pg_temp.run(2, pg_temp.at(0, '09:00'), pg_temp.at(0, '09:00'));
update or_private.trainee_reminders set workout_leads = '{PT2H}';
select is(auth.reminder_content((select id from auth.email_outbox where user_id = pg_temp.id(2) and kind = 'reminder'), pg_temp.at(0, '09:01')), null, 'a reminder that was taken away is not sent');
select * from finish();
rollback;
