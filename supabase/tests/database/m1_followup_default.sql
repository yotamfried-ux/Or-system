begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
grant usage on schema extensions to authenticated,or_identity;
grant execute on all functions in schema extensions to authenticated,or_identity;
select plan(12);
select ok(not has_function_privilege('authenticated','auth.due_invitation_reminders(integer)','execute'),'signed-in people cannot list invitations');
select ok(not has_function_privilege('anon','or_private.set_followup_default(date,time,boolean)','execute'),'visitors cannot set the rhythm');

create temp table p as select t.tier,gen_random_uuid() trainee,gen_random_uuid() rel,
  'f1270000-0000-4000-8000-000000000001'::uuid coach,or_private.today() d
  from unnest(array['basic','premium','personal','group','own']) t(tier);
grant select on p to authenticated,or_identity;
insert into auth.users(id,email) select distinct coach,'default-coach@example.invalid' from p
  union all select trainee,trainee||'@example.invalid' from p;
insert into auth.sessions(id,user_id) select distinct coach,coach from p union all select trainee,trainee from p where tier='basic';
update profiles set role='coach' where id=(select coach from p limit 1);
insert into coach_trainees(id,coach_id,trainee_id) select rel,coach,trainee from p;
insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months)
  select rel,case tier when 'own' then 'premium' else tier end,d-10,d+90,3 from p;

set local role authenticated;
select set_config('request.jwt.claims',json_build_object('sub',(select trainee from p where tier='basic'),'session_id',(select trainee from p where tier='basic'),'role','authenticated')::text,true);
select throws_ok($$select or_private.set_followup_default(current_date,'08:00',true)$$,'42501',null,'a trainee cannot set the rhythm');
select set_config('request.jwt.claims',json_build_object('sub',(select coach from p limit 1),'session_id',(select coach from p limit 1),'role','authenticated')::text,true);
select lives_ok($$select or_private.set_followup((select rel from p where tier='own'),(select d+1 from p limit 1),'08:00',false,false)$$,'one trainee is switched off personally');
select lives_ok($$select or_private.set_followup_default((select d+1 from p limit 1),'08:00',true)$$,'the coach sets one rhythm');
select lives_ok($$select or_private.set_followup_default((select d+1 from p limit 1),'08:00',true)$$,'saving again is safe');
reset role;
select is((select count(*)::int from checkin_schedules where coach_id=(select coach from p limit 1) and tier is not null),4,'one row for each plan');
select or_private.run_engagement_jobs(((select d+1 from p limit 1)+time '09:00') at time zone 'Asia/Jerusalem');
select results_eq($$select tier::text,(select count(*)::int from checkins c where c.relationship_id=rel) from p order by tier$$,
  $$values ('basic',1),('group',1),('own',0),('personal',1),('premium',2)$$,'monthly for all, weekly too on PREMIUM, a personal choice wins');

insert into or_private.invitations(id,coach_id,email_digest,token_digest,expires_at,created_at)
select ('f1270000-0000-4000-8000-0000000001'||lpad(n::text,2,'0'))::uuid,(select coach from p limit 1),
  extensions.digest(case when n in (4,5) then 'same' else n::text end,'sha256'),extensions.digest('t'||n,'sha256'),
  now()+case when n=3 then interval '12 hours' else interval '3 days' end,
  now()-case when n=2 then interval '1 day' when n=5 then interval '2 days' else interval '4 days' end
from generate_series(1,7) n;
update or_private.invitations set accepted_by=(select trainee from p where tier='basic') where id='f1270000-0000-4000-8000-000000000106';
insert into auth.email_outbox(idempotency_key,kind,recipient_email,subject,body_text,status,delivery_status)
select 'invitation:'||id,'invite','a@example.invalid','s',E'x: https://app.example/auth/invitation#code=1&token=2\n\ny','sent',
  case when id='f1270000-0000-4000-8000-000000000107' then 'bounced' else 'delivered' end
from or_private.invitations where coach_id=(select coach from p limit 1);
set local role or_identity;
select results_eq($$select right(id::text,1) from auth.due_invitation_reminders(20) where id::text like 'f127%'$$,$$values ('1')$$,
  'only an unused, delivered, latest invitation with time left');
select is((select link from auth.due_invitation_reminders(20) where id::text like 'f127%'),'https://app.example/auth/invitation#code=1&token=2','the same link');
select lives_ok($$insert into auth.email_outbox(idempotency_key,kind,recipient_email,subject,body_text)
  values('invitation-reminder:f1270000-0000-4000-8000-000000000101','invite','a@example.invalid','s','b')$$,'a reminder is queued');
select is((select count(*)::int from auth.due_invitation_reminders(20) where id::text like 'f127%'),0,'never a second one');
reset role;
select * from finish();
rollback;
