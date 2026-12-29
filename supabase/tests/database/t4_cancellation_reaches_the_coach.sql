-- A request to end the membership waits for the coach until it is withdrawn, once for each request.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();
insert into auth.users(id,email,email_confirmed_at) select ('d1000000-0000-4000-8000-00000000000'||n)::uuid,'cancel'||n||'@example.test',now() from generate_series(1,2) n;
update public.profiles set role='coach' where id='d1000000-0000-4000-8000-000000000001';
insert into public.coach_trainees(id,coach_id,trainee_id) values('d2000000-0000-4000-8000-000000000001','d1000000-0000-4000-8000-000000000001','d1000000-0000-4000-8000-000000000002');
insert into public.memberships(id,relationship_id,tier,starts_on,ends_on,initial_months) values('d3000000-0000-4000-8000-000000000001','d2000000-0000-4000-8000-000000000001','basic',or_private.today()-20,or_private.today()+70,3);
create function pg_temp.waits() returns bigint language sql as $$ select count(*) from public.notifications where relationship_id='d2000000-0000-4000-8000-000000000001'
  and recipient_id='d1000000-0000-4000-8000-000000000001' and kind='cancellation_requested' and read_at is null $$;
create function pg_temp.asks(d date) returns void language sql as $$ update public.memberships set cancellation_requested_on=d,revision=revision+1 where id='d3000000-0000-4000-8000-000000000001' $$;
select is(pg_temp.waits(),0::bigint,'nothing waits before a request');
select pg_temp.asks(or_private.today());
select is(pg_temp.waits(),1::bigint,'a request waits for the coach');
update public.memberships set revision=revision+1 where id='d3000000-0000-4000-8000-000000000001';
select is(pg_temp.waits(),1::bigint,'another change of the membership does not tell it twice');
select pg_temp.asks(null);
select is(pg_temp.waits(),0::bigint,'a withdrawn request does not wait');
select pg_temp.asks(or_private.today());
select is(pg_temp.waits(),1::bigint,'a second request waits again');
-- A workout of today without an hour stands at the end of the day, and counts once it was done.
insert into auth.sessions(id,user_id,aal) values('d4000000-0000-4000-8000-000000000001','d1000000-0000-4000-8000-000000000001','aal1');
select set_config('request.jwt.claims','{"sub":"d1000000-0000-4000-8000-000000000001","session_id":"d4000000-0000-4000-8000-000000000001","aal":"aal1"}',true);
insert into public.calendar_workouts(id,relationship_id,scheduled_at,time_zone,state,kind) values('d5000000-0000-4000-8000-000000000001','d2000000-0000-4000-8000-000000000001',
  timezone('Asia/Jerusalem',or_private.today()+time '23:59'),'Asia/Jerusalem','completed','coach');
select is(or_private.contact_facts(null)->'people'->0->>'lastDone',or_private.today()::text,'the workout of today is the last one that was done');
select is(or_private.situation_facts(null)->'d2000000-0000-4000-8000-000000000001'->'alerts'->0->>0,'cancellation_requested','the request is in the list of trainees');
select * from finish();
rollback;
