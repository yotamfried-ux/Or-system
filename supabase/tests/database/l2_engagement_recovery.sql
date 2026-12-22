-- Test a missed run, an aborted worker, and both sides of the 500-questionnaire
-- batch boundary. All fixture rows are private to this transaction.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
set local time zone 'UTC';
select plan(15);
select ok(not has_function_privilege('authenticated','or_private.engagement_members(timestamptz)','execute'),'the scheduler membership projection is private');

create temp table people as
  select n, gen_random_uuid() trainee, gen_random_uuid() rel,
         'f1260000-0000-4000-8000-000000000001'::uuid coach, or_private.today() d
  from generate_series(1,508) n;
insert into auth.users(id,email)
select distinct coach,'late-cron-coach@example.invalid' from people
union all select trainee,trainee::text||'@example.invalid' from people;
update profiles set role='coach' where id=(select coach from people limit 1);
insert into coach_trainees(id,coach_id,trainee_id,active,closed_at)
select rel,coach,trainee,n<>508,case when n=508 then now() end from people;
insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months)
select rel,case when n<=501 or n in (506,507) then 'premium' else 'basic' end,
       d-60,case when n=505 then d else d+30 end,3
from people where n<>504;
insert into membership_freezes(id,membership_id,starts_on,ends_on)
select gen_random_uuid(),m.id,d-1,d+2 from people join memberships m on m.relationship_id=rel where n=503;
insert into checkin_schedules(coach_id,tier,cadence,anchor_date,local_time,timezone,overdue_after_hours,effective_at)
select distinct coach,'premium','weekly',d-56,time '08:00','Asia/Jerusalem',24,now()-interval '60 days' from people;
insert into checkin_schedules(coach_id,relationship_id,cadence,anchor_date,local_time,timezone,
  overdue_after_hours,effective_at,enabled,also_monthly)
select coach,rel,case when n=507 then 'weekly' else 'monthly' end,d,time '08:00','Asia/Jerusalem',
       24,now()-interval '1 day',n<>506,n=507 from people where n>501;
create temp table probe as select (or_private.today()+time '12:00') at time zone 'Asia/Jerusalem' t;
savepoint interrupted;
do $$begin perform or_private.run_engagement_jobs((select t from probe)); end$$;
rollback to interrupted;
select is((select count(*) from checkins join people on rel=relationship_id),0::bigint,'abort rolls back generated forms');
select is((select count(*) from notifications join people on rel=relationship_id),0::bigint,'abort also rolls back notifications');
select is((or_private.run_engagement_jobs((select t from probe))->>'checkins_created')::int,500,'first run is bounded');
select is((or_private.run_engagement_jobs((select t from probe))->>'checkins_created')::int,4,'next run completes the eligible tail');
select is((or_private.run_engagement_jobs((select t from probe))->>'checkins_created')::int,0,'duplicate work is harmless');
select is((select count(*) from checkins join people on rel=relationship_id where n<=501 and scheduled_date=d and period_start=d-7),
  501::bigint,'long outage recovers only the latest weekly slot for every eligible account');
select is((select count(*) from checkins join people on rel=relationship_id where n=507),2::bigint,'same-day premium monthly and weekly forms both survive');
select is((select count(*) from checkins join people on rel=relationship_id where n=502),1::bigint,'active basic override runs once');
select is((select count(*) from checkins join people on rel=relationship_id where n in (503,504,505,506,508)),
  0::bigint,'a personal schedule never bypasses frozen, absent or expired service, disabled schedules or inactive relationships');
select is((select count(*) from notifications join people on rel=relationship_id where kind='checkin_due'),
  504::bigint,'one notification per eligible form');
insert into membership_freezes(id,membership_id,starts_on,ends_on)
select gen_random_uuid(),m.id,d,d+2 from people join memberships m on m.relationship_id=rel where n=502;
select is((or_private.run_engagement_jobs((select t+interval '25 hours' from probe))->>'checkins_overdue')::int,500,'overdue recovery is also bounded');
select is((or_private.run_engagement_jobs((select t+interval '25 hours' from probe))->>'checkins_overdue')::int,3,'remaining due forms exclude newly frozen relationship');
select is((select status from checkins join people on rel=relationship_id where n=502),'pending','freezing stops overdue escalation and preserves the existing form');
select is((select count(*) from notifications join people on rel=relationship_id where kind='checkin_overdue'),
  503::bigint,'no duplicate or unentitled escalation reaches the coach');
select * from finish();
rollback;
