begin;
create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to authenticated, service_role;
grant execute on all functions in schema extensions to authenticated, service_role;
set local search_path = public, extensions;
select no_plan();

select has_table('public', 'progress_metrics', 'R18 has daily measurement storage');
select has_table('public', 'private_media', 'R19 has a private media registry');
select has_table('public', 'protein_entries', 'R21 has daily protein history');

insert into auth.users (id, email) values
  ('98000000-0000-4000-a000-000000000001', 'metrics-trainee@example.test'),
  ('98000000-0000-4000-a000-000000000002', 'metrics-coach@example.test'),
  ('98000000-0000-4000-a000-000000000003', 'metrics-other@example.test');
insert into auth.sessions (id, user_id) values
  ('98000000-0000-4000-b000-000000000001', '98000000-0000-4000-a000-000000000001'),
  ('98000000-0000-4000-b000-000000000002', '98000000-0000-4000-a000-000000000002'),
  ('98000000-0000-4000-b000-000000000003', '98000000-0000-4000-a000-000000000003');
update public.profiles set role = 'coach' where id = '98000000-0000-4000-a000-000000000002';
insert into public.coach_trainees (id, coach_id, trainee_id, active) values
  ('98000000-0000-4000-c000-000000000001', '98000000-0000-4000-a000-000000000002', '98000000-0000-4000-a000-000000000001', true);

set local role authenticated;
set local request.jwt.claims = '{"sub":"98000000-0000-4000-a000-000000000001","session_id":"98000000-0000-4000-b000-000000000001","role":"authenticated"}';

select lives_ok($$select public.record_progress_metrics_v1('98000000-0000-4000-c000-000000000001', '2026-11-18', 73.21, 8000, null, '{"waist":81.2}'::jsonb)$$,
  'trainee records all mandatory R18 types with optional body fat omitted');
select lives_ok($$select public.record_progress_metrics_v1('98000000-0000-4000-c000-000000000001', '2026-11-19', 73.5, 0, 19.25, '{}'::jsonb)$$,
  'trainee records a zero-step day and optional body fat');
select lives_ok($$select public.record_progress_metrics_v1('98000000-0000-4000-c000-000000000001', '2026-11-18', p_steps => 8100)$$,
  'a steps-only update can be recorded for an existing day');
select is((select weight_kg from public.progress_metrics where measured_on = '2026-11-18'), 73.21::numeric,
  'a steps-only update preserves earlier weight');
select throws_ok($$select public.record_progress_metrics_v1('98000000-0000-4000-c000-000000000001', '2026-11-20', 73, null, null, '{"waist":"bad"}'::jsonb)$$,
  '22023', 'invalid_measurement', 'a circumference must be a number');
select results_eq($$select measured_on::text, weight_kg, steps from public.progress_metrics order by measured_on$$,
  $$values ('2026-11-18'::text, 73.21::numeric, 8100), ('2026-11-19'::text, 73.50::numeric, 0)$$,
  'graph reads can retrieve deterministic chronological observations');
select is(
  (select average_weight_kg from public.progress_period_summary_v1('98000000-0000-4000-c000-000000000001', '2026-11-18', '2026-11-19')),
  73.36::numeric, 'period summary computes average of actual observations');

select is((select protein_mode from public.nutrition_settings_v1('98000000-0000-4000-c000-000000000001')), 'hidden',
  'no active plan defaults to hidden protein tracking');
select throws_ok($$select public.record_protein_v1('98000000-0000-4000-c000-000000000001', '2026-11-18', 100)$$,
  '42501', 'protein_tracking_unavailable', 'server denies protein writes while hidden');
select is((select status from public.suggest_menu_v1('98000000-0000-4000-c000-000000000001', '2026-11-18')),
  'disabled', 'optional menu does not run without approved configuration');

reset role;
insert into public.memberships (relationship_id, tier, starts_on, ends_on, initial_months)
values ('98000000-0000-4000-c000-000000000001', 'basic', current_date - 1, current_date + 89, 3);

set local role authenticated;
select is((select protein_mode from public.nutrition_settings_v1('98000000-0000-4000-c000-000000000001')), 'hidden',
  'Basic defaults to hidden');
