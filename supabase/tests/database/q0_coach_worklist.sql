-- Undo and "tomorrow" on the coach's work list.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
select plan(11);
insert into auth.users(id, email) values
 ('c1000000-0000-4000-8000-000000000001', 'worklist-coach@example.invalid'),
 ('c1000000-0000-4000-8000-000000000002', 'worklist-trainee@example.invalid'),
 ('c1000000-0000-4000-8000-000000000003', 'worklist-other@example.invalid');
update public.profiles set role = 'coach' where id in ('c1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000003');
insert into auth.sessions(id,user_id) select ('c1000000-0000-4000-8001-00000000000'||n)::uuid, ('c1000000-0000-4000-8000-00000000000'||n)::uuid from generate_series(1,3) n;
insert into public.coach_trainees(id,coach_id,trainee_id) values
 ('c1000000-0000-4000-8002-000000000001', 'c1000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000002');
insert into public.notifications(id,recipient_id,relationship_id,kind,dedupe_key,urgency) values
 ('c1000000-0000-4000-8003-000000000001','c1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8002-000000000001','inactivity','w-1','attention'),
 ('c1000000-0000-4000-8003-000000000002','c1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8002-000000000001','pain_reported','w-2','urgent'),
 ('c1000000-0000-4000-8003-000000000003','c1000000-0000-4000-8000-000000000002','c1000000-0000-4000-8002-000000000001','checkin_due','w-3','normal');
create function pg_temp.actor(n text) returns void language sql as $$
 select set_config('request.jwt.claims', jsonb_build_object('sub', 'c1000000-0000-4000-8000-00000000000'||n, 'session_id', 'c1000000-0000-4000-8001-00000000000'||n)::text, true);
$$;
grant execute on function pg_temp.actor(text) to authenticated;
set local role authenticated;
select pg_temp.actor('1');
select lives_ok($$select public.mark_notification_read_v1('c1000000-0000-4000-8003-000000000001')$$, 'handled');
select lives_ok($$select or_private.reopen_notifications(array['c1000000-0000-4000-8003-000000000001']::uuid[])$$, 'and put back');
select is((select read_at from public.notifications where id='c1000000-0000-4000-8003-000000000001'), null, 'it is open again');
select ok(or_private.snooze_notifications(array['c1000000-0000-4000-8003-000000000001']::uuid[]) > now(), 'it can wait');
select is((select timezone('Asia/Jerusalem', snoozed_until)::date from public.notifications where id='c1000000-0000-4000-8003-000000000001'),
  timezone('Asia/Jerusalem', now())::date + 1, 'until tomorrow in Israel');
select throws_ok($$select or_private.snooze_notifications(array['c1000000-0000-4000-8003-000000000002']::uuid[])$$, '22023', 'pain_cannot_wait', 'pain never waits');
select throws_ok($$select or_private.snooze_notifications(array['c1000000-0000-4000-8003-000000000001','c1000000-0000-4000-8003-000000000002']::uuid[])$$, '22023', 'pain_cannot_wait', 'not inside a group either');
select throws_ok($$select or_private.reopen_notifications('{}')$$, '22023', 'invalid_notifications', 'an empty request is refused');
select throws_ok($$select or_private.reopen_notifications(array['c1000000-0000-4000-8003-000000000003']::uuid[])$$, '42501', 'notification_unavailable', 'the trainee''s own alert is not hers');
select pg_temp.actor('2');
select throws_ok($$select or_private.snooze_notifications(array['c1000000-0000-4000-8003-000000000003']::uuid[])$$, '42501', 'notification_unavailable', 'a trainee cannot use it');
select pg_temp.actor('3');
select throws_ok($$select or_private.reopen_notifications(array['c1000000-0000-4000-8003-000000000001']::uuid[])$$, '42501', 'notification_unavailable', 'nor another coach');
select * from finish();
rollback;
