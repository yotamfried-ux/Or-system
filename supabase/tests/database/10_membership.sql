begin;

create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to authenticated, service_role;
grant execute on all functions in schema extensions to authenticated, service_role;
set local search_path = public, extensions;
select plan(60);

select has_table('public','onboarding','onboarding has its own scoped records');
select has_table('public','memberships','membership data is versioned by enrollment');
select has_table('public','membership_events','membership changes have a durable event ledger');
select has_table('public','content_versions','reviewed health and terms content is versioned');
select has_table('public','health_declarations','health answers are privately scoped');
select has_table('public','medical_clearances','medical evidence has its own lifecycle');
select has_table('public','consents','terms acceptance is privately scoped');

insert into auth.users(id,email) values
 ('20000000-0000-4000-8000-000000000001','membership.coach@example.test'),
 ('20000000-0000-4000-8000-000000000002','membership.trainee@example.test'),
 ('20000000-0000-4000-8000-000000000003','membership.unrelated@example.test');
insert into auth.sessions(id,user_id) values
 ('20000000-0001-4000-8000-000000000001','20000000-0000-4000-8000-000000000001'),
 ('20000000-0001-4000-8000-000000000002','20000000-0000-4000-8000-000000000002'),
 ('20000000-0001-4000-8000-000000000003','20000000-0000-4000-8000-000000000003');
update public.profiles set role='coach' where id='20000000-0000-4000-8000-000000000001';
insert into public.coach_trainees(id, coach_id, trainee_id, active) values
 ('20000000-0002-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002',true);

insert into public.content_versions(id, kind, tier, version, content, approved_at) values
 ('20000000-0003-4000-8000-000000000001','health',null,1,
  '{"questions":[{"id":"fixture","text":"Synthetic fixture"}]}',now()),
 ('20000000-0003-4000-8000-000000000002','terms','basic',1,
  '{"text":"Synthetic fixture","disclaimer":"Synthetic fixture"}',now()),
 ('20000000-0003-4000-8000-000000000003','terms','premium',1,
  '{"text":"Synthetic fixture","disclaimer":"Synthetic fixture"}',null);
select throws_ok(
 $$update public.content_versions set content='{"text":"Changed"}' where id='20000000-0003-4000-8000-000000000002'$$,
 '55000','published_content_immutable','published terms cannot be changed in place'
);
select is(or_private.business_deadline('2026-12-15',2), null::date,'unapproved business calendar cannot produce a deadline');
insert into public.membership_business_days(day,is_business_day)
select day::date, day::date in ('2026-12-11','2026-12-14')
from generate_series('2026-12-11'::date,'2026-12-14'::date,interval '1 day') day;
select is(or_private.business_deadline('2026-12-15',2),'2026-12-11'::date,'approved calendar counts business days rather than calendar days');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"20000000-0000-4000-8000-000000000001","session_id":"20000000-0001-4000-8000-000000000001","role":"authenticated"}',true);
select lives_ok($$select start_membership_v1('20000000-0002-4000-8000-000000000001','20000000-0004-4000-8000-000000000001','basic',current_date,3,null)$$,
 'coach provisions a three-month Basic enrollment');
select lives_ok($$select start_membership_v1('20000000-0002-4000-8000-000000000001','20000000-0004-4000-8000-000000000001','basic',current_date,3,null)$$,
 'starting an enrollment is idempotent');
select throws_ok($$select start_membership_v1('20000000-0002-4000-8000-000000000001','20000000-0004-4000-8000-000000000001','premium',current_date,3,null)$$,
 '23505','membership_request_conflict','changing a booked enrollment under the same request conflicts');
select throws_ok($$select change_membership_v1('20000000-0004-4000-8000-000000000001','20000000-0005-4000-8000-000000000001',0,'freeze','{"starts_on":"2027-01-01","ends_on":"2027-01-03"}')$$,
 '22023','freeze_not_available','Basic cannot be frozen');
