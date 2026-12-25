-- One calculation for the overview, the rows behind it and the Excel file, and the facts of "who to contact".
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
select no_plan();
create function pg_temp.td() returns date language sql stable as $$ select timezone('Asia/Jerusalem',now())::date $$;
create function pg_temp.u(k text, n int) returns uuid language sql immutable as $$ select ('d'||k||'000000-0000-4000-8000-0000000000'||lpad(n::text,2,'0'))::uuid $$;
create function pg_temp.noon(d int) returns timestamptz language sql stable as $$ select timezone('Asia/Jerusalem',(pg_temp.td()+d)::timestamp+interval '1 minute') $$;
insert into auth.users(id,email,email_confirmed_at) select pg_temp.u('1',n),'rep'||n||'@example.test',now() from generate_series(1,12) n;
update public.profiles set role='coach' where id in (pg_temp.u('1',1),pg_temp.u('1',2));
update public.profiles p set display_name=chr(64+n) from generate_series(3,12) n where p.id=pg_temp.u('1',n);
insert into auth.sessions(id,user_id,aal) select pg_temp.u('2',n),pg_temp.u('1',n),'aal1' from generate_series(1,3) n;
insert into or_private.owner_grants(profile_id) values (pg_temp.u('1',1));
-- C..L of the owner, and one trainee of another coach.
insert into public.coach_trainees(id,coach_id,trainee_id,created_at) select pg_temp.u('3',n),pg_temp.u('1',case when n=12 then 2 else 1 end),pg_temp.u('1',n),pg_temp.noon(-300) from generate_series(3,12) n;
insert into public.plans(id,code,tier,title) values (pg_temp.u('4',1),'rep','basic','חודשי');
insert into public.plan_versions(id,plan_id,version,state,price_minor,price_basis,contract_months,effective_from,change_reason,published_at)
  values (pg_temp.u('5',1),pg_temp.u('4',1),1,'published',10000,'term',3,pg_temp.td()-400,'seed',now());
insert into public.memberships(id,relationship_id,tier,starts_on,ends_on,initial_months,status,plan_version_id,price_minor,currency)
select pg_temp.u('6',m),pg_temp.u('3',r),'basic',pg_temp.td()+a,pg_temp.td()+b,3,s,pg_temp.u('5',1),10000,'ILS' from (values
  (1,3,-200,-100,'expired'),(2,3,-100,60,'active'),     -- C: on and on
  (3,4,-10,80,'active'),                                 -- D: joined ten days ago
  (4,5,-95,-5,'expired'),                                -- E: left five days ago
  (5,6,-95,-5,'expired'),(6,6,-4,86,'active'),           -- F: back after a day
  (7,7,-85,5,'active'),                                  -- G: ends in five days
  (8,8,-85,15,'active'),                                 -- H: ends in fifteen days
  (10,9,-40,50,'changed'),(11,9,-20,70,'active'),        -- I: moved to another package
  (12,10,-30,60,'active'),                               -- J: closed a week ago
  (13,11,10,100,'active')) x(m,r,a,b,s);                 -- K: starts in ten days
insert into public.membership_events(membership_id,relationship_id,kind,occurred_at) values (pg_temp.u('6',10),pg_temp.u('3',9),'changed',pg_temp.noon(-20));
insert into public.membership_freezes(id,membership_id,starts_on,ends_on) values (gen_random_uuid(),pg_temp.u('6',2),pg_temp.td()-2,pg_temp.td()+3);
update public.coach_trainees set active=false,closed_at=pg_temp.noon(-7) where id=pg_temp.u('3',10);
insert into public.payment_records(id,relationship_id,membership_id,amount_minor,currency,method,received_on,recorded_by,external_reference,note,request,reversed_at,reversed_by,reversal_reason)
select pg_temp.u('7',p),pg_temp.u('3',r),pg_temp.u('6',m),a,c,'bit',pg_temp.td()+d,pg_temp.u('1',1),'REF'||p,'secret note','{}',case when rev then now() end,case when rev then pg_temp.u('1',1) end,case when rev then 'mistake' end from (values
  (1,3,2,10000,'ILS',-9,false),(2,4,3,7000,'ILS',-9,false),(3,4,3,5000,'ILS',-8,true),(4,7,7,4000,'USD',-8,false),(5,5,4,10000,'ILS',-60,false)) x(p,r,m,a,c,d,rev);
