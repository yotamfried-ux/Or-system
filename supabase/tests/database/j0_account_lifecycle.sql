begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();
insert into auth.users (id, email) values
 ('50000000-0000-4000-8000-000000000001', 'lifecycle-coach@example.test'),
 ('50000000-0000-4000-8000-000000000002', 'lifecycle-trainee@example.test'),
 ('50000000-0000-4000-8000-000000000003', 'lifecycle-other@example.test');
update public.profiles set role = 'coach' where id = '50000000-0000-4000-8000-000000000001';

-- Operator-only functions: no runtime role may issue links or release landing content.
select ok(not has_function_privilege(r, 'auth.issue_account_link(uuid,uuid,text,interval)', 'execute'), r || ' cannot issue account links')
  from unnest(array['anon','authenticated','service_role','or_identity']) r;
select ok(not has_function_privilege(r, 'or_private.release_landing(jsonb,uuid)', 'execute'), r || ' cannot release landing content')
  from unnest(array['anon','authenticated','service_role','or_identity']) r;
select ok(not has_table_privilege(r, 'auth.totp_factors', 'select'), r || ' cannot read authenticator secrets')
  from unnest(array['anon','authenticated','service_role']) r;
select ok(not has_table_privilege(r, 'auth.email_changes', 'select'), r || ' cannot read email changes')
  from unnest(array['anon','authenticated','service_role']) r;

-- Links: coach only, capped at 72 h, each issue voids the open ones.
select throws_ok($$select auth.issue_account_link('50000000-0000-4000-8000-000000000002', gen_random_uuid(), repeat('a',64), '1 hour')$$,
  '42501', 'coach_account_required', 'trainee accounts get no operator link');
select throws_ok($$select auth.issue_account_link('50000000-0000-4000-8000-000000000001', gen_random_uuid(), 'nothex', '1 hour')$$,
  '22023', 'invalid_digest', 'digest must be hex sha256');
select ok(auth.issue_account_link('50000000-0000-4000-8000-000000000001', gen_random_uuid(), repeat('a',64), '30 days') <= now() + interval '72 hours',
  'lifetime capped at 72 hours');
select lives_ok($$select auth.issue_account_link('50000000-0000-4000-8000-000000000001', gen_random_uuid(), repeat('b',64), '1 hour')$$, 'second link issued');
select is((select count(*)::int from auth.password_reset_tokens where user_id = '50000000-0000-4000-8000-000000000001' and used_at is null), 1,
  'only the newest link stays open');

-- Email change: verified token only, unique address, revokes sessions and links.
insert into auth.sessions (id, user_id) values ('50000000-0000-4000-8000-000000000011', '50000000-0000-4000-8000-000000000001');
insert into auth.email_changes (id, user_id, new_email, token_hash, expires_at) values
 ('50000000-0000-4000-8000-000000000031', '50000000-0000-4000-8000-000000000001', 'lifecycle-other@example.test', repeat('c',64), now() + interval '30 minutes'),
 ('50000000-0000-4000-8000-000000000032', '50000000-0000-4000-8000-000000000001', 'lifecycle-new@example.test', repeat('d',64), now() + interval '30 minutes');
select ok(auth.apply_email_change('50000000-0000-4000-8000-000000000031', repeat('c',64)) is null, 'address of another account is refused');
select ok(auth.apply_email_change('50000000-0000-4000-8000-000000000032', repeat('e',64)) is null, 'wrong digest is refused');
select is(auth.apply_email_change('50000000-0000-4000-8000-000000000032', repeat('d',64)), '50000000-0000-4000-8000-000000000001'::uuid, 'verified change applies');
select is((select email from auth.users where id = '50000000-0000-4000-8000-000000000001'), 'lifecycle-new@example.test', 'email updated');
select ok((select revoked_at is not null from auth.sessions where id = '50000000-0000-4000-8000-000000000011'), 'sessions revoked after email change');
select is((select count(*)::int from auth.password_reset_tokens where user_id = '50000000-0000-4000-8000-000000000001' and used_at is null), 0,
  'open links voided after email change');
select ok(auth.apply_email_change('50000000-0000-4000-8000-000000000032', repeat('d',64)) is null, 'a change applies once');
select * from finish();
rollback;