select is((select count(*) from membership_events),1::bigint,'start is recorded exactly once');

select set_config('request.jwt.claims','{"sub":"20000000-0000-4000-8000-000000000002","session_id":"20000000-0001-4000-8000-000000000002","role":"authenticated"}',true);
select is((select count(*) from content_versions),2::bigint,'trainee sees approved versions scoped to their plan');
select throws_ok($$select accept_terms_v1('20000000-0002-4000-8000-000000000001','20000000-0003-4000-8000-000000000003','Fixture Trainee')$$,
 '22023','terms_not_available','unapproved terms cannot be signed');
select lives_ok($$select save_onboarding_v1('20000000-0002-4000-8000-000000000001',0,'{"full_name":"Fixture Trainee","age_years":27,"email":"membership.trainee@example.test","phone":"+972500000000","preferred_address":"Fixture","city":"Fixture","tier":"basic","motivation":"Fixture","daily_routine":"Fixture","previous_experience":"Fixture","training_levels":["beginner","returning"],"workouts_per_week":5,"workout_minutes":45,"training_location":"hybrid","equipment":["Fixture"],"goals":["strength"],"exercise_preferences":"Fixture"}',false)$$,
 'valid onboarding preserves structured training preferences');
select is((select training_levels from onboarding),array['beginner','returning']::text[],'onboarding retains both selected levels');
select throws_ok($$select save_onboarding_v1('20000000-0002-4000-8000-000000000001',0,'{}',false)$$,
 '40001','stale_onboarding_revision','stale drafts cannot overwrite accepted data');
select throws_ok($$select save_onboarding_v1('20000000-0002-4000-8000-000000000001',1,'{}',true)$$,
 '22023','onboarding_consents_required','completion requires signed published terms and health');
select throws_ok($$select submit_health_v1('20000000-0002-4000-8000-000000000001','20000000-0003-4000-8000-000000000001','Fixture Trainee','{"fixture":"yes"}')$$,
 '22023','invalid_health_answers','health declarations require typed answers');
select lives_ok($$select submit_health_v1('20000000-0002-4000-8000-000000000001','20000000-0003-4000-8000-000000000001','Fixture Trainee','{"fixture":true}')$$,
 'trainee can submit an authorized reviewed declaration');
select is((select expires_on from health_declarations),(timezone('Asia/Jerusalem', now())::date + interval '2 years')::date,'declaration expires after two calendar years');
select is((select clearance_required from health_declarations),true,'positive medical answers are recorded as requiring clearance');
select lives_ok($$select accept_terms_v1('20000000-0002-4000-8000-000000000001','20000000-0003-4000-8000-000000000002','Fixture Trainee')$$,
 'trainee signs the approved terms for their plan');
select throws_ok($$select save_onboarding_v1('20000000-0002-4000-8000-000000000001',1,'{"city":null}',true)$$,
 '22023','onboarding_fields_required','basic details are still required to finish');
select lives_ok($$select save_onboarding_v1('20000000-0002-4000-8000-000000000001',1,
 '{"motivation":null,"daily_routine":null,"previous_experience":null,"training_levels":null,"workouts_per_week":null,"workout_minutes":null,"training_location":null,"goals":null}',true)$$,
 'trainee can finish with basic details only, after both signatures, with clearance separately tracked');
select is((select motivation from onboarding),null::text,'background answers may stay empty');
select isnt((select completed_at from onboarding),null::timestamptz,'completion is persisted by the server');
select set_config('request.jwt.claims','{"sub":"20000000-0000-4000-8000-000000000001","session_id":"20000000-0001-4000-8000-000000000001","role":"authenticated"}',true);
select is((select count(*) from health_declarations),0::bigint,'coach cannot read sensitive health answers by default');
select set_config('request.jwt.claims','{"sub":"20000000-0000-4000-8000-000000000003","session_id":"20000000-0001-4000-8000-000000000003","role":"authenticated"}',true);
select is((select count(*) from onboarding),0::bigint,'unrelated authenticated parties cannot read the trainee draft');
select is((select count(*) from memberships),0::bigint,'unrelated authenticated parties cannot read enrollment');