insert into public.payment_refunds(id,payment_id,amount_minor,refunded_on,reason,recorded_by,request) values
  (pg_temp.u('8',1),pg_temp.u('7',1),2500,pg_temp.td()-7,'secret reason',pg_temp.u('1',1),'{}');
set session_replication_role=replica;
insert into public.programs(id,coach_id,name,latest_version) values (pg_temp.u('9',1),pg_temp.u('1',1),'x',1);
insert into public.program_assignments(id,relationship_id,program_id,program_version,assigned_at) select pg_temp.u('a',n),pg_temp.u('3',n),pg_temp.u('9',1),1,pg_temp.noon(-90) from (values (3),(4),(7)) x(n);
insert into public.calendar_workouts(id,relationship_id,assignment_id,workout_key,scheduled_at,time_zone,state,kind)
select gen_random_uuid(),pg_temp.u('3',r),pg_temp.u('a',r),'A',pg_temp.noon(d),'Asia/Jerusalem',s,'coach' from (values
  (3,-9,'completed'),(3,-8,'partial'),(3,-7,'planned'),(3,-6,'cancelled'),(3,2,'planned'),(4,-5,'completed'),(4,-4,'in_progress'),(7,-3,'planned'),(7,-1,'planned'),(3,-40,'completed')) x(r,d,s);
set session_replication_role=origin;
create function pg_temp.actor(n int) returns void language sql as $$
  select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.u('1',n),'session_id',pg_temp.u('2',n),'aal','aal1')::text,true) $$;
create function pg_temp.over(a int default -10, b int default 0) returns jsonb language sql as $$
  select or_private.report_overview(pg_temp.td()+a,pg_temp.td()+b,pg_temp.td()+a-61,pg_temp.td()+b-55,pg_temp.td()-60) $$;
create function pg_temp.rows(k text, a int default -10, b int default 0) returns jsonb language sql as $$
  select or_private.report_list(k,pg_temp.td()+a,pg_temp.td()+b) $$;
create function pg_temp.names(k text, a int default -10, b int default 0) returns text language sql as $$
  select string_agg(x->>'name','' order by x->>'name') from jsonb_array_elements(pg_temp.rows(k,a,b)->'rows') x $$;
create function pg_temp.book(cols text[] default array['clients','payments','workouts']) returns jsonb language sql security definer set search_path='' as $$
  select or_private.workbook_data('business',jsonb_build_object('from',pg_temp.td()-10,'to',pg_temp.td()),cols) $$;
create function pg_temp.fact(n int) returns jsonb language sql as $$
  select x from jsonb_array_elements(or_private.contact_facts()->'people') x where x->>'id'=pg_temp.u('3',n)::text $$;
create function pg_temp.closed(dates jsonb) returns date[] language plpgsql security definer set search_path='' as $$
begin
  insert into public.business_setting_versions(id,category,version,state,settings,effective_from,published_at,change_reason)
    select gen_random_uuid(),'booking',coalesce(max(version),0)+1,'published',dates,now()-interval '1 minute',now(),'seed' from public.business_setting_versions where category='booking';
  return or_private.contact_closed_days(pg_temp.td()-10,pg_temp.td());
end $$;
grant execute on all functions in schema pg_temp to authenticated;
set local role authenticated;

select pg_temp.actor(3);
select throws_ok($$select pg_temp.over()$$,'42501','owner_required','a trainee has no business numbers');
select throws_ok($$select pg_temp.rows('income')$$,'42501','owner_required','nor the rows');
select throws_ok($$select or_private.contact_facts()$$,'42501','coach_required','nor the contact list');
select pg_temp.actor(2);
select throws_ok($$select pg_temp.over()$$,'42501','owner_required','another coach has none of them either');
select is(jsonb_array_length(or_private.contact_facts()->'people'),1,'and sees only their own trainee to contact');
select throws_ok($$select or_private.contact_later(pg_temp.u('3',3),array['ending'],pg_temp.td()+3)$$,'42501','relationship_unavailable','whom only they can put off');
select pg_temp.actor(1);

