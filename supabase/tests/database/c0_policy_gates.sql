-- E08 medical clearance dates, E09 minors gate, E07 statutory rules registry.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(16);

insert into auth.users(id,email,email_confirmed_at) values
 ('c1000000-0000-4000-8000-000000000001','coach@example.test',now()),
 ('c1000000-0000-4000-8000-000000000002','minor@example.test',now()),
 ('c1000000-0000-4000-8000-000000000003','adult@example.test',now());
update public.profiles set role='coach' where id='c1000000-0000-4000-8000-000000000001';
insert into auth.sessions(id,user_id) values
 ('c2000000-0000-4000-8000-000000000002','c1000000-0000-4000-8000-000000000002'),
 ('c2000000-0000-4000-8000-000000000003','c1000000-0000-4000-8000-000000000003');
insert into public.coach_trainees(id,coach_id,trainee_id) values
 ('c3000000-0000-4000-8000-000000000002','c1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000002'),
 ('c3000000-0000-4000-8000-000000000003','c1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000003');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000003","session_id":"c2000000-0000-4000-8000-000000000003"}',true);
select lives_ok($$select save_onboarding_v1('c3000000-0000-4000-8000-000000000003',0,'{"age_years":30}',false)$$,'adult onboarding unaffected');
select throws_ok(format($f$select save_onboarding_v1('c3000000-0000-4000-8000-000000000003',1,'{"age_years":16,"birth_date":"%s"}',false)$f$, (current_date - interval '30 years')::date),
  '22023','minor_policy_not_approved','conflicting age fields are treated conservatively');
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000002","session_id":"c2000000-0000-4000-8000-000000000002"}',true);
select throws_ok($$select save_onboarding_v1('c3000000-0000-4000-8000-000000000002',0,'{"age_years":16}',false)$$,'22023','minor_policy_not_approved','minor onboarding blocked without an approved policy');
select throws_ok(format($f$select save_onboarding_v1('c3000000-0000-4000-8000-000000000002',0,'{"birth_date":"%s"}',false)$f$, (current_date - interval '17 years')::date),
  '22023','minor_policy_not_approved','birth date path also gated');
reset role;
insert into or_private.minor_policies(version,minimum_age,guardian_consent_required,basis,approved_at) values (1,14,true,'synthetic test policy',now()-interval '1 day');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000002","session_id":"c2000000-0000-4000-8000-000000000002"}',true);
select throws_ok($$select save_onboarding_v1('c3000000-0000-4000-8000-000000000002',0,'{"age_years":12}',false)$$,'22023','below_minimum_age','below minimum age rejected');
select lives_ok($$select save_onboarding_v1('c3000000-0000-4000-8000-000000000002',0,'{"age_years":16}',false)$$,'eligible minor may start onboarding under approved policy');
reset role;
select throws_ok($$update public.onboarding set completed_at=now() where relationship_id='c3000000-0000-4000-8000-000000000002'$$,
  '22023','guardian_consent_required','completion requires the guardian record');
insert into public.content_versions(id,kind,version,content,approved_at) values
 ('c4000000-0000-4000-8000-000000000001','privacy_notice',1,'{"text":"synthetic"}',now());
insert into auth.sessions(id,user_id) values ('c2000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000002","session_id":"c2000000-0000-4000-8000-000000000002"}',true);
select throws_ok($$select public.record_guardian_consent_v1('c3000000-0000-4000-8000-000000000002','Synthetic Parent','parent','c4000000-0000-4000-8000-000000000001')$$,
  '42501','relationship_unavailable','minor cannot record their own guardian consent');
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000001","session_id":"c2000000-0000-4000-8000-000000000001"}',true);
select lives_ok($$select public.record_guardian_consent_v1('c3000000-0000-4000-8000-000000000002','Synthetic Parent','parent','c4000000-0000-4000-8000-000000000001')$$,'coach records verified guardian consent');
reset role;
select lives_ok($$update public.onboarding set completed_at=now() where relationship_id='c3000000-0000-4000-8000-000000000002'$$,'completion allowed with guardian record');