select throws_ok($$select run_membership_jobs(100)$$,'42501','permission denied for function run_membership_jobs',
 'membership worker is inaccessible to authenticated clients');

reset role;
update public.content_versions set approved_at = now() where id = '20000000-0003-4000-8000-000000000003';
insert into public.membership_policies(
  id,terms_id,automatic_renewal,freeze_max_days,freeze_notice_days,freeze_extends_term,approved_at
) values (
  '20000000-0008-4000-8000-000000000001','20000000-0003-4000-8000-000000000003',true,14,3,true,now()
);
insert into public.private_media(id,relationship_id,owner_id,kind,state,uploaded_at) values
 ('20000000-0007-4000-8000-000000000001','20000000-0002-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000002','medical_document','ready',now()),
 ('20000000-0007-4000-8000-000000000002','20000000-0002-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000002','medical_document','reserved',null);

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"20000000-0000-4000-8000-000000000002","session_id":"20000000-0001-4000-8000-000000000002","role":"authenticated"}',true);
select is(health_status_v1('20000000-0002-4000-8000-000000000001')->>'state','clearance_required',
  'flagged declarations surface a clearance requirement');
select throws_ok($$select submit_medical_clearance_v1(
  '20000000-0002-4000-8000-000000000001',(select id from health_declarations),
  '20000000-0007-4000-8000-000000000002',timezone('Asia/Jerusalem',now())::date
)$$,'22023','medical_clearance_unavailable','reserved uploads cannot be attached as medical evidence');
select throws_ok($$select submit_medical_clearance_v1(
  '20000000-0002-4000-8000-000000000001',(select id from health_declarations),
  '20000000-0007-4000-8000-000000000001',timezone('Asia/Jerusalem',now())::date
)$$,'PT409','clearance_policy_pending','no implicit certificate policy through the older RPC');
reset role;
insert into or_private.medical_policies(version,certificate_max_age_months,renewal_interval_months,
  declaration_interval_months,basis,approved_at,validity_basis)
 values(99001,3,12,24,'synthetic legacy limit',now(),'issue_age');
set local role authenticated;
select lives_ok($$select submit_medical_clearance_v1(
  '20000000-0002-4000-8000-000000000001',(select id from health_declarations),
  '20000000-0007-4000-8000-000000000001',timezone('Asia/Jerusalem',now())::date
)$$,'trainee can attach a ready private medical file');
select is(health_status_v1('20000000-0002-4000-8000-000000000001')->>'state','clearance_under_review',
  'submitted files have a pending review state');

reset role;
select set_config('or.test.clearance_id',(select id::text from public.medical_clearances),true);
set local role service_role;
select throws_ok($$select review_medical_clearance_v1(
  current_setting('or.test.clearance_id')::uuid,true,(timezone('Asia/Jerusalem',now())::date + interval '3 months')::date + 1
)$$,'22023','invalid_clearance_validity','review cannot approve validity beyond three calendar months');
select lives_ok($$select review_medical_clearance_v1(
  current_setting('or.test.clearance_id')::uuid,true,(timezone('Asia/Jerusalem',now())::date + interval '3 months')::date
)$$,'authorized review accepts the three-month boundary');
set local role authenticated;
select is(health_status_v1('20000000-0002-4000-8000-000000000001')->>'state','current',
  'reviewed surviving media satisfies the configured clearance contract');
select lives_ok($$select request_private_media_deletion_v1('20000000-0007-4000-8000-000000000001')$$,
  'trainee may request removal of their medical file');
select is(health_status_v1('20000000-0002-4000-8000-000000000001')->>'state','clearance_required',
  'a hidden medical file cannot continue resolving a clearance requirement');