-- Money
select is(pg_temp.over()->'income'->'ILS','{"net":14500,"back":2500,"count":3}'::jsonb,'income is what came in less what went back, without a cancelled record');
select is(pg_temp.over()->'income'->'USD'->>'net','4000','another currency stays apart');
select is(pg_temp.rows('income')->'sum',pg_temp.over()->'income','the rows carry the same sum');
select is((select sum((x->>'amount_minor')::bigint) from jsonb_array_elements(pg_temp.rows('income')->'rows') x where x->>'currency'='ILS'),14500::numeric,'and add up to it');
select is((select sum((x->>'net')::bigint) from jsonb_array_elements(pg_temp.rows('income')->'plans') x where x->>'currency'='ILS'),14500::numeric,'so does the split by package');
select is((select sum((m->'sum'->'ILS'->>'net')::bigint) from jsonb_array_elements(pg_temp.over()->'months') m where m->>'month'>=to_char(pg_temp.td()-10,'YYYY-MM')),
  (or_private.report_list('income',date_trunc('month',pg_temp.td()-10)::date,pg_temp.td())->'sum'->'ILS'->>'net')::numeric,'the months add up to the same');
select is((select sum((x->>'owed_minor')::bigint) from jsonb_array_elements(pg_temp.rows('debt')->'rows') x),(pg_temp.over()->'debt'->'sum'->>'ILS')::numeric,'the debts add up to the figure');
select is((pg_temp.over()->'debt'->>'people')::int,(pg_temp.rows('debt')->>'total')::int,'one row for each who owes');

-- People
select is(pg_temp.names('active'),'CDFGHI','active: covered today, the frozen one too, not one who left, closed, or starts later');
select is(pg_temp.names('active',-30,-8),'CDEFGHIJ','an earlier day has its own answer');
select is(pg_temp.names('joined'),'D','joined: the first membership only');
select is(pg_temp.names('left'),'EJ','left: ended or closed, and nothing after it');
select is(pg_temp.names('ending'),'G','ending: within two weeks');
select is((select jsonb_object_agg(k,(pg_temp.rows(k)->>'total')::int) from unnest(array['active','joined','left','ending']) k),
  (select jsonb_object_agg(key,(value->>'count')::int) from jsonb_each(pg_temp.over()->'people')),'every count is the number of its rows');

-- Workouts
select is(pg_temp.over()->'workouts','{"total":7,"done":3}'::jsonb,'a partial workout was done, a cancelled or future one is not counted');
select is((select jsonb_build_object('total',sum((x->>'total')::int),'done',sum((x->>'done')::int)) from jsonb_array_elements(pg_temp.rows('attendance')->'rows') x),pg_temp.over()->'workouts','the rows add up');
select is(pg_temp.over()->'attendance'->0->>'name','G','the lowest first');
select throws_ok($$select pg_temp.rows('health')$$,'22023','invalid_filter','there is no other list');
select throws_ok($$select pg_temp.over(-400)$$,'22023','invalid_period','more than a year is refused');

-- Excel: the same numbers
select is((select sum((x->>'amount_minor')::bigint) from jsonb_array_elements(pg_temp.book()->'report'->'payments') x where x->>'currency'='ILS'),14500::numeric,'the payments sheet adds up to the income');
select is(jsonb_array_length(pg_temp.book()->'report'->'workouts'),7,'the workouts sheet has the workouts of the figure');
select is((select count(*)::int from jsonb_array_elements(pg_temp.book()->'report'->'workouts') x where x->>'state' in ('completed','partial')),3,'of which as many were done');
select is((select count(*)::int from jsonb_array_elements(pg_temp.book()->'report'->'clients') x where (x->>'active')::boolean),(pg_temp.over()->'people'->'active'->>'count')::int,'as many active trainees');
select is((select sum((o->>'minor')::bigint) from jsonb_array_elements(pg_temp.book()->'report'->'clients') x, jsonb_array_elements(case jsonb_typeof(x->'owed') when 'array' then x->'owed' else '[]' end) o),
  (pg_temp.over()->'debt'->'sum'->>'ILS')::numeric,'and as much open');