select throws_ok($$select public.set_nutrition_preferences_v1('98000000-0000-4000-c000-000000000001', true, 125)$$,
  '42501', 'relationship_unavailable', 'trainee cannot grant their own entitlements or set a target');
select throws_ok($$select public.reserve_private_media_v1('98000000-0000-4000-d000-000000000099',
  '98000000-0000-4000-c000-000000000001', 'technique_video')$$,
  '42501', 'technique_video_unavailable', 'Basic has no technique media access');

set local request.jwt.claims = '{"sub":"98000000-0000-4000-a000-000000000002","session_id":"98000000-0000-4000-b000-000000000002","role":"authenticated"}';
select lives_ok($$select public.set_nutrition_preferences_v1('98000000-0000-4000-c000-000000000001', true, 125, true, true)$$,
  'assigned coach can opt a Basic trainee in and set a protein goal');
set local request.jwt.claims = '{"sub":"98000000-0000-4000-a000-000000000001","session_id":"98000000-0000-4000-b000-000000000001","role":"authenticated"}';
select is((select protein_mode from public.nutrition_settings_v1('98000000-0000-4000-c000-000000000001')), 'optional',
  'Basic opt-in enables optional tracking');
select is((public.record_protein_v1('98000000-0000-4000-c000-000000000001', '2026-11-18', 100)).percent_of_target,
  80::numeric, 'consumption is calculated against the goal effective when the entry was first saved');
select throws_ok($$select public.reserve_private_media_v1('98000000-0000-4000-d000-000000000099',
  '98000000-0000-4000-c000-000000000001', 'technique_video')$$,
  '42501','technique_video_unavailable','a legacy opt-in cannot give BASIC a PREMIUM video slot');
select is((select status from public.suggest_menu_v1('98000000-0000-4000-c000-000000000001', '2026-11-18')),
  'disabled', 'per-trainee menu preference cannot activate unapproved content');

reset role;
update public.memberships set tier = 'premium' where relationship_id = '98000000-0000-4000-c000-000000000001';
insert into or_private.menu_templates (id, approval_reference, weight_range, disclaimer, menu)
values (
  '98000000-0000-4000-e000-000000000001', 'synthetic review',
  '[70,80)'::numrange, 'synthetic disclaimer', '["synthetic item"]'::jsonb
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"98000000-0000-4000-a000-000000000002","session_id":"98000000-0000-4000-b000-000000000002","role":"authenticated"}';
select lives_ok($$select public.set_nutrition_preferences_v1('98000000-0000-4000-c000-000000000001', false, 160, true, false)$$,
  'assigned coach can update the protein target');
set local request.jwt.claims = '{"sub":"98000000-0000-4000-a000-000000000001","session_id":"98000000-0000-4000-b000-000000000001","role":"authenticated"}';
select is((select protein_mode from public.nutrition_settings_v1('98000000-0000-4000-c000-000000000001')), 'required',
  'Premium protein tracking stays required regardless of optional preference');
select is((select technique_video_available from public.nutrition_settings_v1('98000000-0000-4000-c000-000000000001')), true,
  'Premium permits a technique upload without individual opt-in');
select is((public.record_protein_v1('98000000-0000-4000-c000-000000000001', '2026-11-18', 110)).target_grams,
  125::numeric, 'editing a past consumption keeps its initial target');
select is((public.record_protein_v1('98000000-0000-4000-c000-000000000001', '2026-11-19', 120)).target_grams,
  160::numeric, 'new consumption uses the latest target');
select results_eq(
  $$select status, disclaimer, menu from public.suggest_menu_v1('98000000-0000-4000-c000-000000000001', '2026-11-18')$$,
  $$values ('ready'::text, 'synthetic disclaimer'::text, '["synthetic item"]'::jsonb)$$,
  'reviewed version returns the suggestion and the approved disclaimer together'
);
select is((select status from public.suggest_menu_v1('98000000-0000-4000-c000-000000000001', '2026-11-27')),
  'measurement_required', 'menu approval does not bypass the needed measurement');

select lives_ok($$select public.reserve_private_media_v1('98000000-0000-4000-d000-000000000001',
  '98000000-0000-4000-c000-000000000001', 'progress_photo', '2026-11-01', 'front', true)$$,
  'trainee reserves a shared front photo');
