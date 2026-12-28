-- Expected charges: every period once, at the agreed price, and never a guessed amount.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
select no_plan();
create function pg_temp.td() returns date language sql stable as $$ select timezone('Asia/Jerusalem',now())::date $$;
create function pg_temp.r(n int) returns uuid language sql immutable as $$ select ('b3000000-0000-4000-8000-0000000000'||lpad(n::text,2,'0'))::uuid $$;
create function pg_temp.m(n int) returns uuid language sql immutable as $$ select ('b6000000-0000-4000-8000-0000000000'||lpad(n::text,2,'0'))::uuid $$;
create function pg_temp.v(n int) returns uuid language sql immutable as $$ select ('b5000000-0000-4000-8000-0000000000'||lpad(n::text,2,'0'))::uuid $$;
create function pg_temp.p(n int) returns uuid language sql immutable as $$ select ('b7000000-0000-4000-8000-0000000000'||lpad(n::text,2,'0'))::uuid $$;
insert into auth.users(id,email,email_confirmed_at) select ('b1000000-0000-4000-8000-0000000000'||lpad(n::text,2,'0'))::uuid,'c'||n||'@example.test',now() from generate_series(1,14) n;
update public.profiles set role='coach' where id in ('b1000000-0000-4000-8000-000000000001','b1000000-0000-4000-8000-000000000002');
insert into auth.sessions(id,user_id,aal) select ('b2000000-0000-4000-8000-0000000000'||lpad(n::text,2,'0'))::uuid,('b1000000-0000-4000-8000-0000000000'||lpad(n::text,2,'0'))::uuid,'aal2' from generate_series(1,3) n;
insert into or_private.owner_grants(profile_id) values ('b1000000-0000-4000-8000-000000000001');
insert into public.coach_trainees(id,coach_id,trainee_id) select pg_temp.r(n),'b1000000-0000-4000-8000-000000000001',('b1000000-0000-4000-8000-0000000000'||lpad(n::text,2,'0'))::uuid from generate_series(3,14) n;
insert into public.plans(id,code,tier,title) values
 ('b4000000-0000-4000-8000-000000000001','c-basic-old','basic','ישן'),('b4000000-0000-4000-8000-000000000002','c-basic-month','basic','חודשי'),
 ('b4000000-0000-4000-8000-000000000003','c-personal','personal','אישי'),('b4000000-0000-4000-8000-000000000004','c-premium','premium','פרימיום');
insert into public.plan_versions(id,plan_id,version,state,price_minor,price_basis,contract_months,effective_from,change_reason,published_at,session_count) values
 (pg_temp.v(1),'b4000000-0000-4000-8000-000000000001',1,'published',59000,null,3,pg_temp.td()-400,'seed',now(),null),
 (pg_temp.v(2),'b4000000-0000-4000-8000-000000000002',1,'published',20000,'month',3,pg_temp.td()-400,'seed',now(),null),
 (pg_temp.v(3),'b4000000-0000-4000-8000-000000000003',1,'published',90000,'term',3,pg_temp.td()-400,'seed',now(),10),
 (pg_temp.v(4),'b4000000-0000-4000-8000-000000000004',1,'published',30000,'month',3,pg_temp.td()-400,'seed',now(),null);
create function pg_temp.actor(n int, code boolean) returns void language sql as $$
  select set_config('request.jwt.claims',(jsonb_build_object('sub','b1000000-0000-4000-8000-0000000000'||lpad(n::text,2,'0'),'session_id','b2000000-0000-4000-8000-0000000000'||lpad(n::text,2,'0'),'aal',case when code then 'aal2' else 'aal1' end)
    ||case when code then jsonb_build_object('amr',jsonb_build_array(jsonb_build_object('method','totp','timestamp',extract(epoch from now())::bigint))) else '{}' end)::text,true) $$;
create function pg_temp.open(n int, v int, starts int default 0) returns jsonb language sql as $$
  select public.start_membership_from_plan_v1(pg_temp.r(n),pg_temp.m(n),pg_temp.v(v),pg_temp.td()+starts) $$;
