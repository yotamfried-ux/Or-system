-- B01 settings, B02 booking policy, B03 versioning/snapshot, B04 restrictions.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
select plan(65);

insert into auth.users(id,email,email_confirmed_at) values
 ('81000000-0000-4000-8000-000000000001','owner@example.test',now()),
 ('81000000-0000-4000-8000-000000000002','coach2@example.test',now()),
 ('81000000-0000-4000-8000-000000000003','personal@example.test',now()),
 ('81000000-0000-4000-8000-000000000004','group1@example.test',now()),
 ('81000000-0000-4000-8000-000000000005','group2@example.test',now());
update public.profiles set role='coach' where id in ('81000000-0000-4000-8000-000000000001','81000000-0000-4000-8000-000000000002');
insert into auth.sessions(id,user_id) values
 ('82000000-0000-4000-8000-000000000001','81000000-0000-4000-8000-000000000001'),
 ('82000000-0000-4000-8000-000000000002','81000000-0000-4000-8000-000000000002'),
 ('82000000-0000-4000-8000-000000000003','81000000-0000-4000-8000-000000000003'),
 ('82000000-0000-4000-8000-000000000004','81000000-0000-4000-8000-000000000004'),
 ('82000000-0000-4000-8000-000000000005','81000000-0000-4000-8000-000000000005');
insert into or_private.owner_grants(profile_id) values ('81000000-0000-4000-8000-000000000001');
insert into public.coach_trainees(id,coach_id,trainee_id) values
 ('83000000-0000-4000-8000-000000000003','81000000-0000-4000-8000-000000000001','81000000-0000-4000-8000-000000000003'),
 ('83000000-0000-4000-8000-000000000004','81000000-0000-4000-8000-000000000001','81000000-0000-4000-8000-000000000004'),
 ('83000000-0000-4000-8000-000000000005','81000000-0000-4000-8000-000000000001','81000000-0000-4000-8000-000000000005');
insert into public.memberships(relationship_id,tier,starts_on,ends_on,initial_months) values
 ('83000000-0000-4000-8000-000000000003','personal',or_private.today()-1,or_private.today()+90,3),
 ('83000000-0000-4000-8000-000000000004','group',or_private.today()-1,or_private.today()+90,3),
 ('83000000-0000-4000-8000-000000000005','group',or_private.today()-1,or_private.today()+90,3);

create function pg_temp.actor(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims',jsonb_build_object('sub',p_user,'session_id',
    '82000000-0000-4000-8000-0000000000'||right(p_user,2))::text,true);
$$;
grant execute on function pg_temp.actor(text) to authenticated;
create temp table ids(k text primary key, id uuid, rev bigint);
grant all on ids to authenticated;
create function pg_temp.local_day(p_offset integer) returns text language sql as $$
  select (timezone('Asia/Jerusalem',now())::date + p_offset)::text $$;
grant execute on function pg_temp.local_day(integer) to authenticated;

-- The owner's preview is global. Measure the fixture's increment on populated databases.
create temp table prior_business as select
 (select count(*)::int from public.calendar_workouts where state='planned' and scheduled_at>=now()) as future,
 (select count(*) from or_private.audit_events where action in ('business_setting_published','booking_restricted','booking_restriction_lifted')) as audited;
grant select on prior_business to authenticated;
set local role authenticated;
do $$ begin
  perform pg_temp.actor('81000000-0000-4000-8000-000000000001');
  perform save_exercise_v1('84000000-0000-4000-8000-000000000001','Squat','legs','{}','','');
  perform publish_program_v1('84000000-0000-4000-8000-000000000002','Program',0,
    '[{"key":"A","name":"A","classification":"full_body","groups":[{"type":"regular","exercises":[{"exercise_id":"84000000-0000-4000-8000-000000000001","sets":[{"reps":8,"rest_seconds":60}]}]}]}]');
  perform assign_program_v1('85000000-0000-4000-8000-000000000003','83000000-0000-4000-8000-000000000003','84000000-0000-4000-8000-000000000002',1);
  perform assign_program_v1('85000000-0000-4000-8000-000000000004','83000000-0000-4000-8000-000000000004','84000000-0000-4000-8000-000000000002',1);
  perform assign_program_v1('85000000-0000-4000-8000-000000000005','83000000-0000-4000-8000-000000000005','84000000-0000-4000-8000-000000000002',1);