select lives_ok($$select public.reserve_private_media_v1('98000000-0000-4000-d000-000000000002',
  '98000000-0000-4000-c000-000000000001', 'progress_photo', '2026-11-01', 'side')$$,
  'trainee can reserve a side photo');
select lives_ok($$select public.reserve_private_media_v1('98000000-0000-4000-d000-000000000003',
  '98000000-0000-4000-c000-000000000001', 'progress_photo', '2026-11-01', 'back')$$,
  'trainee can reserve a back photo');
select throws_ok($$select public.finalize_private_media_v1('98000000-0000-4000-d000-000000000002')$$,
  'P0001', 'upload_not_found', 'finalize requires the Storage object');
select is((public.fail_private_media_upload_v1('98000000-0000-4000-d000-000000000002')).state, 'failed',
  'failed attempt can be marked failed');
select lives_ok($$select public.reserve_private_media_v1('98000000-0000-4000-d000-000000000004',
  '98000000-0000-4000-c000-000000000001', 'progress_photo', '2026-11-01', 'side')$$,
  'side retry can use a fresh immutable key');
select throws_ok($$select public.reserve_private_media_v1('98000000-0000-4000-d000-000000000005',
  '98000000-0000-4000-c000-000000000001', 'medical_document', null, null, true)$$,
  '22023', 'invalid_media_reservation', 'unapproved disclosure of medical document is rejected');
select lives_ok($$select public.reserve_private_media_v1('98000000-0000-4000-d000-000000000005',
  '98000000-0000-4000-c000-000000000001', 'medical_document')$$,
  'trainee can reserve a medical document');

select throws_ok($$insert into storage.objects(bucket_id, name) values ('or-progress-photos', '98000000-0000-4000-d000-000000000099')$$,
  '42501', null, 'arbitrary private object key is denied');
select lives_ok($$insert into storage.objects(bucket_id, name) values ('or-progress-photos', '98000000-0000-4000-d000-000000000001')$$,
  'a matching reservation permits upload');
select lives_ok($$insert into storage.objects(bucket_id, name) values ('or-medical-documents', '98000000-0000-4000-d000-000000000005')$$,
  'a matching medical reservation permits upload');
select is((public.finalize_private_media_v1('98000000-0000-4000-d000-000000000001')).state, 'ready',
  'a present matching photo can be finalized');
select is((public.finalize_private_media_v1('98000000-0000-4000-d000-000000000005')).state, 'ready',
  'a present matching medical object can be finalized');
select lives_ok($$insert into storage.objects(bucket_id, name) values
  ('or-progress-photos', '98000000-0000-4000-d000-000000000004'),
  ('or-progress-photos', '98000000-0000-4000-d000-000000000003')$$,
  'individual reservation keys permit side and back uploads');
select is((public.finalize_private_media_v1('98000000-0000-4000-d000-000000000004')).state, 'ready', 'side photo becomes ready');
select is((public.finalize_private_media_v1('98000000-0000-4000-d000-000000000003')).state, 'ready', 'back photo becomes ready');
select results_eq(
  $$select photo_angle from public.private_media
    where photo_month = '2026-11-01' and state = 'ready' order by photo_angle$$,
  $$values ('back'::text), ('front'::text), ('side'::text)$$,
  'a ready month carries all three angles'
);
select lives_ok($$select public.reserve_private_media_v1('98000000-0000-4000-d000-000000000006',
  '98000000-0000-4000-c000-000000000001', 'progress_photo', '2026-11-01', 'back')$$,
  'a ready slot can be replaced with a new immutable object');
select lives_ok($$insert into storage.objects(bucket_id, name) values
  ('or-progress-photos', '98000000-0000-4000-d000-000000000006')$$,
  'replacement uses its own Storage key');
select is((public.finalize_private_media_v1('98000000-0000-4000-d000-000000000006')).state, 'ready',
  'replacement becomes ready');
select is((select state from public.private_media where id = '98000000-0000-4000-d000-000000000003'),
  'superseded', 'publishing a replacement supersedes the old attachment without deleting history');
select is((select count(*) from storage.objects where bucket_id = 'or-progress-photos'), 0::bigint,
  'direct Storage SELECT cannot bypass application-issued short URL');
select is((select object_name from public.private_media_download_v1('98000000-0000-4000-d000-000000000005')),
  '98000000-0000-4000-d000-000000000005', 'owner can obtain an authorized medical object locator');