select ok(pg_temp.book()::text !~ 'example.test|secret|phone|email|health|pain','no contact details, notes or health information');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.book(array['payments'])->'report') k),array['payments'],'only the chosen sheets');
select throws_ok($$select or_private.prepare_workbook(gen_random_uuid(),'business','{"from":"2026-01-01","to":"2026-02-01","query":"x"}',array['clients'],null)$$,'22023','invalid_export_scope','and no other filter');

-- Who to contact
select is(jsonb_array_length(or_private.contact_facts()->'people'),8,'every trainee whose coaching is open');
select is(pg_temp.fact(5)->'start','null'::jsonb,'whose membership ended has no current one');
select is(pg_temp.fact(5)->>'until',(pg_temp.td()-5)::text,'and the day it ended');
select is((pg_temp.fact(11)->>'next')::boolean,true,'a membership that starts later is known');
select is(jsonb_array_length(pg_temp.fact(3)->'freezes'),1,'so is a freeze');
select is(pg_temp.fact(3)->>'lastDone',(pg_temp.td()-8)::text,'and the last workout');
select is(pg_temp.fact(3)->>'program','true','and the program');
select is((or_private.contact_facts())::text ~ 'pain|health|note','f','nothing about health');
select lives_ok($$select or_private.contact_later(pg_temp.u('3',7),array['ending','missed'],pg_temp.td()+3)$$,'put off with a date');
select is(pg_temp.fact(7)->'later'->'ending'->>'until',(pg_temp.td()+3)::text,'is known until then');
select lives_ok($$select or_private.contact_later(pg_temp.u('3',7),array['ending'],pg_temp.td()+5)$$,'another date replaces it');
select is(pg_temp.fact(7)->'later'->'ending'->>'until',(pg_temp.td()+5)::text,'once');
select lives_ok($$select or_private.contact_later(pg_temp.u('3',7),array['ending'],null)$$,'and can be taken back');
select is(array(select jsonb_object_keys(pg_temp.fact(7)->'later')),array['missed'],'without the other');
select throws_ok($$select or_private.contact_later(pg_temp.u('3',7),array['ending'],pg_temp.td())$$,'22023','invalid_put_off','today is not later');
select throws_ok($$select or_private.contact_later(pg_temp.u('3',7),array['ending'],pg_temp.td()+91)$$,'22023','invalid_put_off','nor is next year');
reset role;
insert into public.notifications(id,recipient_id,relationship_id,kind,dedupe_key,urgency) values (pg_temp.u('b',1),pg_temp.u('1',1),pg_temp.u('3',4),'chat_message','m:1','normal');
set local role authenticated;
select lives_ok($$select or_private.contact_later(pg_temp.u('3',4),array['message'],pg_temp.td()+2)$$,'a message put off here');
select ok((select snoozed_until>now() and read_at is null from public.notifications where id=pg_temp.u('b',1)),'waits on the home page too');
select lives_ok($$select or_private.reopen_notifications(array[pg_temp.u('b',1)])$$,'and the other way round');
reset role;
delete from public.notifications where kind='contact_later';
set local role authenticated;
select is(pg_temp.fact(4)->'later','{}'::jsonb,'nothing is put off');
select lives_ok($$select or_private.snooze_notifications(array[pg_temp.u('b',1)])$$,'put off on the home page');
select is(pg_temp.fact(4)->'later'->'message'->>'until',(pg_temp.td()+1)::text,'is put off here');
select is(pg_temp.closed(jsonb_build_object('exception_dates',jsonb_build_array(pg_temp.td()-3,pg_temp.td()+30))),array[pg_temp.td()-3],'closed days are known');
select * from finish();
rollback;