end $$;

-- ---------------------------------------------------------------- B01/B03
do $$ begin perform pg_temp.actor('81000000-0000-4000-8000-000000000002'); end $$;
select throws_ok($$select or_private.setting_page('booking',0)$$,'42501','owner_required','non-owner cannot read policy history');
select throws_ok($$select save_business_setting_draft_v1(gen_random_uuid(),'profile',null,'{"business_name":"x"}')$$,'42501','owner_required','non-owner coach cannot edit settings');
do $$ begin perform pg_temp.actor('81000000-0000-4000-8000-000000000001'); end $$;
select throws_ok($$select save_business_setting_draft_v1(gen_random_uuid(),'profile',null,'{"business_name":"אור","contact_email":"bad"}')$$,'22023','invalid_settings','invalid contact email rejected');
select throws_ok($$select save_business_setting_draft_v1(gen_random_uuid(),'profile',null,'{"business_name":"אור","tax_id":"1"}')$$,'22023','invalid_settings','unknown setting key rejected');
select throws_ok($$select save_business_setting_draft_v1(gen_random_uuid(),'profile',null,'{"business_name":"אור","time_zone":"Europe/London"}')$$,'22023','invalid_settings','business time zone is fixed to Asia/Jerusalem');
select is((save_business_setting_draft_v1('86000000-0000-4000-8000-000000000001','profile',null,'{"business_name":"אור — אימון אישי","contact_phone":"+972-50-000-0000"}')->'settings'->>'locale'),'he-IL','profile draft normalized with locale');
select throws_ok($$select save_business_setting_draft_v1('86000000-0000-4000-8000-000000000001','profile',5,'{"business_name":"x"}')$$,'40001','stale_revision','stale draft revision conflicts');
select throws_ok($$select publish_business_setting_v1('86000000-0000-4000-8000-000000000001',0,now(),' ')$$,'22023','change_reason_required','publication needs a reason');
select throws_ok($$select publish_business_setting_v1('86000000-0000-4000-8000-000000000001',0,now()-interval '1 day','x')$$,'22023','no_retroactive_publication','no retroactive settings');
select lives_ok($$select publish_business_setting_v1('86000000-0000-4000-8000-000000000001',0,now(),'initial profile')$$,'owner publishes profile');
select throws_ok($$select save_business_setting_draft_v1('86000000-0000-4000-8000-000000000001','profile',1,'{"business_name":"x"}')$$,'55000','published_setting_immutable','published settings are immutable');
do $$ begin perform pg_temp.actor('81000000-0000-4000-8000-000000000003'); end $$;
select is((business_settings_v1('profile')->'current'->'settings'->>'business_name'),'אור — אימון אישי','trainee reads the profile in force (Hebrew preserved)');
select throws_ok($$select business_settings_v1('notifications')$$,'42501','owner_required','trainee cannot read notification settings');
select ok(not (business_settings_v1('profile')->'current' ? 'change_reason'),'trainee does not see internal change reason');

-- ---------------------------------------------------------------- B02
do $$ begin perform pg_temp.actor('81000000-0000-4000-8000-000000000001'); end $$;
select throws_ok($$select save_business_setting_draft_v1(gen_random_uuid(),'booking',null,'{"modes":{"personal":{"capacity":5}}}')$$,'22023','invalid_settings','capacity only applies to group mode');
select throws_ok($$select save_business_setting_draft_v1(gen_random_uuid(),'booking',null,'{"exception_dates":["2027-02-30"]}')$$,'22023','invalid_settings','invalid exception date rejected');
select throws_ok($$select save_business_setting_draft_v1(gen_random_uuid(),'booking',null,'{"modes":{"personal":{"min_lead_minutes":1.5}}}')$$,'22023','invalid_settings','fractional minutes rejected');