create function pg_temp.act(n int, action text, payload jsonb default '{}') returns jsonb language sql as $$
  select public.change_membership_v1(pg_temp.m(n),gen_random_uuid(),(select revision from public.memberships where id=pg_temp.m(n)),action,payload) $$;
-- "kind amount remaining due" of every charge, in order.
create function pg_temp.lines(n int, at int default 0) returns text language sql security definer as $$
  select string_agg(l.kind||' '||coalesce(l.amount_minor::text,l.unknown_reason)||' '||coalesce(l.remaining_minor::text,'?')||' '||(l.due_on-pg_temp.td()),', ' order by l.due_on,l.seq)
  from or_private.charge_ledger(pg_temp.td()+at,pg_temp.r(n)) l $$;
create function pg_temp.balance(n int) returns text language sql security definer as $$
  select string_agg(balance_status||' '||coalesce(outstanding_minor::text,'?')||' '||coalesce(credit_minor::text,'?'),', ' order by balance_status,outstanding_minor)
  from or_private.membership_balances_internal(pg_temp.td()) where relationship_id=pg_temp.r(n) $$;
create function pg_temp.charge(n int, s int default 1) returns uuid language sql security definer as $$
  select id from public.membership_charges where membership_id=pg_temp.m(n) and seq=s $$;
create function pg_temp.pay(pay int, n int, s int, expected bigint, method text default 'bit') returns jsonb language sql as $$
  select or_private.confirm_charge(pg_temp.p(pay),pg_temp.charge(n,s),expected,method,pg_temp.td()) $$;
-- The coach confirms that the periods that began were not paid yet. Until then they are no debt.
create function pg_temp.confirm_unpaid(n int) returns void language sql security definer as $$
  update public.membership_charges set owed_at=clock_timestamp() where relationship_id=pg_temp.r(n) and due_on<=pg_temp.td() and amount_minor>0 and cancelled_at is null $$;
grant execute on all functions in schema pg_temp to authenticated;

set local role authenticated;
select pg_temp.actor(1,false);
-- Opening
select lives_ok($$select pg_temp.open(3,1)$$,'a membership with a price for the package');
select is(pg_temp.lines(3),'initial 59000 59000 0','is one charge, due on the first day');
select is(pg_temp.balance(3),'unknown_payment ? ?','which is no debt before the coach confirms it');
select pg_temp.confirm_unpaid(3);
select is(pg_temp.balance(3),'known 59000 0','and one debt');
select lives_ok($$select pg_temp.open(4,2)$$,'a monthly price');
select is((select count(*)::int from jsonb_array_elements(or_private.charges_page(pg_temp.r(4))->'soon')),2,'is one charge a month');
select pg_temp.confirm_unpaid(4);
select is(pg_temp.balance(4),'known 20000 0','of which only the month that began is owed');
select lives_ok($$select pg_temp.open(5,3,5)$$,'a membership that starts next week');
select is(jsonb_array_length(or_private.charges_page(pg_temp.r(5))->'open'),0,'owes nothing yet');
select is(jsonb_array_length(or_private.charges_page(pg_temp.r(5))->'soon'),1,'and is shown as coming');

