begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();
insert into auth.users (id, email) values
 ('51000000-0000-4000-8000-000000000001', 'initial-coach@example.test'),
 ('51000000-0000-4000-8000-000000000002', 'initial-trainee@example.test');
update public.profiles set role = 'coach' where id = '51000000-0000-4000-8000-000000000001';

select ok(not has_function_privilege(r, 'auth.set_initial_password(uuid,text)', 'execute'), r || ' cannot set an initial password')
  from unnest(array['anon','authenticated','service_role','or_identity']) r;
select ok(has_column_privilege('or_identity', 'auth.users', 'password_change_required', 'update'), 'runtime can clear the change requirement');
select is((select password_change_required from auth.users where id = '51000000-0000-4000-8000-000000000002'), false, 'default is no change required');

select auth.issue_account_link('51000000-0000-4000-8000-000000000001', gen_random_uuid(), repeat('a',64), '1 hour');
insert into auth.sessions (id, user_id) values ('51000000-0000-4000-8000-000000000011', '51000000-0000-4000-8000-000000000001');

select throws_ok($$select auth.set_initial_password('51000000-0000-4000-8000-000000000002', 's1.' || repeat('a',32) || '.' || repeat('b',128))$$,
  '42501', 'coach_account_required', 'trainee accounts are refused');
select throws_ok($$select auth.set_initial_password('51000000-0000-4000-8000-000000000001', 'plain')$$,
  '22023', 'invalid_hash', 'only a scrypt hash is accepted');
select lives_ok($$select auth.set_initial_password('51000000-0000-4000-8000-000000000001', 's1.' || repeat('a',32) || '.' || repeat('b',128))$$,
  'initial password set on a never-activated coach');
select is((select password_change_required from auth.users where id = '51000000-0000-4000-8000-000000000001'), true, 'change is required');
select ok((select email_confirmed_at is not null from auth.users where id = '51000000-0000-4000-8000-000000000001'), 'address confirmed');
select is((select count(*)::int from auth.password_reset_tokens where user_id = '51000000-0000-4000-8000-000000000001' and used_at is null), 0,
  'open activation links voided');
select ok((select revoked_at is not null from auth.sessions where id = '51000000-0000-4000-8000-000000000011'), 'sessions revoked');
select throws_ok($$select auth.set_initial_password('51000000-0000-4000-8000-000000000001', 's1.' || repeat('c',32) || '.' || repeat('d',128))$$,
  '55000', 'already_activated', 'an account with a password is never reset this way');
select * from finish();
rollback;
