-- B05 plan catalog and price history, B09 manual payment ledger.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(41);

insert into auth.users(id,email,email_confirmed_at) values
 ('71000000-0000-4000-8000-000000000001','owner@example.test',now()),
 ('71000000-0000-4000-8000-000000000002','coach2@example.test',now()),
 ('71000000-0000-4000-8000-000000000003','trainee@example.test',now());
update public.profiles set role='coach' where id in ('71000000-0000-4000-8000-000000000001','71000000-0000-4000-8000-000000000002');
insert into auth.sessions(id,user_id,aal) values
 ('72000000-0000-4000-8000-000000000001','71000000-0000-4000-8000-000000000001','aal1'),
 ('72000000-0000-4000-8000-000000000011','71000000-0000-4000-8000-000000000001','aal2'),
 ('72000000-0000-4000-8000-000000000002','71000000-0000-4000-8000-000000000002','aal2'),
 ('72000000-0000-4000-8000-000000000003','71000000-0000-4000-8000-000000000003','aal1');
insert into public.coach_trainees(id,coach_id,trainee_id) values
 ('73000000-0000-4000-8000-000000000001','71000000-0000-4000-8000-000000000001','71000000-0000-4000-8000-000000000003');
insert into or_private.owner_grants(profile_id) values ('71000000-0000-4000-8000-000000000001');

create temp table t(k text primary key, v jsonb);
grant all on t to authenticated;

-- ------------------------------------------------------------ B05
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"71000000-0000-4000-8000-000000000002","session_id":"72000000-0000-4000-8000-000000000002","aal":"aal2"}',true);
select throws_ok($$select public.create_plan_v1('74000000-0000-4000-8000-000000000001','personal-3m','personal','אישי 3 חודשים')$$,
  '42501','owner_required','non-owner coach cannot manage the catalog');

select set_config('request.jwt.claims','{"sub":"71000000-0000-4000-8000-000000000001","session_id":"72000000-0000-4000-8000-000000000001","aal":"aal1"}',true);
select lives_ok($$select public.create_plan_v1('74000000-0000-4000-8000-000000000001','personal-3m','personal','אישי 3 חודשים')$$,'owner creates a plan');
select lives_ok($$select public.create_plan_v1('74000000-0000-4000-8000-000000000001','personal-3m','personal','אישי 3 חודשים')$$,'create replay is idempotent');
select throws_ok($$select public.create_plan_v1('74000000-0000-4000-8000-000000000001','personal-3m','group','x')$$,'23505','plan_request_conflict','same id different payload conflicts');
select lives_ok($$select public.create_plan_v1('74000000-0000-4000-8000-000000000002','basic-3m','basic','בסיסי')$$,'second plan');
select throws_ok($$select public.save_plan_draft_v1('75000000-0000-4000-8000-000000000009','74000000-0000-4000-8000-000000000002',null,
  jsonb_build_object('price_minor',1000,'contract_months',3,'session_count',10,'effective_from',timezone('Asia/Jerusalem',now())::date))$$,
  '22023','sessions_not_applicable','session count is rejected for period plans');
select throws_ok($$select public.save_plan_draft_v1('75000000-0000-4000-8000-000000000009','74000000-0000-4000-8000-000000000002',null,
  '{"price_minor":1000,"contract_months":3,"effective_from":"2027-01-01","card_number":"x"}')$$,
  '22023','invalid_plan_input','unknown draft fields are rejected');
select throws_ok($$select public.save_plan_draft_v1('75000000-0000-4000-8000-000000000009','74000000-0000-4000-8000-000000000002',null,
  '{"price_minor":-1,"contract_months":3,"effective_from":"2027-01-01"}')$$,'22023','invalid_plan_input','negative price rejected');

insert into t select 'v1', public.save_plan_draft_v1('75000000-0000-4000-8000-000000000001','74000000-0000-4000-8000-000000000001',null,
  jsonb_build_object('price_minor',120000,'contract_months',3,'session_count',12,'effective_from',timezone('Asia/Jerusalem',now())::date));
