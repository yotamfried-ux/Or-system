begin;
-- Certificate dates follow Israel, also between midnight in Israel and midnight UTC.
set local timezone='Asia/Jerusalem';
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(29);
insert into auth.users(id,email) values
 ('96000000-0000-4000-8000-000000000001','certificate.coach@example.test'),
 ('96000000-0000-4000-8000-000000000002','certificate.trainee@example.test');
insert into auth.sessions(id,user_id) values
 ('96000000-0001-4000-8000-000000000001','96000000-0000-4000-8000-000000000001'),
 ('96000000-0001-4000-8000-000000000002','96000000-0000-4000-8000-000000000002');
update public.profiles set role='coach' where id='96000000-0000-4000-8000-000000000001';
insert into public.coach_trainees(id,coach_id,trainee_id,active)
 values('96000000-0002-4000-8000-000000000001','96000000-0000-4000-8000-000000000001','96000000-0000-4000-8000-000000000002',true);
insert into public.content_versions(id,kind,tier,version,content,approved_at) values
 ('96000000-0003-4000-8000-000000000001','health',null,99002,
  '{"questions":[{"id":"fixture","text":"Synthetic fixture"}]}',now()),
 ('96000000-0003-4000-8000-000000000002','collection_notice','health',99002,
  '{"text":"synthetic","controller":"synthetic","purpose":"test"}',now()),
 ('96000000-0003-4000-8000-000000000003','collection_notice','progress_media',99002,
  '{"text":"synthetic","controller":"synthetic","purpose":"test"}',now());
\set rel '96000000-0002-4000-8000-000000000001'
\set asset '96000000-0005-4000-8000-000000000001'
\set notice '96000000-0003-4000-8000-000000000002'
\set trainee '{"sub":"96000000-0000-4000-8000-000000000002","session_id":"96000000-0001-4000-8000-000000000002","role":"authenticated"}'
\set coach '{"sub":"96000000-0000-4000-8000-000000000001","session_id":"96000000-0001-4000-8000-000000000001","role":"authenticated"}'
set local role authenticated;
set local request.jwt.claims=:'trainee';
select public.acknowledge_notice_v1('health',:'notice');
select (public.submit_health_v1(:'rel','96000000-0003-4000-8000-000000000001','Synthetic Trainee','{"fixture":true}',gen_random_uuid())).id as decl \gset
select is(or_private.clearance_upload_context(:'rel'),null::jsonb,'an inactive policy cannot enable uploads');
reset role;
insert into or_private.medical_policies(version,certificate_max_age_months,renewal_interval_months,declaration_interval_months,basis,approved_at,validity_basis)
 values(99001,3,12,24,'synthetic unspecified',now(),null);
set local role authenticated;
select is(or_private.clearance_upload_context(:'rel'),null::jsonb,'approval must specify which date rule applies');
reset role;
insert into or_private.medical_policies(version,certificate_max_age_months,renewal_interval_months,
 declaration_interval_months,basis,approved_at,validity_basis)
 values(99002,3,12,24,'synthetic test only',now(),'renewal');
set local role authenticated;
set local request.jwt.claims=:'trainee';
select is(or_private.clearance_upload_context(:'rel')->>'declaration',:'decl','upload bound to current declaration');
select throws_ok(format('select or_private.clearance_upload(%L,%L,99001,%L,current_date,%L,false)',:'rel',:'decl',:'notice',:'asset'),
  'PT409','clearance_context_changed','stale policy');
select throws_ok(format('select or_private.clearance_upload(%L,%L,99002,%L,current_date-120,%L,false)',:'rel',:'decl',:'notice',:'asset'),
  '22023','invalid_clearance_date','expired on submission');
select throws_ok(format('select or_private.clearance_upload(%L,%L,99002,%L,current_date+3,%L,false)',:'rel',:'decl',:'notice',:'asset'),
  '22023','invalid_clearance_date','future issued date');
select or_private.clearance_upload(:'rel',:'decl',99002,:'notice',current_date,:'asset',false);
select is((select bucket_id from private_media where id=:'asset'),'or-medical-documents','reserved separately from photos');
select throws_ok(format('select or_private.clearance_upload(%L,%L,99002,%L,current_date,%L,true)',:'rel',:'decl',:'notice',:'asset'),
  'P0001','upload_not_found','cannot finalize without a storage receipt');
