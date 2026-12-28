-- What nobody confirmed is counted nowhere: a price that was never set, periods from before payments were followed, and every new period until the coach answers.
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
 ('b4000000-0000-4000-8000-000000000003','c-personal','personal','אישי'),('b4000000-0000-4000-8000-000000000004','c-premium','premium','פרימיום'),
 ('b4000000-0000-4000-8000-000000000005','c-unset','group','בלי מחיר'),('b4000000-0000-4000-8000-000000000006','c-free','group','חינם');
insert into public.plan_versions(id,plan_id,version,state,price_minor,price_basis,contract_months,effective_from,change_reason,published_at,session_count) values
 (pg_temp.v(1),'b4000000-0000-4000-8000-000000000001',1,'published',59000,null,3,pg_temp.td()-400,'seed',now(),null),
 (pg_temp.v(2),'b4000000-0000-4000-8000-000000000002',1,'published',20000,'month',3,pg_temp.td()-400,'seed',now(),null),
 (pg_temp.v(3),'b4000000-0000-4000-8000-000000000003',1,'published',90000,'term',3,pg_temp.td()-400,'seed',now(),10),
 (pg_temp.v(5),'b4000000-0000-4000-8000-000000000005',1,'published',0,null,3,pg_temp.td()-400,'seed',now(),null),
 (pg_temp.v(6),'b4000000-0000-4000-8000-000000000006',1,'published',0,'term',3,pg_temp.td()-400,'seed',now(),null),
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
grant execute on all functions in schema pg_temp to authenticated;

-- What the migration did on the day it ran, for the memberships that existed.
create function pg_temp.first_day() returns void language sql security definer as $$
  update public.membership_charges c set asked_at = clock_timestamp() from or_private.charge_ledger(or_private.today(), null) l
  where l.charge_id = c.id and c.due_on <= or_private.today() and (l.unknown_reason is not null or l.remaining_minor > 0) $$;
create function pg_temp.has(n int) returns text language sql as $$
  select string_agg(k,',' order by k) from jsonb_each(or_private.charges_page(pg_temp.r(n))) e(k,v) where k in ('open','asked','unknown','credit') and jsonb_array_length(v)>0 $$;
create function pg_temp.debt() returns jsonb language sql as $$
  select or_private.report_overview(pg_temp.td()-5,pg_temp.td(),pg_temp.td()-11,pg_temp.td()-6,pg_temp.td()-5)->'debt' $$;
create function pg_temp.rev(n int, s int default 1) returns int language sql security definer as $$ select revision from public.membership_charges where id=pg_temp.charge(n,s) $$;
create function pg_temp.old_money(n int, amount bigint) returns void language sql security definer as $$
  insert into public.payment_records(id,relationship_id,membership_id,amount_minor,currency,method,received_on,recorded_by,request)
  values(gen_random_uuid(),pg_temp.r(n),pg_temp.m(n),amount,'ILS','cash',pg_temp.td(),'b1000000-0000-4000-8000-000000000001','{}') $$;
grant execute on all functions in schema pg_temp to authenticated;

set local role authenticated;
select pg_temp.actor(1,false);
-- A price that was not set
select lives_ok($$select pg_temp.open(3,5)$$,'a package whose price was never set');
select is(pg_temp.lines(3),'initial no_price ? 0','has no amount');
select is(pg_temp.has(3),'unknown','and waits for one');
select lives_ok($$select pg_temp.open(4,6)$$,'a package that was saved as free');
select is(pg_temp.lines(4),'initial 0 0 0','costs nothing');
select is(pg_temp.has(4),null,'and asks nothing');
select is(or_private.financial_page(pg_temp.td(),pg_temp.td(),'group','{}',true)->'unknown'->>'memberships_without_price','1','only the first has no price');
select lives_ok($$select pg_temp.act(3,'renew')$$,'its renewal');
select ok(pg_temp.lines(3) not like '% 0 0 %','is not free either');
reset role;
select is(or_private.landing_plan_projection('{"plans":[{"code":"c-unset","show_price":true},{"code":"c-free","show_price":true}]}')->0 ? 'price_minor',false,'the public page shows no price that was not set');
select is(or_private.landing_plan_projection('{"plans":[{"code":"c-unset","show_price":true},{"code":"c-free","show_price":true}]}')->1->>'price_minor','0','and shows a free one');

-- Memberships from before
set local role authenticated;
select lives_ok($$select pg_temp.open(n,1) from generate_series(5,10) n$$,'memberships that existed');
select pg_temp.old_money(6,59000);
select pg_temp.old_money(7,10000);
select pg_temp.first_day();
select is(pg_temp.has(5),'asked','one that nothing was recorded for is a question');
select is(pg_temp.has(6),null,'one that was recorded as paid is not');
select is(pg_temp.has(7),'asked','nor is the rest of a partly paid one a debt');
select is(pg_temp.debt()->'sum','{}'::jsonb,'nothing is owed');
select is(pg_temp.debt()->>'people','0','by nobody');
select is((pg_temp.debt()->>'unknown')::int,6,'and the overview says how many are not known');
select is((select x->>'owedSince' from jsonb_array_elements(or_private.contact_facts()->'people') x where x->>'id'=pg_temp.r(5)::text),null,'it is no reason to contact anyone');
select is(pg_temp.balance(5),'unknown_payment ? ?','it has no balance');
select lives_ok($$select pg_temp.open(11,1)$$,'a membership opened from now on');
select is(pg_temp.has(11),'asked','is worked out and waits for the coach too');
select is(pg_temp.debt()->'sum','{}'::jsonb,'so it is no debt');
select is(pg_temp.lines(11),'initial 59000 59000 0','at the price of the package, from its first day');
select lives_ok($$select or_private.charge_owed(pg_temp.charge(11),true)$$,'she confirms that it was not paid');
select is(pg_temp.has(11),'open','and only now it is a debt');
select is(pg_temp.debt()->'sum'->>'ILS','59000','the only one');