select is((select (v->>'version')::int from t where k='v1'),1,'first version number');
select throws_ok($$select public.publish_plan_version_v1('75000000-0000-4000-8000-000000000001',0,null)$$,'22023','change_reason_required','publication requires a reason');
select throws_ok($$select public.publish_plan_version_v1('75000000-0000-4000-8000-000000000001',5,'launch')$$,'40001','stale_revision','stale revision conflicts');
select lives_ok($$select public.publish_plan_version_v1('75000000-0000-4000-8000-000000000001',0,'launch')$$,'owner publishes');
select lives_ok($$select public.publish_plan_version_v1('75000000-0000-4000-8000-000000000001',0,'launch')$$,'publish replay is idempotent');
select throws_ok($$select public.save_plan_draft_v1('75000000-0000-4000-8000-000000000001','74000000-0000-4000-8000-000000000001',1,'{"price_minor":1}')$$,
  '55000','published_plan_immutable','published version cannot be edited');

insert into t select 'v2', public.save_plan_draft_v1('75000000-0000-4000-8000-000000000002','74000000-0000-4000-8000-000000000001',null,
  jsonb_build_object('price_minor',150000,'contract_months',3,'session_count',12,'effective_from',timezone('Asia/Jerusalem',now())::date+30));
select lives_ok($$select public.publish_plan_version_v1('75000000-0000-4000-8000-000000000002',0,'price update')$$,'new price as a new version');
insert into t select 'v3', public.save_plan_draft_v1('75000000-0000-4000-8000-000000000003','74000000-0000-4000-8000-000000000001',null,
  jsonb_build_object('price_minor',90000,'contract_months',3,'session_count',12,'effective_from',timezone('Asia/Jerusalem',now())::date-1));
select throws_ok($$select public.publish_plan_version_v1('75000000-0000-4000-8000-000000000003',0,'backdated')$$,'22023','no_retroactive_publication','no retroactive publication');

reset role;
select throws_ok($$update public.plan_versions set price_minor=1 where id='75000000-0000-4000-8000-000000000001'$$,'55000','published_plan_immutable','trigger blocks direct price edits even for privileged roles');
select is((select price_minor from public.plan_versions where id='75000000-0000-4000-8000-000000000001'),120000::bigint,'old price retained');
set local role authenticated;

select set_config('request.jwt.claims','{"sub":"71000000-0000-4000-8000-000000000002","session_id":"72000000-0000-4000-8000-000000000002","aal":"aal2"}',true);
select is(jsonb_array_length(public.list_plans_v1()),1,'coach sees only versions offered today');
select set_config('request.jwt.claims','{"sub":"71000000-0000-4000-8000-000000000003","session_id":"72000000-0000-4000-8000-000000000003","aal":"aal1"}',true);
select throws_ok($$select public.list_plans_v1()$$,'42501','coach_required','trainee cannot list the catalog');
select throws_ok($$select * from public.plan_versions$$,'42501',null,'no direct table access');

-- Membership from plan, with snapshot
select set_config('request.jwt.claims','{"sub":"71000000-0000-4000-8000-000000000001","session_id":"72000000-0000-4000-8000-000000000001","aal":"aal1"}',true);
select throws_ok($$select public.start_membership_from_plan_v1('73000000-0000-4000-8000-000000000001','76000000-0000-4000-8000-000000000001',
  '75000000-0000-4000-8000-000000000003',timezone('Asia/Jerusalem',now())::date)$$,'22023','plan_not_offered','draft plan cannot start a membership');
insert into t select 'm1', public.start_membership_from_plan_v1('73000000-0000-4000-8000-000000000001','76000000-0000-4000-8000-000000000001',
  '75000000-0000-4000-8000-000000000001',timezone('Asia/Jerusalem',now())::date);
select is((select (v->>'price_minor')::bigint from t where k='m1'),120000::bigint,'signed price is snapshotted');
select is((select (v->>'remaining_sessions')::int from t where k='m1'),12,'session count from plan');
select lives_ok($$select public.start_membership_from_plan_v1('73000000-0000-4000-8000-000000000001','76000000-0000-4000-8000-000000000001',
  '75000000-0000-4000-8000-000000000001',timezone('Asia/Jerusalem',now())::date)$$,'membership start replay is idempotent');
select throws_ok($$select public.start_membership_from_plan_v1('73000000-0000-4000-8000-000000000001','76000000-0000-4000-8000-000000000001',
  '75000000-0000-4000-8000-000000000002',timezone('Asia/Jerusalem',now())::date)$$,'23505','membership_request_conflict','replay with another plan conflicts');