select set_config('request.jwt.claims','{"sub":"20000000-0000-4000-8000-000000000001","session_id":"20000000-0001-4000-8000-000000000001","role":"authenticated"}',true);
select lives_ok($$select change_membership_v1(
 '20000000-0004-4000-8000-000000000001','20000000-0005-4000-8000-000000000002',0,'change_tier',
 '{"replacement_id":"20000000-0004-4000-8000-000000000002","tier":"premium","term_months":6}'
)$$,'tier changes atomically start a replacement enrollment');
select is((select count(*) from memberships where status='active'),1::bigint,'tier change preserves one live enrollment');
select lives_ok($$select change_membership_v1(
 '20000000-0004-4000-8000-000000000002','20000000-0005-4000-8000-000000000003',0,'freeze',
 jsonb_build_object('starts_on',timezone('Asia/Jerusalem',now())::date+3,'ends_on',timezone('Asia/Jerusalem',now())::date+10)
)$$,'approved policy enables Premium freeze with required notice');
select throws_ok($$select change_membership_v1(
 '20000000-0004-4000-8000-000000000002','20000000-0005-4000-8000-000000000004',1,'freeze',
 jsonb_build_object('starts_on',timezone('Asia/Jerusalem',now())::date+11,'ends_on',timezone('Asia/Jerusalem',now())::date+19)
)$$,'22023','invalid_freeze_dates','approved policy enforces a cumulative freeze budget');
select is((select ends_on from memberships where tier='premium'),(timezone('Asia/Jerusalem',now())::date + interval '6 months')::date + 7,
  'approved term extension adds the scheduled frozen duration');
select lives_ok($$select change_membership_v1(
 '20000000-0004-4000-8000-000000000002','20000000-0005-4000-8000-000000000005',1,'revoke_freeze',
 '{"freeze_id":"20000000-0005-4000-8000-000000000003"}'
)$$,'coach can revoke a future freeze without double-counting extensions');

select set_config('request.jwt.claims','{"sub":"20000000-0000-4000-8000-000000000002","session_id":"20000000-0001-4000-8000-000000000002","role":"authenticated"}',true);
select lives_ok($$select accept_terms_v1(
 '20000000-0002-4000-8000-000000000001','20000000-0003-4000-8000-000000000003','Fixture Trainee'
)$$,'new enrollment allows acceptance of its current terms');
reset role;
update public.memberships set starts_on=or_private.today()-180, ends_on=or_private.today() where tier='premium';
insert into public.membership_business_days(day,is_business_day)
select day::date, extract(isodow from day) between 1 and 5
from generate_series(or_private.today()-30,or_private.today()-1,interval '1 day') day
on conflict (day) do update set is_business_day=excluded.is_business_day;
set local role service_role;
select is(run_membership_jobs(100)->>'memberships_changed','1',
 'authorized worker renews an approved, consented, due enrollment');
select is(run_membership_jobs(100)->>'memberships_changed','0',
 'worker retry cannot renew the same period twice');
reset role;
select is((select ends_on from memberships where tier='premium'),(or_private.today()+interval '1 month')::date,
 'online renewal advances the agreed billing period by one month');
select is((select count(*) from membership_events where kind='renewed'),1::bigint,
 'recurring renewal is written once to durable history');
select is((select count(*) from notifications where kind='membership_renewed'),1::bigint,
 'recurring renewal emits exactly one coach inbox event');
select is((select count(*) from or_private.audit_events where action='health_declaration_submitted'),1::bigint,
 'health audit retains an action record separate from the sensitive payload');


update public.memberships set ends_on = or_private.today(), cancellation_requested_on = or_private.today()-18,
  cancellation_deadline = or_private.today()-14
where tier = 'premium';
set local role service_role;
select is(run_membership_jobs(100)->>'memberships_changed','1','due membership with on-time notice is processed');
reset role;
select is((select status from memberships where tier='premium'),'cancelled','on-time cancellation prevents automatic renewal');
select is((select count(*) from notifications where kind='membership_ended'),1::bigint,'cancellation generates one end event');

select * from finish();
rollback;