set local request.jwt.claims = '{"sub":"98000000-0000-4000-a000-000000000003","session_id":"98000000-0000-4000-b000-000000000003","role":"authenticated"}';
select is((select count(*) from public.progress_metrics), 0::bigint, 'unrelated trainee cannot read measurements');
select is((select count(*) from public.private_media), 0::bigint, 'unrelated trainee cannot list media metadata');
select throws_ok($$select public.private_media_download_v1('98000000-0000-4000-d000-000000000001')$$,
  '42501', 'media_unavailable', 'unrelated trainee cannot request a photo locator');

set local request.jwt.claims = '{"sub":"98000000-0000-4000-a000-000000000002","session_id":"98000000-0000-4000-b000-000000000002","role":"authenticated"}';
select is((select count(*) from public.progress_metrics), 2::bigint, 'linked coach can read daily metrics');
select is((select object_name from public.private_media_download_v1('98000000-0000-4000-d000-000000000001')),
  '98000000-0000-4000-d000-000000000001', 'linked coach can request a shared photo locator');
select throws_ok($$select public.private_media_download_v1('98000000-0000-4000-d000-000000000005')$$,
  '42501', 'media_unavailable', 'coach cannot request a medical document locator');
select throws_ok($$select public.record_progress_metrics_v1('98000000-0000-4000-c000-000000000001', '2026-11-20', 77)$$,
  '42501', 'relationship_unavailable', 'coach cannot overwrite trainee measurements');

set local request.jwt.claims = '{"sub":"98000000-0000-4000-a000-000000000001","session_id":"98000000-0000-4000-b000-000000000001","role":"authenticated"}';
select is((public.request_private_media_deletion_v1('98000000-0000-4000-d000-000000000001')).state, 'deletion_pending',
  'deletion request removes a photo from download eligibility');
select throws_ok($$select public.private_media_download_v1('98000000-0000-4000-d000-000000000001')$$,
  '42501', 'media_unavailable', 'pending deletion cannot get a new download locator');
select throws_ok($$select public.approve_private_media_deletion_v1('98000000-0000-4000-d000-000000000001', 'fixture')$$,
  '42501', null, 'trainee cannot authorize physical deletion');

reset role;
set local role service_role;
select is((select count(*) from public.private_media_deletion_queue_v1()), 0::bigint,
  'deletion request stays out of the service queue until approved');
select lives_ok($$select public.approve_private_media_deletion_v1('98000000-0000-4000-d000-000000000001', 'fixture-approval')$$,
  'approval permits the configured service to process deletion');
select is((select count(*) from public.private_media_deletion_queue_v1()), 1::bigint,
  'approved deletion appears in the service queue');
select is((select count(*) from public.private_media_deletion_queue_v1()), 0::bigint,
  'active lease keeps overlapping workers from fetching the same deletion');
select throws_ok($$select public.confirm_private_media_deletion_v1('98000000-0000-4000-d000-000000000001')$$,
  'P0001', 'media_object_still_present', 'deletion confirmation requires the Storage API to remove the object first');

reset role;
-- Emulate the successful Storage API result for the synthetic metadata row only.
set local storage.allow_delete_query = true;
delete from storage.objects where name = '98000000-0000-4000-d000-000000000001' and bucket_id = 'or-progress-photos';
set local storage.allow_delete_query = false;
set local role service_role;
select lives_ok($$select public.confirm_private_media_deletion_v1('98000000-0000-4000-d000-000000000001')$$,
  'service can confirm removal after object deletion');
select lives_ok($$select public.confirm_private_media_deletion_v1('98000000-0000-4000-d000-000000000001')$$,
  'retrying storage deletion confirmation is idempotent');
select is((select count(*) from public.private_media_deletion_queue_v1()), 0::bigint, 'confirmed deletion leaves the queue');

reset role;
select results_eq(
  $$select action from or_private.audit_events
    where subject_id = '98000000-0000-4000-d000-000000000001' order by action$$,
  $$values ('media_deletion_approved'::text), ('media_deletion_confirmed'::text),
    ('media_deletion_requested'::text), ('media_download_authorized'::text), ('media_upload_finalized'::text)$$,
  'sensitive actions have a minimum-data audit trail without logging media contents'
);
select * from finish();
rollback;