-- Confirming
select throws_ok($$select pg_temp.pay(1,3,1,58900)$$,'40001','charge_changed','another amount is not the short way');
select throws_ok($$select public.record_payment_v1(pg_temp.p(1),pg_temp.r(3),pg_temp.m(3),58900,'ILS','cash',null,pg_temp.td())$$,'42501','step_up_required','another amount asks for the code');
select lives_ok($$select pg_temp.pay(1,3,1,59000)$$,'the expected amount needs no code');
select lives_ok($$select pg_temp.pay(1,3,1,59000)$$,'a second press of the same button changes nothing');
select throws_ok($$select pg_temp.pay(1,3,1,59000,'cash')$$,'23505','payment_request_conflict','the same press cannot carry other details');
select throws_ok($$select pg_temp.pay(2,3,1,59000)$$,'55000','charge_already_paid','a second device is told that it was already received');
select is(pg_temp.balance(3),'known 0 0','the debt is closed once');
select is(jsonb_array_length(or_private.charges_page(pg_temp.r(3))->'open'),0,'and leaves the list');
select throws_ok($$select or_private.confirm_charge(pg_temp.p(3),pg_temp.charge(4),20000,'bit',pg_temp.td()+1)$$,'22023','invalid_payment_input','a payment is not from tomorrow');
select throws_ok($$select or_private.confirm_charge(pg_temp.p(3),gen_random_uuid(),20000,'bit',pg_temp.td())$$,'42501','charge_unavailable','an unknown charge is refused');
select lives_ok($$select or_private.undo_receipt(pg_temp.p(1))$$,'a press can be taken back without a code');
select lives_ok($$select or_private.undo_receipt(pg_temp.p(1))$$,'once is enough');
select is(pg_temp.balance(3),'known 59000 0','the debt is back');
select throws_ok($$select public.reverse_ledger_entry_v1('payment',pg_temp.p(1),'x')$$,'42501','step_up_required','the ordinary cancellation still asks for the code');
select lives_ok($$select pg_temp.pay(4,3,1,59000)$$,'and it can be received again');
reset role;
set session_replication_role=replica;
update public.payment_records set recorded_at=now()-interval '11 minutes' where id=pg_temp.p(4);
set session_replication_role=origin;
set local role authenticated;
select throws_ok($$select or_private.undo_receipt(pg_temp.p(4))$$,'55000','undo_expired','ten minutes later it is a cancellation');
select pg_temp.actor(1,true);
select lives_ok($$select public.record_refund_v1(gen_random_uuid(),pg_temp.p(4),9000,pg_temp.td(),'part')$$,'a partial refund with a code');
select is(pg_temp.lines(3),'initial 59000 9000 0','opens the same charge for the part that went back');
select lives_ok($$select pg_temp.pay(5,3,1,9000)$$,'and the rest is again one press');
select throws_ok($$select or_private.undo_receipt(pg_temp.p(4))$$,'55000','undo_expired','a payment with a refund stays');

-- Other amounts: the oldest charge first
select lives_ok($$select public.record_payment_v1(pg_temp.p(10),pg_temp.r(4),pg_temp.m(4),25000,'ILS','cash',null,pg_temp.td())$$,'more than this month');
select is(split_part(pg_temp.lines(4),', ',1),'initial 20000 0 0','covers this month');
select is((or_private.charges_page(pg_temp.r(4))->'soon'->0->>'remaining_minor'),'15000','and part of the next one');
select is(pg_temp.balance(4),'known 0 0','a payment ahead of time is not a credit');
select lives_ok($$select public.record_payment_v1(pg_temp.p(11),pg_temp.r(4),pg_temp.m(4),36000,'ILS','cash',null,pg_temp.td())$$,'more than the whole package');
select is(pg_temp.balance(4),'known 0 1000','is a credit');