insert into storage.objects(bucket_id,name) values('or-medical-documents',:'asset');
select or_private.clearance_upload(:'rel',:'decl',99002,:'notice',current_date,:'asset',true);
select is(public.health_status_v1(:'rel')->>'state','clearance_under_review','submission never approves');
select is((select count(*) from public.medical_clearances where media_id=:'asset' and review_state='pending'),1::bigint,'exactly one pending review');
select throws_ok(format('select or_private.clearance_upload(%L,%L,99002,%L,current_date,gen_random_uuid(),false)',:'rel',:'decl',:'notice'),
  'PT409','clearance_context_changed','duplicate while pending rejected');
set local request.jwt.claims=:'coach';
select is((select count(*) from private_media where id=:'asset'),0::bigint,'coach cannot read document');
select throws_ok(format('select or_private.clearance_upload_context(%L)',:'rel'),'42501',null,'coach cannot open upload');
select throws_ok(format('select public.private_media_download_v1(%L)',:'asset'),'42501',null,'coach cannot obtain document locator');
reset role;
select id as cert from public.medical_clearances where media_id=:'asset' \gset
select is((select submitted_policy_version from public.medical_clearances where id=:'cert'),99002,'submission captures applicable version');
select is((select receipt_before from or_private.certificate_dates('2024-02-29',3,12,true,null)),'2024-05-29'::date,'leap day receipt cutoff');
select is((select valid_through_limit from or_private.certificate_dates('2024-02-29',3,12,true,null)),'2025-02-28'::date,'leap day renewal limit');
select is((select valid_through_limit from or_private.certificate_dates('2024-02-29',3,12,true,'2024-08-15')),'2024-08-15'::date,'stricter physician date bounds approval');
select is((select valid_through_limit from or_private.certificate_dates('2024-01-31',3,12,false,null)),'2024-04-30'::date,'legacy rule follows calendar month end');
set local role authenticated;
select throws_ok(format('select public.review_medical_clearance_v1(%L,true,current_date+1)',:'cert'),
 '42501',null,'coach cannot record the service decision');
reset role;
set local request.jwt.claims='{}';
-- Savepoints discard alternative timelines without rolling back TAP's sequence.
savepoint policy_replaced;
insert into or_private.medical_policies(version,certificate_max_age_months,renewal_interval_months,
 declaration_interval_months,basis,approved_at,validity_basis)
 values(99003,3,12,24,'synthetic replacement',now(),'renewal');
set local role service_role;
select throws_ok(format('select public.review_medical_clearance_v1(%L,true,current_date+5)',:'cert'),
 'PT409','clearance_policy_changed','a new version cannot silently reinterpret an older receipt');
select lives_ok(format('select public.review_medical_clearance_v1(%L,false,null)',:'cert'),'a stale request may still be rejected');
rollback to policy_replaced;
savepoint stale;
update public.medical_clearances set issued_on=(or_private.today()-interval '4 months')::date where id=:'cert';
set local role service_role;
select throws_ok(format('select public.review_medical_clearance_v1(%L,true,current_date+5)',:'cert'),
 '22023','invalid_clearance_validity','a stale certificate cannot be accepted even if renewal is later');
rollback to stale;
set local role service_role;
select throws_ok(format('select public.review_medical_clearance_v1(%L,true,(timezone(''Asia/Jerusalem'',now())::date+interval ''12 months'')::date+1)',:'cert'),
  '22023','invalid_clearance_validity','cannot exceed configured renewal');
select lives_ok(format('select public.review_medical_clearance_v1(%L,true,(timezone(''Asia/Jerusalem'',now())::date+interval ''12 months'')::date)',:'cert'),
  'explicit renewable policy permits reviewer date beyond receipt cutoff');
reset role;
select is((select medical_policy_version from public.medical_clearances where id=:'cert'),99002,'approval records policy');
select is((select accepted_on=or_private.today() and renewal_due_on=valid_until from public.medical_clearances where id=:'cert'),true,'separate acceptance and renewal dates');
set local role service_role;
select lives_ok(format('select public.review_medical_clearance_v1(%L,true,(timezone(''Asia/Jerusalem'',now())::date+interval ''12 months'')::date)',:'cert'),'retry of accepted decision is idempotent');
select throws_ok(format('select public.review_medical_clearance_v1(%L,false,null)',:'cert'),
 '55000','clearance_review_final','final review cannot be overwritten');
select * from finish();
rollback;
