-- An approved synthetic policy must never bypass a subject hold.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(15);
insert into auth.users(id,email) values
 ('bb000000-0000-4000-8000-000000000001','coach-hold@example.invalid'),
 ('bb000000-0000-4000-8000-000000000002','trainee-hold@example.invalid');
update profiles set role='coach' where id='bb000000-0000-4000-8000-000000000001';
insert into coach_trainees(id,coach_id,trainee_id) values
 ('bb000000-0000-4000-8000-000000000003','bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000002');
insert into or_private.legal_holds(id,profile_id,reason) values (gen_random_uuid(),'bb000000-0000-4000-8000-000000000002','synthetic case');
insert into notifications(recipient_id,relationship_id,kind,dedupe_key,urgency,created_at)
 values ('bb000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000003','pain_reported','held-note','urgent',now()-interval '400 days');
insert into or_private.pi_events(id,event_type,subject_id,recorded_at,props)
 select gen_random_uuid(),(select code from or_private.pi_event_types limit 1),'bb000000-0000-4000-8000-000000000002',now()-interval '400 days','{}'
 from generate_series(1,3);
insert into or_private.rate_windows(actor_id,action,window_start,used) values
 ('bb000000-0000-4000-8000-000000000002','test',now()-interval '400 days',1);
insert into public.privacy_requests(id,requester_id,kind)
 values('bb000000-0000-4000-8000-000000000004','bb000000-0000-4000-8000-000000000002','access');
insert into or_private.export_jobs(id,owner_id,kind,filters,columns,state,created_at,privacy_request_id)
 values ('bb000000-0000-4000-8000-000000000005','bb000000-0000-4000-8000-000000000001','subject_access','{}',array['name'],'expired',now()-interval '400 days','bb000000-0000-4000-8000-000000000004'),
        ('bb000000-0000-4000-8000-000000000006','bb000000-0000-4000-8000-000000000001','customers','{}',array['name'],'generating',now()-interval '400 days',null);
insert into or_private.retention_policies(dataset,version,retain_days,basis,approved_at)
 select d,1,365,'synthetic policy',now() from unnest(array['notifications','pi_events','rate_windows','export_jobs']) d;
select is((or_private.run_retention(true,1)#>>'{datasets,pi_events,rows}')::integer,0,'dry run excludes events subject to a hold');
select lives_ok('select or_private.run_retention(false,1)','bounded retention runs');
select is((select count(*) from or_private.pi_events where subject_id='bb000000-0000-4000-8000-000000000002'),3::bigint,'held PI events remain');
select is((select count(*) from notifications where dedupe_key='held-note'),1::bigint,'coach notification for held trainee remains');
select is((select count(*) from or_private.rate_windows where actor_id='bb000000-0000-4000-8000-000000000002'),1::bigint,'held rate window remains');
select is((select count(*) from or_private.export_jobs where id='bb000000-0000-4000-8000-000000000005'),1::bigint,'requester hold protects subject export record owned by coach');
update or_private.legal_holds set released_at=now() where profile_id='bb000000-0000-4000-8000-000000000002';
select is((or_private.run_retention(null,1)#>>'{datasets,pi_events,deleted}')::integer,0,'null mode is dry');
select is((or_private.run_retention(true,1)#>>'{datasets,pi_events,rows}')::integer,3,'preview shows all eligible rows');
select is((or_private.run_retention(false,1)#>>'{datasets,pi_events,deleted}')::integer,1,'receipt shows actual bounded deletion');
select is((select count(*) from or_private.pi_events where subject_id='bb000000-0000-4000-8000-000000000002'),2::bigint,'limit actually enforced');
select is((or_private.run_retention(false,20)#>>'{datasets,pi_events,deleted}')::integer,2,'remaining records removed after release');
select is((or_private.run_retention(false,20)#>>'{datasets,pi_events,deleted}')::integer,0,'replay removes nothing');
select is((select count(*) from or_private.export_jobs where id='bb000000-0000-4000-8000-000000000005'),0::bigint,'released expired export eligible');
select is((select count(*) from or_private.export_jobs where id='bb000000-0000-4000-8000-000000000006'),1::bigint,'generating export stays intact');
select is((select count(*) from notifications where dedupe_key='held-note'),0::bigint,'related notification can expire after release');
select * from finish();
rollback;