-- Renewal
select lives_ok($$select pg_temp.act(4,'renew')$$,'renewing a monthly price');
reset role;
select is((select amount_minor::text||' '||kind||' '||(period_to=(select ends_on from public.memberships where id=pg_temp.m(4)))::text from public.membership_charges where membership_id=pg_temp.m(4) and seq=4),'20000 renewal true','adds the next month at the agreed price');
set local role authenticated;
select lives_ok($$select pg_temp.act(3,'renew')$$,'renewing a package whose monthly price is not known');
reset role;
select is((select coalesce(amount_minor::text,unknown_reason)||(period_from=(select initial.period_to from public.membership_charges initial where initial.membership_id=pg_temp.m(3) and seq=1))::text from public.membership_charges where membership_id=pg_temp.m(3) and seq=2),'renewal_pricetrue','leaves the amount open');
set local role authenticated;
select throws_ok($$select pg_temp.pay(12,3,2,0)$$,'55000','charge_amount_unknown','an open amount is not confirmed by a press');
select is(jsonb_array_length(or_private.charges_page(pg_temp.r(3))->'unknown'),1,'it is listed for a decision');
select pg_temp.actor(1,false);
select throws_ok($$select or_private.adjust_charge(gen_random_uuid(),pg_temp.charge(3,2),0,19000,true,'סוכם')$$,'42501','step_up_required','setting an amount asks for the code');
select pg_temp.actor(1,true);
select throws_ok($$select or_private.adjust_charge(gen_random_uuid(),pg_temp.charge(3,2),4,19000,true,'סוכם')$$,'40001','charge_changed','a stale screen cannot set it');
select throws_ok($$select or_private.adjust_charge(gen_random_uuid(),pg_temp.charge(3,2),0,19000,true,' ')$$,'22023','invalid_charge_change','a reason is needed');
select lives_ok($$select or_private.adjust_charge(pg_temp.p(20),pg_temp.charge(3,2),0,19000,true,'סוכם')$$,'the amount is set, also for the next renewals');
select lives_ok($$select or_private.adjust_charge(pg_temp.p(20),pg_temp.charge(3,2),0,19000,true,'סוכם')$$,'twice is once');
select lives_ok($$select pg_temp.act(3,'renew')$$,'the next renewal');
reset role;
select is((select amount_minor from public.membership_charges where membership_id=pg_temp.m(3) and seq=3),19000::bigint,'knows its amount');
set local role authenticated;
select lives_ok($$select or_private.undo_charge_change(pg_temp.p(20))$$,'the decision can be taken back');
reset role;
select is((select coalesce(amount_minor::text,unknown_reason) from public.membership_charges where membership_id=pg_temp.m(3) and seq=2),'renewal_price','and the amount is open again');
select is((select renewal_price_minor from public.memberships where id=pg_temp.m(3)),null,'also for the next renewals');
set local role authenticated;
select lives_ok($$select pg_temp.open(6,3)$$,'a package of three months');
select lives_ok($$select pg_temp.act(6,'renew')$$,'renewed for the same length');
reset role;
select is((select amount_minor from public.membership_charges where membership_id=pg_temp.m(6) and seq=2),90000::bigint,'costs the agreed price again');
-- The automatic renewal writes its own event.
update public.memberships set ends_on=(ends_on+interval '1 month')::date where id=pg_temp.m(4);
insert into public.membership_events(membership_id,relationship_id,kind,data) select id,relationship_id,'renewed',jsonb_build_object('previous_ends_on',(select max(period_to) from public.membership_charges where membership_id=pg_temp.m(4)),'ends_on',ends_on) from public.memberships where id=pg_temp.m(4);
select is((select amount_minor||' '||count(*) over() from public.membership_charges where membership_id=pg_temp.m(4) order by seq desc limit 1),'20000 5','an automatic renewal adds one charge');

-- Freeze
set local role authenticated;
select lives_ok($$select pg_temp.open(7,2)$$,'a monthly membership to freeze');
reset role;
insert into public.membership_freezes(id,membership_id,starts_on,ends_on) values (pg_temp.p(30),pg_temp.m(7),pg_temp.td()+40,pg_temp.td()+50);
update public.memberships set ends_on=ends_on+10 where id=pg_temp.m(7);
create temp table was as select seq,period_from,period_to,due_on from public.membership_charges where membership_id=pg_temp.m(7);
insert into public.membership_events(membership_id,relationship_id,kind,data) values (pg_temp.m(7),pg_temp.r(7),'freeze_scheduled',jsonb_build_object('starts_on',pg_temp.td()+40,'ends_on',pg_temp.td()+50));
select is((select string_agg((c.due_on-w.due_on)||'/'||(c.period_to-w.period_to),' ' order by seq) from public.membership_charges c join was w using(seq) where membership_id=pg_temp.m(7)),'0/0 0/10 10/10','a freeze moves only what comes after it');
update public.membership_freezes set cancelled_at=now() where id=pg_temp.p(30);
update public.memberships set ends_on=ends_on-10 where id=pg_temp.m(7);
insert into public.membership_events(membership_id,relationship_id,kind,data) values (pg_temp.m(7),pg_temp.r(7),'freeze_revoked',jsonb_build_object('freeze_id',pg_temp.p(30)));
select is((select count(*)::int from public.membership_charges c join was w using(seq,period_from,period_to,due_on) where membership_id=pg_temp.m(7)),3,'taking it back restores the dates');
select is((select count(*)::int from public.membership_charges where membership_id=pg_temp.m(7)),3,'a freeze never adds a charge');