-- Answers
select lives_ok($$select pg_temp.pay(1,5,1,59000)$$,'it was received');
select is(pg_temp.has(5),null,'and is settled');
select lives_ok($$select or_private.undo_receipt(pg_temp.p(1))$$,'undone');
select is(pg_temp.has(5),'asked','it is a question again and not a debt');
select lives_ok($$select or_private.dismiss_charge(pg_temp.p(50),pg_temp.charge(5),pg_temp.rev(5))$$,'nothing to collect, without a code');
select lives_ok($$select or_private.dismiss_charge(pg_temp.p(50),pg_temp.charge(5),0)$$,'the same press twice');
select is(pg_temp.lines(5),'initial 0 0 0','costs nothing');
select is(pg_temp.has(5),null,'and is settled');
select lives_ok($$select or_private.undo_charge_change(pg_temp.p(50))$$,'undone too');
select is(pg_temp.has(5),'asked','a question again');
select lives_ok($$select or_private.dismiss_charge(pg_temp.p(51),pg_temp.charge(7),pg_temp.rev(7))$$,'the rest of a partly paid one');
select is(pg_temp.lines(7),'initial 10000 0 0','leaves what was paid');
select is(pg_temp.balance(7),'known 0 0','without debt or credit');
select throws_ok($$select or_private.dismiss_charge(pg_temp.p(53),pg_temp.charge(11),pg_temp.rev(11))$$,'40001','charge_changed','and a real debt never is');
select lives_ok($$select or_private.charge_owed(pg_temp.charge(8),true)$$,'not paid yet');
select is(pg_temp.has(8),'open','is a debt from here on');
select lives_ok($$select or_private.charge_owed(pg_temp.charge(8),false)$$,'taken back');
select is(pg_temp.has(8),'asked','is a question');
select throws_ok($$select or_private.charge_owed(gen_random_uuid(),false)$$,'42501','charge_unavailable','an unknown charge is refused');
select lives_ok($$select pg_temp.open(12,2)$$,'a monthly package');
select is(jsonb_array_length(or_private.charges_page(pg_temp.r(12))->'asked'),1,'only the month that began waits for an answer');
select is(jsonb_array_length(or_private.charges_page(pg_temp.r(12))->'soon'),2,'the next ones are shown as coming');
select lives_ok($$select or_private.charge_owed(pg_temp.charge(12),true)$$,'after the answer');
select is(pg_temp.balance(12),'known 20000 0','the balance is known, whatever comes later');
select pg_temp.actor(1,true);
select lives_ok($$select pg_temp.open(13,1)$$,'another package');
select lives_ok($$select or_private.adjust_charge(pg_temp.p(60),pg_temp.charge(13),0,50000,false,'סוכם אחרת')$$,'whose sum she corrects');
select is(pg_temp.has(13),'asked','still waits to hear whether it was paid');
select is(pg_temp.lines(13),'initial 50000 50000 0','at her sum');
select lives_ok($$select or_private.undo_charge_change(pg_temp.p(60))$$,'taken back');
select is(pg_temp.lines(13),'initial 59000 59000 0','it is the price of the package again');
select lives_ok($$select or_private.charge_owed(pg_temp.charge(13),true)$$,'she says that it was not paid');
select lives_ok($$select or_private.adjust_charge(pg_temp.p(61),pg_temp.charge(13),pg_temp.rev(13),40000,false,'הנחה')$$,'and corrects a sum that is owed');
select is(pg_temp.has(13),'open','which stays owed');
select pg_temp.actor(1,true);
select lives_ok($$select public.record_payment_v1(gen_random_uuid(),pg_temp.r(9),pg_temp.m(9),20000,'ILS','cash',null,pg_temp.td())$$,'a part of it was received');
select is(pg_temp.has(9),'open','so the rest is owed');
select is(pg_temp.lines(9),'initial 59000 39000 0','as a sum');
select lives_ok($$select pg_temp.pay(2,10,1,59000)$$,'one was received');
select lives_ok($$select public.record_refund_v1(gen_random_uuid(),pg_temp.p(2),59000,pg_temp.td(),'x')$$,'and given back');
select is(pg_temp.has(10),'open','it was answered once, so it is a debt');
select pg_temp.actor(2,true);
select throws_ok($$select or_private.dismiss_charge(pg_temp.p(54),pg_temp.charge(8),0)$$,'42501','owner_required','another coach cannot answer');
select throws_ok($$select or_private.charge_owed(pg_temp.charge(8),true)$$,'42501','owner_required','in either way');
select * from finish();
rollback;