-- reservation created before any policy keeps "no policy"
insert into ids select 'w_old', (schedule_workout_v1('87000000-0000-4000-8000-000000000001','85000000-0000-4000-8000-000000000003','A',now()+interval '3 days','Asia/Jerusalem')).id, 0;
select is((select booking_policy_version_id from calendar_workouts where id='87000000-0000-4000-8000-000000000001'),null,'pre-policy reservation has no snapshot');

select lives_ok(format($f$select save_business_setting_draft_v1('86000000-0000-4000-8000-000000000002','booking',null,
  '{"modes":{"personal":{"min_lead_minutes":60,"reschedule_notice_minutes":2880,"cancel_notice_minutes":1440,"horizon_days":30},"group":{"capacity":1}},"exception_dates":["%s"]}')$f$, pg_temp.local_day(5)),'booking policy draft');
select is((preview_business_setting_v1('86000000-0000-4000-8000-000000000002')->>'future_reservations_created_before')::int,(select future+1 from prior_business),'preview shows affected future reservations');
select throws_ok($$select or_private.setting_page('booking',-1)$$,'22023','invalid_settings','negative page rejected');
select is(or_private.setting_page('booking',10000000)#>>'{versions,0,id}','86000000-0000-4000-8000-000000000002','draft reachable outside history page');
select is(jsonb_array_length(or_private.setting_page('booking',10000000)->'history'),0,'out of range page empty');
select ok(not (or_private.setting_page('booking',0)#>'{history,0}' ? 'published_by'),'history omits publisher identity');
select lives_ok($$select publish_business_setting_v1('86000000-0000-4000-8000-000000000002',0,now(),'booking rules v1')$$,'owner publishes booking policy');

insert into ids select 'w_new', (schedule_workout_v1('87000000-0000-4000-8000-000000000002','85000000-0000-4000-8000-000000000003','A',now()+interval '36 hours','Asia/Jerusalem')).id, 0;
select is((select booking_policy_version_id from calendar_workouts where id='87000000-0000-4000-8000-000000000002'),'86000000-0000-4000-8000-000000000002'::uuid,'new reservation snapshots the policy in force');
select lives_ok(format($f$select schedule_workout_v1(gen_random_uuid(),'85000000-0000-4000-8000-000000000003','A',(%L::date + time '10:00') at time zone 'Asia/Jerusalem','Asia/Jerusalem')$f$, pg_temp.local_day(5)),
  'a closed day does not bind the coach');
insert into ids select 'w_far', (schedule_workout_v1('87000000-0000-4000-8000-000000000003','85000000-0000-4000-8000-000000000003','A',now()+interval '10 days','Asia/Jerusalem')).id, 0;

do $$ begin perform pg_temp.actor('81000000-0000-4000-8000-000000000003'); end $$;
select lives_ok($$select move_workout_v1('87000000-0000-4000-8000-000000000001',0,now()+interval '4 days')$$,'old reservation is not governed by the new 48h rule');
select throws_ok($$select move_workout_v1('87000000-0000-4000-8000-000000000002',0,now()+interval '3 days')$$,'PT409','reschedule_window_closed','trainee cannot move inside the reschedule window');
select throws_ok($$select move_workout_v1('87000000-0000-4000-8000-000000000003',0,now()+interval '40 days')$$,'PT409','booking_horizon','trainee cannot move beyond the horizon');
select throws_ok($$select move_workout_v1('87000000-0000-4000-8000-000000000003',0,now()+interval '30 minutes')$$,'PT409','booking_lead_time','trainee cannot move inside the lead time');
select lives_ok($$select move_workout_v1('87000000-0000-4000-8000-000000000003',0,now()+interval '11 days')$$,'eligible trainee move succeeds');
do $$ begin perform pg_temp.actor('81000000-0000-4000-8000-000000000001'); end $$;
select lives_ok($$select move_workout_v1('87000000-0000-4000-8000-000000000002',0,now()+interval '3 days')$$,'coach may still move within the trainee window');

-- ---------------------------------------------------------------- B04
do $$ begin perform pg_temp.actor('81000000-0000-4000-8000-000000000002'); end $$;
select throws_ok($$select restrict_bookings_v1(gen_random_uuid(),'83000000-0000-4000-8000-000000000003',array['schedule'],'repeated no-show')$$,'42501','owner_required','non-owner cannot restrict');
do $$ begin perform pg_temp.actor('81000000-0000-4000-8000-000000000001'); end $$;
select throws_ok($$select restrict_bookings_v1(gen_random_uuid(),'83000000-0000-4000-8000-000000000003',array['delete_account'],'repeated no-show')$$,'22023','invalid_restriction','unknown restriction scope rejected');
select lives_ok($$select restrict_bookings_v1('88000000-0000-4000-8000-000000000001','83000000-0000-4000-8000-000000000003',array['schedule'],'repeated no-show')$$,'owner restricts new bookings for one customer');
select lives_ok($$select restrict_bookings_v1('88000000-0000-4000-8000-000000000001','83000000-0000-4000-8000-000000000003',array['schedule'],'repeated no-show')$$,'restriction replay is idempotent');
select throws_ok($$select schedule_workout_v1(gen_random_uuid(),'85000000-0000-4000-8000-000000000003','A',now()+interval '9 days','Asia/Jerusalem')$$,'PT409','booking_restricted','restricted customer cannot receive a new booking by any command path');
select lives_ok($$select schedule_workout_v1(gen_random_uuid(),'85000000-0000-4000-8000-000000000004','A',now()+interval '6 days','Asia/Jerusalem')$$,'other customers are unaffected');
select lives_ok($$select cancel_workout_v1('87000000-0000-4000-8000-000000000002',1)$$,'existing booking can still be cancelled');
do $$ begin perform pg_temp.actor('81000000-0000-4000-8000-000000000003'); end $$;
select is(jsonb_array_length(booking_restrictions_v1()),1,'customer sees their restriction notice');
select ok(not (booking_restrictions_v1()->0 ? 'reason'),'customer notice excludes the internal reason');
select is((select count(*) from notifications where kind='booking_restricted'),1::bigint,'customer receives one in-app notice');
do $$ begin perform pg_temp.actor('81000000-0000-4000-8000-000000000001'); end $$;
select lives_ok($$select lift_booking_restriction_v1('88000000-0000-4000-8000-000000000001','resolved with customer')$$,'owner lifts the restriction');
select lives_ok($$select schedule_workout_v1(gen_random_uuid(),'85000000-0000-4000-8000-000000000003','A',now()+interval '7 days','Asia/Jerusalem')$$,'lifted restriction permits eligible bookings');

-- group capacity and group-scoped restriction
select lives_ok($$select create_group_session_v1('89000000-0000-4000-8000-000000000001','Group',now()+interval '8 days','Asia/Jerusalem')$$,'group session');
select lives_ok($$select enroll_group_session_v1('89000000-0000-4000-8000-000000000001','85000000-0000-4000-8000-000000000004','A','89000000-0000-4000-8000-000000000011')$$,'first enrolment within capacity');
select throws_ok($$select enroll_group_session_v1('89000000-0000-4000-8000-000000000001','85000000-0000-4000-8000-000000000005','A','89000000-0000-4000-8000-000000000012')$$,'PT409','group_capacity_reached','published capacity is enforced');

-- review follow-ups
do $$ begin perform pg_temp.actor('81000000-0000-4000-8000-000000000001'); end $$;
select lives_ok($$select publish_business_setting_v1('86000000-0000-4000-8000-000000000002',0,now()-interval '30 seconds','booking rules v1')$$,'publish replay with an earlier timestamp is idempotent');
select lives_ok($$select save_business_setting_draft_v1('86000000-0000-4000-8000-000000000009','notifications',null,'{"quiet_hours":{"start":"22:00","end":"07:00"}}')$$,'notifications draft');
select lives_ok($$select save_business_setting_draft_v1('86000000-0000-4000-8000-000000000009','notifications',null,'{"quiet_hours":{"start":"22:00","end":"07:00"}}')$$,'draft create replay is idempotent');
select throws_ok($$select save_business_setting_draft_v1(gen_random_uuid(),'notifications',null,'{"quiet_hours":{"start":"25:00","end":"07:00"}}')$$,'22023','invalid_settings','invalid quiet hours rejected');
select lives_ok(format($f$select create_group_session_v1(gen_random_uuid(),'Closed day',(%L::date + time '10:00') at time zone 'Asia/Jerusalem','Asia/Jerusalem')$f$, pg_temp.local_day(5)),'the coach may run a group on a closed day');
do $$ begin perform pg_temp.actor('81000000-0000-4000-8000-000000000003'); end $$;
select throws_ok(format($f$select move_workout_v1('87000000-0000-4000-8000-000000000001',1,(%L::date + time '18:00') at time zone 'Asia/Jerusalem')$f$, pg_temp.local_day(5)),
  'PT409','booking_date_unavailable','trainee cannot move a legacy reservation onto a current closure');
do $$ begin perform pg_temp.actor('81000000-0000-4000-8000-000000000001'); end $$;
insert into ids select 'w_c1', (schedule_workout_v1('87000000-0000-4000-8000-000000000011','85000000-0000-4000-8000-000000000003','A',now()+interval '12 hours','Asia/Jerusalem')).id, 0;
insert into ids select 'w_c2', (schedule_workout_v1('87000000-0000-4000-8000-000000000012','85000000-0000-4000-8000-000000000003','A',now()+interval '3 days','Asia/Jerusalem')).id, 0;
select lives_ok($$select restrict_bookings_v1('88000000-0000-4000-8000-000000000002','83000000-0000-4000-8000-000000000003',array['schedule','move'],'temporary')$$,'restriction with two scopes');
select lives_ok($$select restrict_bookings_v1('88000000-0000-4000-8000-000000000002','83000000-0000-4000-8000-000000000003',array['move','schedule','move'],'temporary')$$,'replay with reordered/duplicate scopes is idempotent');
select throws_ok($$select restrict_bookings_v1('88000000-0000-4000-8000-000000000002','83000000-0000-4000-8000-000000000003',array['move','schedule'],'temporary',null,now()+interval '1 day')$$,'23505','restriction_request_conflict','replay with a different end conflicts');
do $$ begin perform pg_temp.actor('81000000-0000-4000-8000-000000000003'); end $$;
select throws_ok($$select move_workout_v1('87000000-0000-4000-8000-000000000012',0,now()+interval '4 days')$$,'PT409','booking_restricted','move scope blocks trainee moves');
select throws_ok($$select trainee_cancel_workout_v1('87000000-0000-4000-8000-000000000011',0)$$,'PT409','cancel_window_closed','trainee cannot cancel inside the cancellation window');
select lives_ok($$select trainee_cancel_workout_v1('87000000-0000-4000-8000-000000000012',0)$$,'restriction never blocks cancellation outside the window');
select lives_ok($$select open_workout_v1('87000000-0000-4000-8000-000000000011')$$,'state transition (open) is not blocked by policy');
do $$ begin perform pg_temp.actor('81000000-0000-4000-8000-000000000004'); end $$;
select throws_ok($$select trainee_cancel_workout_v1('87000000-0000-4000-8000-000000000012',1)$$,'PT404','calendar_workout_not_found','another trainee cannot cancel');
do $$ begin perform pg_temp.actor('81000000-0000-4000-8000-000000000001'); end $$;
select lives_ok($$select restrict_bookings_v1('88000000-0000-4000-8000-000000000003','83000000-0000-4000-8000-000000000004',array['schedule'],'expired one',now()-interval '2 days',now()-interval '1 minute')$$,'expired restriction recorded');
select lives_ok($$select schedule_workout_v1(gen_random_uuid(),'85000000-0000-4000-8000-000000000004','A',now()+interval '9 days','Asia/Jerusalem')$$,'expired restriction permits bookings');
reset role;
select is((select count(*) from or_private.audit_events where action in ('business_setting_published','booking_restricted','booking_restriction_lifted')),(select audited+6 from prior_business),'publications and restrictions are audited');
select * from finish();
rollback;
