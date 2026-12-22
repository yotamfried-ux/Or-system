begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
set local time zone 'America/Los_Angeles';
select plan(39);
select is(or_private.today(),timezone('Asia/Jerusalem',now())::date,'business day independent of client timezone');
-- Transaction-only clock and synthetic holiday. Never publish calendar data.
create or replace function or_private.today() returns date language sql stable set search_path=''
as $$select current_setting('test.day')::date$$;
set local test.day='2026-10-15';
insert into membership_business_days(day,is_business_day)
select d::date,extract(isodow from d) not in (5,6) and d::date<>'2027-04-08'
from generate_series(timestamp '2027-03-01',timestamp '2027-04-15',interval '1 day') d on conflict(day) do update set is_business_day=excluded.is_business_day;
select is(or_private.business_deadline('2027-04-15',14),date '2027-03-25','14 complete business days over DST, Fri/Sat and one closure');
delete from membership_business_days where day='2027-04-10';
select is(or_private.business_deadline('2027-04-15',14),null::date,'even a missing Saturday prevents a guess');
insert into membership_business_days values('2027-04-10',false);

insert into auth.users(id,email) values('a6700000-0000-4000-8000-000000000001','renewal@example.test');
insert into auth.sessions(id,user_id) values('a6700000-0000-4000-8001-000000000001','a6700000-0000-4000-8000-000000000001');
update profiles set role='coach' where id='a6700000-0000-4000-8000-000000000001';
create temporary table cases as
select tier,gen_random_uuid() person,gen_random_uuid() rel,gen_random_uuid() member,
 gen_random_uuid() terms,gen_random_uuid() policy,gen_random_uuid() ticket
from unnest(array['basic','premium','personal','group']) tier;
grant select on cases to authenticated;
insert into auth.users(id,email) select person,tier||'-renew@example.test' from cases;
insert into coach_trainees(id,coach_id,trainee_id) select rel,'a6700000-0000-4000-8000-000000000001',person from cases;
insert into content_versions(id,kind,tier,version,content,approved_at)
 select terms,'terms',tier,67,'{"service_policy":"v2","text":"synthetic","disclaimer":"fixture"}',now() from cases;
insert into consents(relationship_id,content_version_id,signed_name) select rel,terms,'Test Example' from cases;
insert into plans(id,code,tier,title) select policy,'test67_'||tier,tier,tier from cases;
insert into plan_versions(id,plan_id,version,state,price_minor,contract_months,freeze_allowed,
  effective_from,published_at,change_reason)
 select terms,policy,1,'published',12345,6,true,'2026-10-15',now(),'fixture' from cases;
set local role authenticated;
set local request.jwt.claims='{"sub":"a6700000-0000-4000-8000-000000000001","session_id":"a6700000-0000-4000-8001-000000000001","role":"authenticated"}';
select throws_ok(format('select start_membership_from_plan_v1(%L,%L,%L,''2026-10-15'')',rel,member,terms),
 'PT409','membership_policy_unavailable','signed version without approved commercial policy cannot start') from cases where tier='premium';
reset role;
insert into membership_policies(id,terms_id,freeze_max_days,freeze_notice_days,approved_at)
 select policy,terms,14,0,now() from cases;
insert into content_versions(kind,tier,version,content,approved_at)
 select 'terms',tier,68,'{"text":"future","disclaimer":"fixture"}',now()+interval '1 day' from cases;
set local role authenticated;
select is(start_membership_from_plan_v1(rel,member,terms,'2026-10-15')->>'policy_id',policy::text,tier||' skips future version') from cases;
select is(membership_summary_v1(rel)->>'notice_deadline','2027-03-25',tier||' uses 14 days') from cases;
select lives_ok(format('select change_membership_v1(%L,gen_random_uuid(),0,''freeze'',''{"starts_on":"2026-11-01","ends_on":"2026-11-15"}'')',member),
 tier||' 14 days inclusive of first day only') from cases;
select throws_ok(format('select change_membership_v1(%L,gen_random_uuid(),1,''freeze'',''{"starts_on":"2026-12-01","ends_on":"2026-12-02"}'')',member),
 '22023','invalid_freeze_dates',tier||' cumulative 15 denied') from cases;
reset role;
insert into content_versions(kind,tier,version,content,approved_at)
 select 'terms',tier,69,'{"text":"replacement","disclaimer":"fixture"}',now() from cases;
set local role authenticated;
select is(membership_summary_v1(rel)->>'terms_id',terms::text,tier||' preserves signed snapshot after publication') from cases;
select is(change_membership_v1(member,gen_random_uuid(),1,'renew','{"term_months":3}')->>'ends_on','2027-07-15','six months renewed for three')
 from cases where tier='personal';
select throws_ok(format('select change_membership_v1(%L,gen_random_uuid(),2,''freeze'',''{"starts_on":"2027-04-15","ends_on":"2027-04-23"}'')',member),
 '22023','invalid_freeze_dates','renewal now limited to seven days') from cases where tier='personal';
select lives_ok(format('select change_membership_v1(%L,gen_random_uuid(),2,''freeze'',''{"starts_on":"2027-04-15","ends_on":"2027-04-22"}'')',member),
 'renewal has its own seven days') from cases where tier='personal';
set local test.day='2027-03-25';
select is(change_membership_v1(member,ticket,1,'request_cancellation','{}')->>'notice_state','on_time','exact deadline accepted') from cases where tier='group';
set local test.day='2027-03-26';
select is(change_membership_v1(member,ticket,1,'request_cancellation','{}')->>'notice_state','review_required','one day late preserved for review') from cases where tier='basic';
reset role;
delete from membership_business_days where day='2027-04-08';
set local role authenticated;
select is(change_membership_v1(member,ticket,1,'request_cancellation','{}')->>'notice_state','unconfigured','unknown calendar preserves request') from cases where tier='premium';
reset role;
insert into membership_business_days values ('2027-04-08',true);
set local role authenticated;
select is(membership_summary_v1(rel)->>'notice_deadline','2027-03-25','stored deadline unchanged after calendar edits') from cases where tier='group';
select is(membership_summary_v1(rel)->>'notice_deadline',null,'no invented deadline after calendar is filled in') from cases where tier='premium';
select is(change_membership_v1(member,ticket,1,'request_cancellation','{}')->>'notice_state','on_time','lost receipt retry reads original snapshot') from cases where tier='group';
reset role;
set local test.day='2027-04-15';
select or_private.run_membership_jobs(500);
select is(m.status,case when c.tier='group' then 'cancelled' when c.tier='personal' then 'active' else 'expired' end,
 c.tier||' scheduled processing honours original decision') from memberships m join cases c on c.member=m.id;
select is(count(*),2::bigint,'only missing and late requests require review') from notifications n join cases c on c.rel=n.relationship_id where n.kind='membership_review_required';
select is(initial_months,6,'first term not overwritten') from memberships m join cases c on c.member=m.id where c.tier='personal';
select * from finish();
rollback;
