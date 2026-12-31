-- Each side hears that the other side saved something, never about itself, and never about other people.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();
insert into auth.users(id,email,email_confirmed_at) select ('e1000000-0000-4000-8000-00000000000'||n)::uuid,'live'||n||'@example.test',now() from generate_series(1,3) n;
update public.profiles set role='coach' where id='e1000000-0000-4000-8000-000000000001';
insert into public.coach_trainees(id,coach_id,trainee_id) select ('e2000000-0000-4000-8000-00000000000'||n)::uuid,'e1000000-0000-4000-8000-000000000001',('e1000000-0000-4000-8000-00000000000'||n)::uuid from generate_series(2,3) n;
insert into auth.sessions(id,user_id,aal) select ('e4000000-0000-4000-8000-00000000000'||n)::uuid,('e1000000-0000-4000-8000-00000000000'||n)::uuid,'aal1' from generate_series(1,3) n;
create function pg_temp.be(n int) returns void language sql as $$ select set_config('request.jwt.claims',case when n=0 then '' else format('{"sub":"e1000000-0000-4000-8000-00000000000%s","session_id":"e4000000-0000-4000-8000-00000000000%s","aal":"aal1"}',n,n) end,true) $$;
create temp table seen(who int primary key,mark text);
create function pg_temp.look() returns void language plpgsql as $$ begin
  delete from seen; for n in 1..3 loop perform pg_temp.be(n); insert into seen values(n,or_private.other_side_mark()); end loop; perform pg_temp.be(0); end $$;
/* Whose mark changed since the last look. */
create function pg_temp.heard() returns text language plpgsql as $$ declare said text:=''; begin
  for n in 1..3 loop perform pg_temp.be(n); if or_private.other_side_mark() is distinct from (select mark from seen where who=n) then said:=said||n; end if; end loop;
  perform pg_temp.look(); return said; end $$;
select pg_temp.look();
select is(pg_temp.heard(),'','nothing happened, nobody hears');
select pg_temp.be(2);
insert into public.progress_metrics(relationship_id,measured_on,weight_kg) values('e2000000-0000-4000-8000-000000000002',or_private.today(),80);
select is(pg_temp.heard(),'1','a measurement reaches the coach, not the trainee who wrote it and not another trainee');
select pg_temp.be(2);
update public.progress_metrics set weight_kg=79 where relationship_id='e2000000-0000-4000-8000-000000000002';
select is(pg_temp.heard(),'1','so does a correction');
select pg_temp.be(2);
delete from public.progress_metrics where relationship_id='e2000000-0000-4000-8000-000000000002';
select is(pg_temp.heard(),'1','and a removal');
select pg_temp.be(1);
insert into public.calendar_workouts(id,relationship_id,scheduled_at,time_zone,state,kind) values(gen_random_uuid(),'e2000000-0000-4000-8000-000000000003',now()+interval '1 day','Asia/Jerusalem','planned','coach');
select is(pg_temp.heard(),'3','a workout from the coach reaches only that trainee');
insert into public.memberships(id,relationship_id,tier,starts_on,ends_on,initial_months) values('e3000000-0000-4000-8000-000000000001','e2000000-0000-4000-8000-000000000002','basic',or_private.today()-20,or_private.today()+70,3);
select is(pg_temp.heard(),'12','what the system did reaches both sides');
select pg_temp.be(1);
insert into public.group_sessions(id,coach_id,label,scheduled_at,time_zone,capacity,sign_up) values('e5000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000001','x',now()+interval '2 days','Asia/Jerusalem',5,'open');
select is(pg_temp.heard(),'23','an open group workout reaches everyone who may join');
-- Every table that both sides see is covered.
select is((select string_agg(c.oid::regclass::text,', ' order by 1) from pg_class c join pg_attribute a on a.attrelid=c.oid and a.attname='relationship_id' and not a.attisdropped
  where c.relkind='r' and c.relnamespace::regnamespace::text in ('public','or_private')
    and (select count(*) from pg_trigger t where t.tgrelid=c.oid and t.tgname like 'side_change_%')<>3
    and c.relname not in ('side_changes','audit_events','guardian_consents','invitations','mail_items','measurement_rhythm','program_drafts','workout_changes','chat_mentions','membership_events','notifications','trainee_preferences')),
  null,'a new table of the connection tells about its changes, or is named here');
-- Old rows go away by themselves.
update or_private.side_changes set changed_at=now()-interval '3 days';
select pg_temp.be(2);
do $$ begin for i in 1..70 loop insert into public.pain_reports(relationship_id,operation_id,notes) values('e2000000-0000-4000-8000-000000000002',gen_random_uuid(),'x'); end loop; end $$;
select is((select count(*) from or_private.side_changes where changed_at<now()-interval '1 day' and relationship_id::text like 'e2%'),0::bigint,'rows of days ago are taken away');
select ok(not has_table_privilege('authenticated','or_private.side_changes','select'),'the rows themselves are readable by nobody');
select ok(not has_function_privilege('anon','or_private.other_side_mark()','execute'),'visitors have no mark');
select * from finish();
rollback;