-- Change of package
set local role authenticated;
select lives_ok($$select pg_temp.open(8,3,-20)$$,'a package in its first weeks');
select lives_ok($$select public.change_membership_to_plan_v1(pg_temp.m(8),gen_random_uuid(),0,pg_temp.m(18),pg_temp.v(4))$$,'is replaced');
select pg_temp.confirm_unpaid(8);
select is(pg_temp.balance(8),'known 30000 0, unknown_tier_change ? ?','the new package is owed, the old one waits for a decision');
select is((or_private.charges_page(pg_temp.r(8))->'unknown'->0->>'agreed_minor'),'90000','which shows what had been agreed');
select lives_ok($$select or_private.adjust_charge(pg_temp.p(40),pg_temp.charge(8),(select (x->>'revision')::int from jsonb_array_elements(or_private.charges_page(pg_temp.r(8))->'unknown') x),0,false,'עברה מסלול')$$,'nothing to pay');
select is(pg_temp.balance(8),'known 0 0, known 30000 0','closes it');
select lives_ok($$select pg_temp.open(9,2,-20)$$,'a monthly membership in its first month');
select lives_ok($$select public.change_membership_to_plan_v1(pg_temp.m(9),gen_random_uuid(),0,pg_temp.m(19),pg_temp.v(3))$$,'is replaced');
select pg_temp.confirm_unpaid(9);
select is(pg_temp.balance(9),'known 20000 0, known 90000 0','the month that began stays owed and the later months fall away');

-- End of coaching
select lives_ok($$select pg_temp.open(10,2,-35)$$,'a monthly membership in its second month');
reset role;
update public.coach_trainees set active=false,closed_at=now() where id=pg_temp.r(10);
select pg_temp.confirm_unpaid(10);
select is(pg_temp.balance(10),'known 40000 0','after the coaching ended the months that began are owed');
select is((select count(*)::int from or_private.charge_ledger(pg_temp.td()+60,pg_temp.r(10))),2,'and nothing new falls due');

-- Without a price, and history
insert into public.memberships(id,relationship_id,tier,starts_on,ends_on,initial_months) values (pg_temp.m(11),pg_temp.r(11),'basic',pg_temp.td(),pg_temp.td()+90,3);
select is(pg_temp.lines(11),'initial no_price ? 0','a membership without a price has no invented amount');
select is(pg_temp.balance(11),null,'and no balance');
set local role authenticated;
select pg_temp.actor(2,true);
select throws_ok($$select or_private.charges_page()$$,'42501','owner_required','another coach sees no charges');
select throws_ok($$select pg_temp.pay(50,6,1,90000)$$,'42501','owner_required','and confirms none');
select throws_ok($$select or_private.adjust_charge(gen_random_uuid(),pg_temp.charge(6),0,1,false,'x')$$,'42501','owner_required','and sets none');
select throws_ok($$select or_private.undo_receipt(pg_temp.p(5))$$,'42501','owner_required','and takes none back');
select throws_ok($$select * from public.membership_charges$$,'42501',null,'the table is not readable');
select pg_temp.actor(3,false);
select throws_ok($$select or_private.charges_page()$$,'42501','owner_required','a trainee sees no charges');
select * from finish();
rollback;