-- ------------------------------------------------------------ B09
select throws_ok($$select public.record_payment_v1('77000000-0000-4000-8000-000000000001','73000000-0000-4000-8000-000000000001',
  '76000000-0000-4000-8000-000000000001',60000,'ILS','bank_transfer','TRX-1',timezone('Asia/Jerusalem',now())::date)$$,'42501','step_up_required','aal1 owner cannot confirm payments');
select set_config('request.jwt.claims','{"sub":"71000000-0000-4000-8000-000000000002","session_id":"72000000-0000-4000-8000-000000000002","aal":"aal2"}',true);
select throws_ok($$select public.record_payment_v1('77000000-0000-4000-8000-000000000001','73000000-0000-4000-8000-000000000001',
  '76000000-0000-4000-8000-000000000001',60000,'ILS','bank_transfer','TRX-1',timezone('Asia/Jerusalem',now())::date)$$,'42501','owner_required','non-owner coach cannot confirm payments');

select set_config('request.jwt.claims','{"sub":"71000000-0000-4000-8000-000000000001","session_id":"72000000-0000-4000-8000-000000000011","aal":"aal2"}',true);
select lives_ok($$select public.record_payment_v1('77000000-0000-4000-8000-000000000001','73000000-0000-4000-8000-000000000001',
  '76000000-0000-4000-8000-000000000001',60000,'ILS','bank_transfer','TRX-1',timezone('Asia/Jerusalem',now())::date)$$,'owner with step-up records a payment');
select lives_ok($$select public.record_payment_v1('77000000-0000-4000-8000-000000000001','73000000-0000-4000-8000-000000000001',
  '76000000-0000-4000-8000-000000000001',60000,'ILS','bank_transfer','TRX-1',timezone('Asia/Jerusalem',now())::date)$$,'payment replay is idempotent');
select throws_ok($$select public.record_payment_v1('77000000-0000-4000-8000-000000000001','73000000-0000-4000-8000-000000000001',
  '76000000-0000-4000-8000-000000000001',70000,'ILS','bank_transfer','TRX-1',timezone('Asia/Jerusalem',now())::date)$$,'23505','payment_request_conflict','same id different amount conflicts');
select throws_ok($$select public.record_payment_v1('77000000-0000-4000-8000-000000000002','73000000-0000-4000-8000-000000000001',
  null,60000,'ILS','bank_transfer','TRX-1',timezone('Asia/Jerusalem',now())::date)$$,'23505','duplicate_external_receipt','duplicate external receipt rejected');
select throws_ok($$select public.record_payment_v1('77000000-0000-4000-8000-000000000003','73000000-0000-4000-8000-000000000001',
  null,60000,'ILS','card_external','4580123412341234',timezone('Asia/Jerusalem',now())::date)$$,'22023','invalid_payment_input','card-number-like reference rejected');
select throws_ok($$select public.record_payment_v1('77000000-0000-4000-8000-000000000004','73000000-0000-4000-8000-000000000001',
  '76000000-0000-4000-8000-000000000001',60000,'USD','cash',null,timezone('Asia/Jerusalem',now())::date)$$,'22023','membership_mismatch','currency must match the membership snapshot');

select lives_ok($$select public.record_refund_v1('78000000-0000-4000-8000-000000000001','77000000-0000-4000-8000-000000000001',20000,timezone('Asia/Jerusalem',now())::date,'partial')$$,'partial refund');
select throws_ok($$select public.record_refund_v1('78000000-0000-4000-8000-000000000002','77000000-0000-4000-8000-000000000001',40001,timezone('Asia/Jerusalem',now())::date,'too much')$$,
  '22023','refund_exceeds_payment','refund beyond received amount rejected');
select throws_ok($$select public.reverse_ledger_entry_v1('payment','77000000-0000-4000-8000-000000000001','entered wrong')$$,'55000','reverse_refunds_first','refunds must be reversed first');
select lives_ok($$select public.reverse_ledger_entry_v1('refund','78000000-0000-4000-8000-000000000001','entered wrong')$$,'refund reversal');
select is((public.reverse_ledger_entry_v1('payment','77000000-0000-4000-8000-000000000001','entered wrong')->>'status'),'reversed','payment reversal keeps the row');

reset role;
select throws_ok($$update public.payment_records set amount_minor=1 where id='77000000-0000-4000-8000-000000000001'$$,'55000','ledger_immutable','ledger rows cannot be edited');
select throws_ok($$insert into or_private.payment_provider_settings(provider,enabled) values ('anyprovider',true)$$,'23514',null,'provider cannot be enabled before approval');

select * from finish();
rollback;