-- Historical records imported by the fixture owner, with no end user identity.
-- They retain the original 3-month constraint after the forward migration.
set local request.jwt.claims='{}';
insert into public.content_versions(id,kind,version,content,approved_at) values
 ('c4000000-0000-4000-8000-000000000002','health',1,'{"questions":[{"id":"q1","text":"synthetic"}]}',now());
insert into public.health_declarations(id,relationship_id,content_version_id,signed_name,expires_on,answers,clearance_required) values
 ('c5000000-0000-4000-8000-000000000001','c3000000-0000-4000-8000-000000000003','c4000000-0000-4000-8000-000000000002','Synthetic Adult',current_date+700,'{"q1":true}',true);
insert into public.private_media(id,relationship_id,owner_id,kind,state) values
 ('c8000000-0000-4000-8000-000000000001','c3000000-0000-4000-8000-000000000003','c1000000-0000-4000-8000-000000000003','medical_document','ready'),
 ('c8000000-0000-4000-8000-000000000002','c3000000-0000-4000-8000-000000000003','c1000000-0000-4000-8000-000000000003','medical_document','ready');
insert into public.medical_clearances(id,relationship_id,declaration_id,media_id,issued_on) values
 ('c6000000-0000-4000-8000-000000000001','c3000000-0000-4000-8000-000000000003','c5000000-0000-4000-8000-000000000001','c8000000-0000-4000-8000-000000000001',or_private.today()-10),
 ('c6000000-0000-4000-8000-000000000002','c3000000-0000-4000-8000-000000000003','c5000000-0000-4000-8000-000000000001','c8000000-0000-4000-8000-000000000002',or_private.today()-10);
update public.medical_clearances set review_state='approved', reviewed_at=now(), valid_until=or_private.today()+30 where id='c6000000-0000-4000-8000-000000000001';
select is((select accepted_on from public.medical_clearances where id='c6000000-0000-4000-8000-000000000001'),or_private.today(),'acceptance date recorded separately');
select is((select renewal_due_on from public.medical_clearances where id='c6000000-0000-4000-8000-000000000001'),null,'no renewal date without approved medical policy');
select throws_ok($$update public.medical_clearances set review_state='approved', reviewed_at=now(), valid_until=or_private.today()+200 where id='c6000000-0000-4000-8000-000000000002'$$,
  '23514',null,'existing 3-month validity rule still enforced');
insert into or_private.medical_policies(version,certificate_max_age_months,renewal_interval_months,declaration_interval_months,basis,approved_at)
 values (1,3,12,24,'synthetic test policy',now()-interval '1 day');
update public.medical_clearances set review_state='approved', reviewed_at=now(), valid_until=or_private.today()+30 where id='c6000000-0000-4000-8000-000000000002';
select is((select renewal_due_on from public.medical_clearances where id='c6000000-0000-4000-8000-000000000002'),(or_private.today()-10 + interval '12 months')::date,'renewal due computed from issue date under approved policy');

-- E07: rights registry reports pending until rules are approved.
insert into public.memberships(id,relationship_id,tier,starts_on,ends_on,initial_months) values
 ('c7000000-0000-4000-8000-000000000001','c3000000-0000-4000-8000-000000000003','basic',or_private.today(),or_private.today()+90,3);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000003","session_id":"c2000000-0000-4000-8000-000000000003"}',true);
select is((public.membership_rights_v1('c7000000-0000-4000-8000-000000000001')->>'status'),'policy_pending','statutory rules pending until approved');
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000002","session_id":"c2000000-0000-4000-8000-000000000002"}',true);
select throws_ok($$select public.membership_rights_v1('c7000000-0000-4000-8000-000000000001')$$,'42501','membership_unavailable','other trainee cannot read');

select * from finish();
rollback;
