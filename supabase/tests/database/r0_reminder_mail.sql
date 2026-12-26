-- Reminder and change e-mails: what is put in the queue, when, once, and what a waiting message still says.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated, or_identity;
grant execute on all functions in schema extensions to authenticated, or_identity;
select no_plan();

create temp table k as select or_private.today() + 2 as d; -- the day on which the job runs
create function pg_temp.at(p_days int, p_time time) returns timestamptz language sql as $$ select (d + p_days + p_time) at time zone 'Asia/Jerusalem' from k $$;
create function pg_temp.id(n int) returns uuid language sql immutable as $$ select ('d1000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.actor(n int) returns void language sql as $$
  select set_config('request.jwt.claims', case when n is null then '' else jsonb_build_object('sub', pg_temp.id(n), 'session_id', pg_temp.id(n), 'role', 'authenticated')::text end, true) $$;
-- 1 coach, 2 and 3 trainees, 4 another coach
insert into auth.users(id, email, email_confirmed_at) select pg_temp.id(n), 'mail-' || n || '@example.invalid', now() from generate_series(1,4) n;
insert into auth.sessions(id, user_id) select pg_temp.id(n), pg_temp.id(n) from generate_series(1,4) n;
update profiles set role = 'coach' where id in (pg_temp.id(1), pg_temp.id(4));
insert into coach_trainees(id, coach_id, trainee_id) values (pg_temp.id(12), pg_temp.id(1), pg_temp.id(2)), (pg_temp.id(13), pg_temp.id(1), pg_temp.id(3));
insert into memberships(relationship_id, tier, starts_on, ends_on, initial_months) select pg_temp.id(n), 'basic', d - 10, d + 90, 3 from k, (values (12),(13)) v(n);
insert into programs(id, coach_id, name, latest_version) values (pg_temp.id(20), pg_temp.id(1), 'p', 1);
insert into program_versions(program_id, version, name, workouts) values (pg_temp.id(20), 1, 'p', '[]');
insert into program_assignments(id, relationship_id, program_id, program_version) values (pg_temp.id(22), pg_temp.id(12), pg_temp.id(20), 1), (pg_temp.id(23), pg_temp.id(13), pg_temp.id(20), 1);
create function pg_temp.book(n int, p_rel int, p_at timestamptz) returns void language sql as $$
  insert into calendar_workouts(id, relationship_id, assignment_id, workout_key, scheduled_at, time_zone) values (pg_temp.id(n), pg_temp.id(p_rel), pg_temp.id(p_rel + 10), 'a', p_at, 'Asia/Jerusalem') $$;
create function pg_temp.mails(n int, p_kind text) returns int language sql as $$ select count(*)::int from auth.email_outbox where user_id = pg_temp.id(n) and kind = p_kind $$;
create function pg_temp.latest(n int, p_kind text) returns uuid language sql as $$
  select o.id from auth.email_outbox o join or_private.mail_items m on m.mail_id = o.id where o.user_id = pg_temp.id(n) and o.kind = p_kind order by m.created_at desc limit 1 $$;
create function pg_temp.settle(p_as_of timestamptz) returns void language sql as $$ update or_private.workout_changes set first_at = p_as_of - interval '7 minutes', last_at = p_as_of - interval '6 minutes' $$;

grant execute on function pg_temp.actor(int), pg_temp.id(int), pg_temp.at(int, time) to authenticated, or_identity;
grant select on k to authenticated, or_identity;
select ok(not has_function_privilege('authenticated', 'auth.stage_reminders(integer,timestamptz)', 'execute') and not has_function_privilege('anon', 'auth.set_reminders(uuid,boolean)', 'execute')
  and not has_function_privilege('authenticated', 'auth.set_reminders(uuid,boolean)', 'execute') and not has_function_privilege('authenticated', 'auth.reminder_content(uuid,timestamptz)', 'execute')
  and not has_function_privilege('or_identity', 'or_private.save_reminder_settings(integer,text,boolean,boolean,boolean)', 'execute'), 'every role has only its own functions');
select ok(not has_table_privilege('authenticated', 'or_private.reminder_choices', 'select') and not has_table_privilege('authenticated', 'or_private.mail_items', 'select'), 'nobody reads the tables');

-- Settings
set local role authenticated;
select pg_temp.actor(1);
select is(or_private.my_reminder_settings(), '{"workout_lead":"day","workout_leads":["P1D"],"workout_changes":true,"followup":true,"measurements":true,"revision":0}'::jsonb, 'a day before, and everything on, until the coach chooses');
select is(or_private.save_reminder_settings(0, 'day', true, true, false)->>'revision', '1', 'a choice is saved');
select is(or_private.save_reminder_settings(0, 'day', true, true, false)->>'revision', '1', 'the same choice twice is one choice');
select throws_ok($$select or_private.save_reminder_settings(0, 'off', true, true, false)$$, '40001', 'stale_revision', 'an old screen does not overwrite');
select throws_ok($$select or_private.save_reminder_settings(1, 'week', true, true, true)$$, '22023', 'invalid_reminders', 'an unknown choice is refused');
select pg_temp.actor(2);
select throws_ok($$select or_private.my_reminder_settings()$$, '42501', 'coach_required', 'a trainee does not see the settings');
select throws_ok($$select or_private.save_reminder_settings(1, 'off', true, true, true)$$, '42501', 'coach_required', 'and does not change them');
reset role;

-- A day before
select pg_temp.actor(1);
select pg_temp.book(31, 12, pg_temp.at(1, '18:00'));
select pg_temp.actor(null);
set local role or_identity;
select auth.stage_reminders(1000, pg_temp.at(0, '08:30'));
reset role;
select is(pg_temp.mails(2, 'reminder'), 0, 'nothing before nine in the morning');
select auth.stage_reminders(1000, pg_temp.at(0, '23:00'));
select is(pg_temp.mails(2, 'reminder'), 0, 'nothing at night');
select auth.stage_reminders(1000, pg_temp.at(0, '10:00'));
select is(pg_temp.mails(2, 'reminder'), 1, 'one reminder on the day before');
select auth.stage_reminders(1000, pg_temp.at(0, '10:05'));
select auth.stage_reminders(1000, pg_temp.at(1, '10:05'));
select is(pg_temp.mails(2, 'reminder'), 1, 'never a second one for the same time');
select is((select subject || body_text from auth.email_outbox where user_id = pg_temp.id(2) and kind = 'reminder'), '', 'nothing about the workout is stored in the queue in advance');
select is(auth.reminder_content(pg_temp.latest(2, 'reminder'), pg_temp.at(0, '10:01')) #>> '{items,0,id}', pg_temp.id(31)::text, 'the message is about this workout');
select is((select array_agg(x order by x) from jsonb_object_keys(auth.reminder_content(pg_temp.latest(2, 'reminder'), pg_temp.at(0, '10:01')) #> '{items,0}') x), array['at','id','kind','self'], 'and holds a time and an address, nothing else');

-- Checked again just before it leaves
savepoint standing;
update calendar_workouts set state = 'cancelled', revision = revision + 1 where id = pg_temp.id(31);
select is(auth.reminder_content(pg_temp.latest(2, 'reminder'), pg_temp.at(0, '10:01')), null, 'a cancelled workout is not announced');
rollback to standing;
update calendar_workouts set scheduled_at = scheduled_at + interval '1 hour', revision = revision + 1 where id = pg_temp.id(31);
select is(auth.reminder_content(pg_temp.latest(2, 'reminder'), pg_temp.at(0, '10:01')), null, 'nor one that moved');
rollback to standing;
select is(auth.set_reminders(pg_temp.id(2), false), true, 'the link turns reminders off');
select is(auth.reminder_content(pg_temp.latest(2, 'reminder'), pg_temp.at(0, '10:01')), null, 'also for a message that already waits');
select is(auth.set_reminders(pg_temp.id(1), false), false, 'the link is for trainees only');
rollback to standing;
update memberships set status = 'cancelled' where relationship_id = pg_temp.id(12);
update coach_trainees set active = false, closed_at = now() where id = pg_temp.id(12);
select is(auth.reminder_content(pg_temp.latest(2, 'reminder'), pg_temp.at(0, '10:01')), null, 'nothing after the service ended');
rollback to standing;
insert into auth.email_outbox(idempotency_key, kind, recipient_email, subject, body_text, status, delivery_status, delivery_updated_at) values ('sup-1', 'invite', 'MAIL-2@example.invalid', 's', 'b', 'sent', 'bounced', now());
select is(auth.reminder_content(pg_temp.latest(2, 'reminder'), pg_temp.at(0, '10:01')), null, 'nothing to an address that bounced');
insert into auth.email_outbox(idempotency_key, kind, recipient_email, subject, body_text, status, delivery_status, delivery_updated_at) values ('sup-2', 'invite', 'mail-2@example.invalid', 's', 'b', 'sent', 'delivered', now() + interval '1 minute');
select isnt(auth.reminder_content(pg_temp.latest(2, 'reminder'), pg_temp.at(0, '10:01')), null, 'until a later message arrives there');
update auth.email_outbox set delivery_status = 'complained' where idempotency_key = 'sup-1';
select is(auth.reminder_content(pg_temp.latest(2, 'reminder'), pg_temp.at(0, '10:01')), null, 'and never after a complaint');
rollback to standing;

-- The trainee's own choice in the account
set local role authenticated;
select pg_temp.actor(3);
select is(or_private.my_reminders(), true, 'on until chosen otherwise');
select is(or_private.my_reminders(false), false, 'turned off');
reset role;
select pg_temp.actor(1);
select pg_temp.book(32, 13, pg_temp.at(1, '18:00'));
select pg_temp.actor(null);
select auth.stage_reminders(1000, pg_temp.at(0, '11:00'));
select is(pg_temp.mails(3, 'reminder'), 0, 'whoever turned reminders off gets none');
rollback to standing;

-- Changes by the coach
select pg_temp.actor(1);
select pg_temp.book(33, 12, pg_temp.at(5, '10:00'));
select pg_temp.book(34, 12, pg_temp.at(6, '10:00'));
select pg_temp.settle(pg_temp.at(0, '12:00'));
select auth.stage_workout_changes(1000, pg_temp.at(0, '12:00'));
select is(pg_temp.mails(2, 'workout_change'), 0, 'a new workout is not a change');
update calendar_workouts set scheduled_at = scheduled_at + interval '1 day', revision = revision + 1 where id in (pg_temp.id(33), pg_temp.id(34));
update or_private.workout_changes set last_at = pg_temp.at(0, '12:00') - interval '2 minutes';
select auth.stage_workout_changes(1000, pg_temp.at(0, '12:00'));
select is(pg_temp.mails(2, 'workout_change'), 0, 'not while it can still be undone');
select pg_temp.settle(pg_temp.at(0, '23:30'));
select auth.stage_workout_changes(1000, pg_temp.at(0, '23:30'));
select is(pg_temp.mails(2, 'workout_change'), 0, 'not at night');
savepoint moved;
select pg_temp.settle(pg_temp.at(1, '08:01'));
select auth.stage_workout_changes(1000, pg_temp.at(1, '08:01'));
select auth.stage_workout_changes(1000, pg_temp.at(1, '08:02'));
select is(pg_temp.mails(2, 'workout_change'), 1, 'one message for a series, in the morning');
select is(jsonb_array_length(auth.reminder_content(pg_temp.latest(2, 'workout_change'), pg_temp.at(1, '08:03'))->'items'), 2, 'with both workouts');
select is(auth.reminder_content(pg_temp.latest(2, 'workout_change'), pg_temp.at(1, '08:03')) #>> '{items,0,kind}', 'moved', 'that moved');
select is((auth.reminder_content(pg_temp.latest(2, 'workout_change'), pg_temp.at(1, '08:03')) #>> '{items,0,was}')::timestamptz, pg_temp.at(5, '10:00'), 'from the time she knew');
update calendar_workouts set scheduled_at = pg_temp.at(5, '10:00'), revision = revision + 1 where id = pg_temp.id(33);
select is(jsonb_array_length(auth.reminder_content(pg_temp.latest(2, 'workout_change'), pg_temp.at(1, '08:03'))->'items'), 1, 'one that went back in the meantime is left out');
rollback to moved;
update calendar_workouts set scheduled_at = scheduled_at - interval '1 day', revision = revision + 1 where id in (pg_temp.id(33), pg_temp.id(34));
select pg_temp.settle(pg_temp.at(0, '12:30'));
select auth.stage_workout_changes(1000, pg_temp.at(0, '12:30'));
select is(pg_temp.mails(2, 'workout_change'), 0, 'an undone move is never told');
select is((select count(*)::int from or_private.workout_changes), 0, 'and leaves no trace');
update calendar_workouts set state = 'cancelled', revision = revision + 1 where id = pg_temp.id(33);
select pg_temp.settle(pg_temp.at(0, '12:40'));
select auth.set_reminders(pg_temp.id(2), false);
select auth.stage_workout_changes(1000, pg_temp.at(0, '12:40'));
select is(auth.reminder_content(pg_temp.latest(2, 'workout_change'), pg_temp.at(0, '12:41')) #>> '{items,0,kind}', 'cancelled', 'a cancelled workout is told, also without reminders');
rollback to moved;
-- By the trainee
select pg_temp.actor(2);
update calendar_workouts set scheduled_at = scheduled_at + interval '1 hour', revision = revision + 1 where id = pg_temp.id(34);
select is((select count(*)::int from or_private.workout_changes where workout_id = pg_temp.id(34)), 0, 'her own change is no news to her');
select pg_temp.actor(1);
rollback to standing;
-- Booked and cancelled at once; a past workout
select pg_temp.actor(1);
select pg_temp.book(35, 12, pg_temp.at(5, '10:00'));
update calendar_workouts set state = 'cancelled', revision = revision + 1 where id = pg_temp.id(35);
select pg_temp.settle(pg_temp.at(0, '12:00'));
select auth.stage_workout_changes(1000, pg_temp.at(0, '12:00'));
select is(pg_temp.mails(2, 'workout_change'), 0, 'a booking that was taken back at once is not told');
update calendar_workouts set scheduled_at = pg_temp.at(1, '20:00'), revision = revision + 1 where id = pg_temp.id(31);
select pg_temp.settle(pg_temp.at(0, '12:00'));
select auth.stage_workout_changes(1000, pg_temp.at(0, '12:00'));
select auth.stage_reminders(1000, pg_temp.at(0, '12:00'));
select is(pg_temp.mails(2, 'workout_change') || '/' || pg_temp.mails(2, 'reminder'), '1/1', 'a move on the day before is told once, without a second reminder for the new time');
rollback to standing;

-- Three hours before, and several things on one day
update or_private.reminder_settings set workout_leads = '{PT3H}', measurements = true;
select pg_temp.book(36, 13, pg_temp.at(0, '18:00'));
select auth.stage_reminders(1000, pg_temp.at(0, '10:00'));
select is(pg_temp.mails(3, 'reminder'), 0, 'measurements wait for the reminder that is still to come today');
select auth.stage_reminders(1000, pg_temp.at(0, '15:01'));
select auth.stage_reminders(1000, pg_temp.at(0, '15:06'));
select is(pg_temp.mails(3, 'reminder'), 1, 'one message, three hours before');
select is((select string_agg(x->>'kind', ',') from jsonb_array_elements(auth.reminder_content(pg_temp.latest(3, 'reminder'), pg_temp.at(0, '15:02'))->'items') x), 'workout,circumferences,photos,weight', 'with everything that waits');
select pg_temp.book(37, 13, pg_temp.at(1, '07:00'));
select is(or_private.reminder_time(pg_temp.at(1, '07:00'), 'PT3H'), pg_temp.at(0, '20:00'), 'before an early workout it comes the evening before');
select auth.stage_reminders(1000, pg_temp.at(0, '20:01'));
select is(pg_temp.mails(3, 'reminder'), 2, 'which is a message of its own');
select auth.stage_reminders(1000, pg_temp.at(1, '10:00'));
select is(pg_temp.mails(3, 'reminder'), 2, 'the same measurement is not mentioned again the next day');
insert into progress_metrics(relationship_id, measured_on, weight_kg, circumferences_cm) values (pg_temp.id(13), or_private.today(), 60, '{"waist":70}');
select is((select string_agg(x->>'kind', ',') from jsonb_array_elements(coalesce(auth.reminder_content((select mail_id from or_private.mail_items where trainee_id = pg_temp.id(3) and kind = 'weight'), pg_temp.at(0, '15:02'))->'items', '[]')) x),
  'workout,photos', 'what was measured in the meantime is left out');
update or_private.reminder_settings set workout_leads = '{}', measurements = false;
select is(auth.reminder_content(pg_temp.latest(3, 'reminder'), pg_temp.at(0, '20:02')), null, 'the coach''s switch also holds for a waiting message');
rollback to standing;

-- At night only what touches a workout that begins by two hours after the quiet hours (08:00 + 2)
create function pg_temp.night(p_as_of timestamptz) returns text language plpgsql as $$ begin
  perform pg_temp.settle(p_as_of); perform auth.stage_workout_changes(1000, p_as_of); perform auth.stage_workout_changes(1000, p_as_of + interval '1 minute');
  return pg_temp.mails(2, 'workout_change') || ' ' || coalesce(jsonb_array_length(auth.reminder_content(pg_temp.latest(2, 'workout_change'), p_as_of + interval '2 minutes')->'items'), 0); end $$;
create function pg_temp.move(n int, p_to timestamptz) returns void language sql as $$ update calendar_workouts set scheduled_at = p_to, revision = revision + 1 where id = pg_temp.id(n) $$;
create function pg_temp.cancel(n int) returns void language sql as $$ update calendar_workouts set state = 'cancelled', revision = revision + 1 where id = pg_temp.id(n) $$;
select is(or_private.quiet_until(pg_temp.at(0, '23:30')), pg_temp.at(1, '08:00'), 'in the evening the night ends tomorrow');
select is(or_private.quiet_until(pg_temp.at(1, '05:00')), pg_temp.at(1, '08:00'), 'after midnight it ends today');
select pg_temp.actor(1);
select pg_temp.book(41, 12, pg_temp.at(1, '10:00')), pg_temp.book(42, 12, pg_temp.at(1, '10:01')), pg_temp.book(43, 12, pg_temp.at(8, '09:00')), pg_temp.book(44, 12, pg_temp.at(15, '09:00'));
select pg_temp.book(45, 13, pg_temp.at(1, '10:01')), pg_temp.book(46, 12, pg_temp.at(0, '23:20'));
delete from or_private.workout_changes;
savepoint night;
select pg_temp.move(41, pg_temp.at(9, '18:00'));
update or_private.workout_changes set last_at = pg_temp.at(0, '23:30') - interval '4 minutes';
select auth.stage_workout_changes(1000, pg_temp.at(0, '23:30'));
select is(pg_temp.mails(2, 'workout_change'), 0, 'an urgent change also waits for the five minutes');
select is(pg_temp.night(pg_temp.at(0, '23:30')), '1 1', 'old time exactly at the edge: told at night, once');
rollback to night;
select pg_temp.move(42, pg_temp.at(9, '18:00'));
select is(pg_temp.night(pg_temp.at(0, '23:30')), '0 0', 'old time one minute later: waits');
select is(pg_temp.night(pg_temp.at(1, '07:58')), '0 0', 'until the night is over');
select is(pg_temp.night(pg_temp.at(1, '08:00')), '1 1', 'and is told in the morning');
rollback to night;
select pg_temp.move(43, pg_temp.at(1, '10:00'));
select is(pg_temp.night(pg_temp.at(1, '05:00')), '1 1', 'new time at the edge: told at night');
rollback to night;
select pg_temp.move(43, pg_temp.at(1, '10:01'));
select is(pg_temp.night(pg_temp.at(1, '05:00')), '0 0', 'new time one minute later: waits');
rollback to night;
select pg_temp.cancel(41);
select is(pg_temp.night(pg_temp.at(1, '05:00')), '1 1', 'a cancelled early workout is told at night');
rollback to night;
select pg_temp.cancel(42);
select is(pg_temp.night(pg_temp.at(1, '05:00')), '0 0', 'a cancelled later one waits');
rollback to night;
select pg_temp.cancel(41), pg_temp.cancel(43), pg_temp.cancel(44), pg_temp.cancel(45);
select is(pg_temp.night(pg_temp.at(0, '23:30')), '1 3', 'a series with one early workout is one message, with all of it');
select is(pg_temp.mails(3, 'workout_change'), 0, 'another trainee''s later workout still waits');
select is(pg_temp.night(pg_temp.at(1, '08:00')), '1 3', 'the series is not told again in the morning');
select is(pg_temp.mails(3, 'workout_change'), 1, 'when the other trainee hears');
rollback to night;
select pg_temp.move(42, pg_temp.at(2, '10:01')), pg_temp.move(43, pg_temp.at(9, '09:00')), pg_temp.move(44, pg_temp.at(16, '09:00'));
select is(pg_temp.night(pg_temp.at(0, '23:30')), '0 0', 'a series without an early workout waits');
select is(pg_temp.night(pg_temp.at(1, '08:00')), '1 3', 'and is one message in the morning');
rollback to night;
select pg_temp.move(41, pg_temp.at(9, '18:00')), pg_temp.cancel(44);
select is(pg_temp.night(pg_temp.at(0, '23:30')), '1 2', 'different changes, one of them early: one message');
rollback to night;
select pg_temp.move(41, pg_temp.at(9, '18:00')), pg_temp.cancel(44);
select pg_temp.move(41, pg_temp.at(1, '10:00'));
select is(pg_temp.night(pg_temp.at(0, '23:30')), '0 0', 'with the early one undone, the rest waits');
rollback to night;
select pg_temp.move(41, pg_temp.at(9, '18:00'));
update or_private.workout_changes set was_timed = false;
select is(pg_temp.night(pg_temp.at(0, '23:30')), '0 0', 'a workout without a clock time is not early');
rollback to night;
select pg_temp.move(46, pg_temp.at(9, '18:00'));
select is(pg_temp.night(pg_temp.at(0, '23:30')), '1 1', 'a start that passed during the five minutes still counts');
rollback to night;
-- The same edge when a waiting message is taken for sending. The night here is around the present moment.
update auth.email_outbox set next_attempt_at = now() + interval '1 day' where status in ('queued','failed');
insert into business_setting_versions(id, category, version, state, settings, effective_from, change_reason, published_at)
  select gen_random_uuid(), 'notifications', coalesce(max(version), 0) + 1, 'published', jsonb_build_object('quiet_hours', jsonb_build_object(
    'start', to_char(timezone('Asia/Jerusalem', now()) - interval '1 hour', 'HH24:MI'), 'end', to_char(timezone('Asia/Jerusalem', now()) + interval '3 hours', 'HH24:MI'))), now(), 'test', now()
  from business_setting_versions where category = 'notifications';
select ok(or_private.measurement_quiet(now()), 'it is night');
create function pg_temp.wait(n int, p_was timestamptz) returns void language plpgsql as $$ declare v uuid := gen_random_uuid(); begin
  insert into auth.email_outbox(id, idempotency_key, kind, recipient_email, user_id, subject, body_text) values (v, 'n' || n, 'workout_change', 'mail-2@example.invalid', pg_temp.id(2), '', '');
  insert into or_private.mail_items(trainee_id, item_key, mail_id, relationship_id, kind, subject_id, was_state, was_at, was_timed) values (pg_temp.id(2), 'n' || n, v, pg_temp.id(12), 'change', pg_temp.id(n), 'planned', p_was, true); end $$;
select pg_temp.wait(43, date_trunc('minute', now()) + interval '5 hours'), pg_temp.wait(44, date_trunc('minute', now()) + interval '5 hours 1 minute');
select is((select string_agg(idempotency_key, ',') from auth.claim_mail(100, null)), 'n43', 'at night only the message about the early workout leaves');
rollback to standing;

-- Sending: the old function leaves the new kinds alone, and only one worker gets a message
update auth.email_outbox set next_attempt_at = now() + interval '1 day' where status in ('queued','failed') and user_id is distinct from pg_temp.id(2);
select is((select count(*)::int from auth.claim_email_batch(100, null) where kind in ('reminder','workout_change')), 0, 'the previous version never sends an empty message');
select is((select count(*)::int from auth.claim_mail(100, null) where user_id = pg_temp.id(2)), case when or_private.measurement_quiet(now()) then 0 else 1 end, 'the new one takes it, by day only');
select is((select count(*)::int from auth.claim_mail(100, null) where user_id = pg_temp.id(2)), 0, 'and not twice');
select * from finish();
rollback;
