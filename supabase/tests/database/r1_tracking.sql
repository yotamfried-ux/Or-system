-- Follow-up questionnaires per trainee, sent by hand, and measurements every N days, weeks or months.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
select no_plan();
create temp table k as select or_private.today() as d;
create function pg_temp.id(n int) returns uuid language sql immutable as $$ select ('d2000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.actor(n int) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id(n), 'session_id', pg_temp.id(n), 'role', 'authenticated')::text, true) $$;
create function pg_temp.due(n int, p_kind text) returns text language sql as $$
  select every || unit || ' ' || (due_on - last_on) from or_private.measurement_due(clock_timestamp(), array[pg_temp.id(n)]) where kind = p_kind $$;
grant execute on function pg_temp.id(int), pg_temp.actor(int) to authenticated;
grant select on k to authenticated;
-- 1 coach, 2 basic trainee, 3 premium trainee, 4 another coach, 5 trainee without a plan
insert into auth.users(id, email) select pg_temp.id(n), 'track-' || n || '@example.invalid' from generate_series(1,5) n;
insert into auth.sessions(id, user_id) select pg_temp.id(n), pg_temp.id(n) from generate_series(1,5) n;
update profiles set role = 'coach' where id in (pg_temp.id(1), pg_temp.id(4));
insert into coach_trainees(id, coach_id, trainee_id) select pg_temp.id(10 + n), pg_temp.id(1), pg_temp.id(n) from unnest(array[2,3,5]) n;
insert into memberships(relationship_id, tier, starts_on, ends_on, initial_months) select pg_temp.id(n), t, d - 40, d + 90, 3 from k, (values (12,'basic'),(13,'premium')) v(n,t);
insert into progress_metrics(relationship_id, measured_on, weight_kg, circumferences_cm) select pg_temp.id(12), d - 20, 60, '{"waist":70}' from k;

-- Follow-up
set local role authenticated;
select pg_temp.actor(1);
select lives_ok($$select or_private.set_followup_rhythm((select d - 1 from k), '08:00', 'monthly', true)$$, 'one schedule for everyone');
select lives_ok($$select or_private.set_followup_personal(pg_temp.id(12), (select d from k), '00:00', 'weekly', true)$$, 'the coach chooses weekly for a plan that has none');
select pg_temp.actor(4);
select throws_ok($$select or_private.set_followup_personal(pg_temp.id(12), (select d from k), '08:00', 'weekly', true)$$, '42501', 'relationship_unavailable', 'another coach cannot');
select throws_ok($$select or_private.send_followup_now(pg_temp.id(12))$$, '42501', 'relationship_unavailable', 'nor send');
select throws_ok($$select or_private.clear_followup_personal(pg_temp.id(12))$$, '42501', 'relationship_unavailable', 'nor clear');
select pg_temp.actor(2);
select throws_ok($$select or_private.send_followup_now(pg_temp.id(12))$$, '42501', 'relationship_unavailable', 'nor the trainee');
reset role;
update checkin_schedules set effective_at = now() - interval '2 days' where coach_id = pg_temp.id(1);
savepoint weekly;
select or_private.run_engagement_jobs(now());
select ok(exists (select from checkins where relationship_id = pg_temp.id(12) and scheduled_date - period_start = 7), 'the weekly questionnaire is really made');
set local role authenticated;
select pg_temp.actor(2);
select ok(exists (select from checkins where relationship_id = pg_temp.id(12) and scheduled_date - period_start = 7), 'and the trainee sees it');
reset role;
rollback to weekly;
-- By hand
set local role authenticated;
select pg_temp.actor(1);
select isnt(or_private.send_followup_now(pg_temp.id(13)), null, 'a questionnaire is sent now');
select is((select count(distinct x)::int from (select or_private.send_followup_now(pg_temp.id(13)) x from generate_series(1,2)) y), 1, 'a double press is one questionnaire');
select throws_ok($$select or_private.send_followup_now(pg_temp.id(15))$$, 'PT409', 'followup_needs_membership', 'nothing without a plan');
reset role;
select is((select count(*)::int from notifications where recipient_id = pg_temp.id(3) and kind = 'checkin_due'), 1, 'and one notice');
update checkins set requested_at = now() - interval '1 hour' where relationship_id = pg_temp.id(13);
set local role authenticated;
select throws_ok($$select or_private.send_followup_now(pg_temp.id(13))$$, 'PT409', 'followup_already_waiting', 'one that waits is not sent again');
select lives_ok($$select or_private.clear_followup_personal(pg_temp.id(12))$$, 'back to the schedule of everyone');
reset role;
select is((select count(*)::int from checkin_schedules where relationship_id = pg_temp.id(12)), 0, 'no personal schedule is left');
select ok(not or_private.weekly_allowed(pg_temp.id(12)), 'and weekly belongs to PREMIUM again');
delete from checkin_schedules where coach_id = pg_temp.id(1) and tier = 'basic';
set local role authenticated;
select isnt(or_private.send_followup_now(pg_temp.id(12)), null, 'sending works also when no schedule was ever saved');
reset role;

-- Measurements
-- A saved choice holds from the moment it is saved, and this file is one transaction: hence clock_timestamp().
select is(pg_temp.due(12, 'weight') || '|' || pg_temp.due(12, 'circumferences'), '7day 7|30day 30', 'the beginning values');
select is((select every || unit from or_private.measurement_due(clock_timestamp(), array[pg_temp.id(12)]) where kind = 'photos'), '1month', 'photos once a month');
insert into or_private.measurement_cadence(relationship_id, revision, weight_days, actor) values (pg_temp.id(12), 1, 10, pg_temp.id(1));
select is(pg_temp.due(12, 'weight'), '10day 10', 'an older personal choice still holds');
set local role authenticated;
select is(or_private.rhythm_version(null, 0, '{"weight":{"every":2,"unit":"week"},"photos":{"unit":"off"}}')->>'revision', '1', 'a default is saved');
select throws_ok($$select or_private.rhythm_version(null, 0, '{}')$$, '40001', 'stale_revision', 'an old screen does not overwrite');
select throws_ok($$select or_private.rhythm_version(null, 1, '{"weight":{"every":0,"unit":"week"}}')$$, '22023', 'invalid_rhythm', 'zero is refused');
select throws_ok($$select or_private.rhythm_version(null, 1, '{"weight":{"every":"x","unit":"day"}}')$$, '22023', 'invalid_rhythm', 'text is refused');
select throws_ok($$select or_private.rhythm_version(null, 1, '{"steps":{"every":1,"unit":"day"}}')$$, '22023', 'invalid_rhythm', 'an unknown kind is refused');
select throws_ok($$select or_private.rhythm_version(null, 1, '{"weight":{"unit":"day"}}')$$, '22023', 'invalid_rhythm', 'a number is needed');
select is(or_private.rhythm_version(pg_temp.id(12), 0, '{"circumferences":{"every":3,"unit":"month"}}') #>> '{general,weight,every}', '2', 'the default is what the trainee would get');
select pg_temp.actor(4);
select throws_ok($$select or_private.rhythm_version(pg_temp.id(12))$$, '42501', 'relationship_unavailable', 'another coach cannot read it');
select pg_temp.actor(2);
select throws_ok($$select or_private.rhythm_version(null)$$, '42501', 'coach_required', 'nor a trainee the default');
select is(jsonb_array_length(or_private.my_tracking(pg_temp.id(12))), 2, 'a kind that is off is not in the trainee''s list');
select is((select string_agg(x->>'kind', ',') from jsonb_array_elements(or_private.my_measurements(pg_temp.id(12))) x), 'weight,circumferences', 'the previous version of the application keeps working');
select pg_temp.actor(3);
select throws_ok($$select or_private.my_tracking(pg_temp.id(12))$$, '42501', 'relationship_unavailable', 'nobody reads the list of somebody else');
reset role;
select is(pg_temp.due(12, 'weight'), '2week 14', 'the newer personal choice replaces the older one, and the rest follows the default');
select is((select due_on from or_private.measurement_due(clock_timestamp(), array[pg_temp.id(12)]) where kind = 'circumferences'), (select (d - 20 + interval '3 months')::date from k), 'months are calendar months');
select ok(not exists (select from or_private.measurement_due(clock_timestamp(), array[pg_temp.id(12)]) where kind = 'photos'), 'no photo reminder when it is off');
select * from finish();
rollback;
