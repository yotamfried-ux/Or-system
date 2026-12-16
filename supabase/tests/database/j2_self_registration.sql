begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

-- Fixtures: one owner coach, one invited trainee (existing relationship), one existing confirmed trainee.
insert into auth.users (id, email, password_hash, email_confirmed_at) values
 ('52000000-0000-4000-8000-000000000001', 'reg-coach@example.test', 's1.' || repeat('a',32) || '.' || repeat('b',128), now()),
 ('52000000-0000-4000-8000-000000000002', 'reg-invited@example.test', 's1.' || repeat('a',32) || '.' || repeat('b',128), now()),
 ('52000000-0000-4000-8000-000000000003', 'reg-existing@example.test', 's1.' || repeat('a',32) || '.' || repeat('b',128), now());
update public.profiles set role = 'coach' where id = '52000000-0000-4000-8000-000000000001';
insert into public.coach_trainees (id, coach_id, trainee_id) values
 ('52000000-0000-4000-8000-0000000000a2', '52000000-0000-4000-8000-000000000001', '52000000-0000-4000-8000-000000000002');

-- Privileges: no runtime role reads registrations or creates accounts directly.
select ok(not has_table_privilege(r, 'auth.registrations', 'select'), r || ' cannot read pending registrations')
  from unnest(array['anon','authenticated','service_role']) r;
select ok(not has_column_privilege('or_identity', 'auth.registrations', 'password_hash', 'select'), 'runtime cannot read pending password hashes');
select ok(not has_column_privilege('or_identity', 'auth.registrations', 'token_hash', 'select'), 'runtime cannot read link digests');
select ok(not has_function_privilege(r, 'auth.complete_registration(uuid,text,uuid,integer)', 'execute'), r || ' cannot complete registrations')
  from unnest(array['anon','authenticated','service_role']) r;
select ok(has_function_privilege('or_identity', 'auth.begin_registration(uuid,text,text,text,text,uuid)', 'execute'), 'server identity can queue');
select is((select origin from public.coach_trainees where id = '52000000-0000-4000-8000-0000000000a2'), 'invitation', 'existing relationships stay invitation');

-- Gate: closed without an owner and without an approved privacy notice.
select is(auth.begin_registration(gen_random_uuid(), 'new@example.test', 'נגה', 's1.' || repeat('c',32) || '.' || repeat('d',128), repeat('1',64), null),
  'unavailable', 'no owner coach: closed');
select or_private.grant_owner('52000000-0000-4000-8000-000000000001');
select is((auth.registration_status()->>'coach')::boolean, true, 'single owner coach found');
select is(auth.begin_registration(gen_random_uuid(), 'new@example.test', 'נגה', 's1.' || repeat('c',32) || '.' || repeat('d',128), repeat('1',64), null),
  'unavailable', 'no approved privacy notice: closed');
insert into public.content_versions(id, kind, tier, version, content, approved_at) values
 ('52000000-0000-4000-8000-0000000000c1', 'privacy_notice', null, 90, '{"text":"privacy"}', now());
select is(auth.registration_status()->>'privacy_notice_id', '52000000-0000-4000-8000-0000000000c1', 'privacy notice found');
select is(auth.begin_registration(gen_random_uuid(), 'new@example.test', 'נגה', 's1.' || repeat('c',32) || '.' || repeat('d',128), repeat('1',64), gen_random_uuid()),
  'unavailable', 'acknowledging a notice that is not in force: refused');

-- Queue, duplicate address, rate limit.
select is(auth.begin_registration('52000000-0000-4000-8000-000000000101', ' New@Example.TEST ', ' נגה לוי ', 's1.' || repeat('c',32) || '.' || repeat('d',128), repeat('1',64),
  '52000000-0000-4000-8000-0000000000c1'), 'queued', 'registration queued');
select is((select email from auth.registrations where id = '52000000-0000-4000-8000-000000000101'), 'new@example.test', 'address normalized');
select is((select count(*)::int from auth.users where lower(email) = 'new@example.test'), 0, 'no account before verification');
select is(auth.begin_registration(gen_random_uuid(), 'reg-existing@example.test', 'x y', 's1.' || repeat('c',32) || '.' || repeat('d',128), repeat('2',64),
  '52000000-0000-4000-8000-0000000000c1'), 'exists', 'existing account is detected (caller answers neutrally)');
select is(auth.begin_registration(gen_random_uuid(), 'reg-coach@example.test', 'x y', 's1.' || repeat('c',32) || '.' || repeat('d',128), repeat('2',64),
  '52000000-0000-4000-8000-0000000000c1'), 'exists', 'coach address cannot be re-registered');
select throws_ok($$select auth.begin_registration(gen_random_uuid(), 'bad', 'x y', 's1.' || repeat('c',32) || '.' || repeat('d',128), repeat('2',64),
  '52000000-0000-4000-8000-0000000000c1')$$, '23514', null, 'invalid address rejected by the database');
select throws_ok($$select auth.begin_registration(gen_random_uuid(), 'plain@example.test', 'x y', 'plaintext', repeat('2',64),
  '52000000-0000-4000-8000-0000000000c1')$$, '23514', null, 'only hashed passwords are stored');

-- Resend: new link, old one void.
select ok(auth.resend_registration('52000000-0000-4000-8000-000000000102', 'new@example.test', repeat('3',64)), 'resend issues a new link');
select ok((select used_at is not null from auth.registrations where id = '52000000-0000-4000-8000-000000000101'), 'earlier link voided by resend');
select ok(not auth.resend_registration(gen_random_uuid(), 'nobody@example.test', repeat('4',64)), 'resend for unknown address does nothing');
select is(auth.complete_registration('52000000-0000-4000-8000-000000000101', repeat('1',64), gen_random_uuid(), 3600), null, 'voided link refused');

-- Wrong digest, expired link.
select is(auth.complete_registration('52000000-0000-4000-8000-000000000102', repeat('9',64), gen_random_uuid(), 3600), null, 'wrong digest refused');
select is(auth.begin_registration('52000000-0000-4000-8000-000000000103', 'late@example.test', 'מאוחר מאוד', 's1.' || repeat('c',32) || '.' || repeat('d',128), repeat('5',64),
  '52000000-0000-4000-8000-0000000000c1'), 'queued', 'second registration queued');
update auth.registrations set expires_at = now() - interval '1 second' where id = '52000000-0000-4000-8000-000000000103';
select is(auth.complete_registration('52000000-0000-4000-8000-000000000103', repeat('5',64), gen_random_uuid(), 3600), null, 'expired link refused');
select is((select count(*)::int from auth.users where email = 'late@example.test'), 0, 'expired link created nothing');

-- Successful verification creates exactly one verified trainee with an onboarding relationship and a session.
select isnt(auth.complete_registration('52000000-0000-4000-8000-000000000102', repeat('3',64), '52000000-0000-4000-8000-0000000000e1', 3600), null, 'valid link completes');
select ok((select email_confirmed_at is not null and password_hash = 's1.' || repeat('c',32) || '.' || repeat('d',128)
  from auth.users where email = 'new@example.test'), 'account verified with the chosen password hash');
select is((select p.role || ':' || p.display_name from public.profiles p join auth.users u on u.id = p.id where u.email = 'new@example.test'),
  'trainee:נגה לוי', 'trainee profile with trimmed name');
select is((select r.origin || ':' || r.coach_id from public.coach_trainees r join auth.users u on u.id = r.trainee_id where u.email = 'new@example.test'),
  'self_registration:52000000-0000-4000-8000-000000000001', 'relationship with the coaching business');
select is((select count(*)::int from public.memberships m join public.coach_trainees r on r.id = m.relationship_id join auth.users u on u.id = r.trainee_id
  where u.email = 'new@example.test'), 0, 'no membership (no paid service) granted');
select is((select count(*)::int from or_private.owner_grants g join auth.users u on u.id = g.profile_id where u.email = 'new@example.test'), 0, 'no owner capability');
select is((select aal || ':' || (not_after <= now() + interval '1 hour')::text from auth.sessions where id = '52000000-0000-4000-8000-0000000000e1'), 'aal1:true', 'first session aal1, bounded');
select ok(exists(select 1 from public.notice_receipts n join auth.users u on u.id = n.profile_id where u.email = 'new@example.test'
  and n.content_version_id = '52000000-0000-4000-8000-0000000000c1' and n.collection_point = 'registration'), 'privacy acknowledgement recorded');
select is(auth.complete_registration('52000000-0000-4000-8000-000000000102', repeat('3',64), gen_random_uuid(), 3600), null, 'link is single-use');
select is((select count(*)::int from auth.users where lower(email) = 'new@example.test'), 1, 'exactly one account');
select is(auth.begin_registration(gen_random_uuid(), 'new@example.test', 'שוב', 's1.' || repeat('c',32) || '.' || repeat('d',128), repeat('6',64),
  '52000000-0000-4000-8000-0000000000c1'), 'exists', 'registered address cannot register again');

-- Two pending links for one address (e.g. two tabs): the first verification wins, the second creates nothing.
select is(auth.begin_registration('52000000-0000-4000-8000-000000000104', 'twice@example.test', 'פעמיים', 's1.' || repeat('c',32) || '.' || repeat('d',128), repeat('7',64),
  '52000000-0000-4000-8000-0000000000c1'), 'queued', 'first pending');
insert into auth.registrations(id, email, display_name, password_hash, token_hash, privacy_notice_id, coach_id, expires_at) values
 ('52000000-0000-4000-8000-000000000105', 'twice@example.test', 'פעמיים', 's1.' || repeat('c',32) || '.' || repeat('d',128), repeat('8',64),
  '52000000-0000-4000-8000-0000000000c1', '52000000-0000-4000-8000-000000000001', now() + interval '1 hour');
select isnt(auth.complete_registration('52000000-0000-4000-8000-000000000105', repeat('8',64), gen_random_uuid(), 3600), null, 'one completes');
select is(auth.complete_registration('52000000-0000-4000-8000-000000000104', repeat('7',64), gen_random_uuid(), 3600), null, 'the other is refused');
select is((select count(*)::int from auth.users where lower(email) = 'twice@example.test'), 1, 'no duplicate account');

-- Invitation placeholder (no password, unverified) is completed rather than duplicated.
insert into auth.users (id, email) values ('52000000-0000-4000-8000-000000000006', 'stub@example.test');
select is(auth.begin_registration('52000000-0000-4000-8000-000000000106', 'stub@example.test', 'ממתינה', 's1.' || repeat('c',32) || '.' || repeat('d',128), repeat('a',64),
  '52000000-0000-4000-8000-0000000000c1'), 'queued', 'placeholder address can register');
select is(auth.complete_registration('52000000-0000-4000-8000-000000000106', repeat('a',64), gen_random_uuid(), 3600), '52000000-0000-4000-8000-000000000006'::uuid, 'placeholder completed in place');

-- Ambiguous business (two owners) closes registration and blocks verification of earlier links.
select is(auth.begin_registration('52000000-0000-4000-8000-000000000107', 'amb@example.test', 'עמימות', 's1.' || repeat('c',32) || '.' || repeat('d',128), repeat('b',64),
  '52000000-0000-4000-8000-0000000000c1'), 'queued', 'queued before ambiguity');
update public.profiles set role = 'coach' where id = '52000000-0000-4000-8000-000000000003';
select or_private.grant_owner('52000000-0000-4000-8000-000000000003');
select is(auth.registration_coach(), null, 'two owners: no registration coach');
select is(auth.complete_registration('52000000-0000-4000-8000-000000000107', repeat('b',64), gen_random_uuid(), 3600), null, 'verification refused while ambiguous');
select or_private.revoke_owner('52000000-0000-4000-8000-000000000003');
update public.profiles set role = 'trainee' where id = '52000000-0000-4000-8000-000000000003';

-- Rate limit: at most 5 registrations per address per day.
select auth.begin_registration(gen_random_uuid(), 'spam@example.test', 'ספאם', 's1.' || repeat('c',32) || '.' || repeat('d',128), repeat('c',64), '52000000-0000-4000-8000-0000000000c1')
  from generate_series(1,5);
select is(auth.begin_registration(gen_random_uuid(), 'spam@example.test', 'ספאם', 's1.' || repeat('c',32) || '.' || repeat('d',128), repeat('c',64),
  '52000000-0000-4000-8000-0000000000c1'), 'limited', 'sixth registration per day refused');

-- Service entitlement: self-registered trainee without membership cannot use coaching-service writes.
create temp table ids as select u.id as trainee, r.id as rel from auth.users u join public.coach_trainees r on r.trainee_id = u.id where u.email = 'new@example.test';
grant select on ids to authenticated;
select ok(not or_private.service_entitled((select rel from ids)), 'self-registered: not entitled');
select ok(or_private.service_entitled('52000000-0000-4000-8000-0000000000a2'), 'invited relationship keeps access');
insert into auth.sessions (id, user_id) values ('52000000-0000-4000-8000-0000000000e2', '52000000-0000-4000-8000-000000000001');
select set_config('request.jwt.claims', json_build_object('sub', (select trainee from ids), 'session_id', '52000000-0000-4000-8000-0000000000e1', 'role', 'authenticated')::text, true);
select throws_ok($$insert into public.chat_messages(relationship_id, sender_id, client_message_id, body) values ((select rel from ids), (select trainee from ids), gen_random_uuid(), 'hi')$$,
  'PT403', 'service_entitlement_required', 'trainee chat write refused without entitlement (any route)');
select throws_ok($$insert into public.progress_metrics(relationship_id, measured_on, weight_kg) values ((select rel from ids), or_private.today(), 60)$$,
  'PT403', 'service_entitlement_required', 'trainee measurement refused without entitlement');
set local role authenticated;
select is((public.service_access_v1((select rel from ids))->>'entitled')::boolean, false, 'service_access_v1 reports no entitlement');
select is(public.service_access_v1((select rel from ids))->>'origin', 'self_registration', 'service_access_v1 reports origin');
select throws_ok($$select public.service_access_v1('52000000-0000-4000-8000-0000000000a2')$$, '42501', 'relationship_unavailable', 'cannot read another relationship');
reset role;
select ok(not exists(select 1 from or_private.owner_grants g join ids on g.profile_id = ids.trainee), 'still no owner grant');

-- Membership started by Or grants entitlement; the trigger then allows the write.
insert into public.memberships(relationship_id, tier, starts_on, ends_on, initial_months)
  values ((select rel from ids), 'basic', or_private.today(), or_private.today() + 90, 3);
select ok(or_private.service_entitled((select rel from ids)), 'active membership grants entitlement');

-- Coach notification when a self-registered trainee completes onboarding without entitlement.
insert into auth.users (id, email, password_hash, email_confirmed_at) values
 ('52000000-0000-4000-8000-000000000008', 'ready@example.test', 's1.' || repeat('a',32) || '.' || repeat('b',128), now());
insert into public.coach_trainees (id, coach_id, trainee_id, origin) values
 ('52000000-0000-4000-8000-0000000000a8', '52000000-0000-4000-8000-000000000001', '52000000-0000-4000-8000-000000000008', 'self_registration');
insert into public.onboarding (relationship_id, completed_at) values ('52000000-0000-4000-8000-0000000000a8', now());
select is((select count(*)::int from public.notifications where relationship_id = '52000000-0000-4000-8000-0000000000a8' and kind = 'self_signup_ready'
  and recipient_id = '52000000-0000-4000-8000-000000000001'), 1, 'coach notified once');

-- Temporary password expiry.
insert into auth.users (id, email) values ('52000000-0000-4000-8000-000000000009', 'temp-coach@example.test');
update public.profiles set role = 'coach' where id = '52000000-0000-4000-8000-000000000009';
select auth.set_initial_password('52000000-0000-4000-8000-000000000009', 's1.' || repeat('a',32) || '.' || repeat('b',128));
select ok((select password_expires_at between now() + interval '71 hours' and now() + interval '73 hours' from auth.users where id = '52000000-0000-4000-8000-000000000009'),
  'temporary password expires in 72 hours');
select throws_ok($$select auth.set_initial_password('52000000-0000-4000-8000-000000000009', 's1.' || repeat('e',32) || '.' || repeat('f',128))$$,
  '55000', 'already_activated', 'unexpired temporary password is not replaced');
update auth.users set password_expires_at = now() - interval '1 minute' where id = '52000000-0000-4000-8000-000000000009';
select lives_ok($$select auth.set_initial_password('52000000-0000-4000-8000-000000000009', 's1.' || repeat('e',32) || '.' || repeat('f',128))$$,
  'expired temporary password can be reissued by the operator');
update auth.users set password_hash = 's1.' || repeat('0',32) || '.' || repeat('1',128), password_change_required = false where id = '52000000-0000-4000-8000-000000000009';
select is((select password_expires_at from auth.users where id = '52000000-0000-4000-8000-000000000009'), null, 'own password clears the expiry');
select throws_ok($$select auth.set_initial_password('52000000-0000-4000-8000-000000000009', 's1.' || repeat('e',32) || '.' || repeat('f',128))$$,
  '55000', 'already_activated', 'own password is never reset this way');

-- Trainee sign-in second factor: the pending session authorises nothing and is replaced once.
insert into auth.sessions (id, user_id, aal, not_after) values
 ('52000000-0000-4000-8000-0000000000f1', '52000000-0000-4000-8000-000000000002', 'mfa_pending', now() + interval '5 minutes');
select set_config('request.jwt.claims', '{"sub":"52000000-0000-4000-8000-000000000002","session_id":"52000000-0000-4000-8000-0000000000f1","role":"authenticated"}', true);
select ok(true, 'pending session id set');
select is(auth.complete_factor_login('52000000-0000-4000-8000-0000000000f1', gen_random_uuid(), 0, 3600), null, 'stale step refused');
select isnt(auth.complete_factor_login('52000000-0000-4000-8000-0000000000f1', '52000000-0000-4000-8000-0000000000f2',
  floor(extract(epoch from now()) / 30)::bigint, 3600), null, 'current step completes');
select is(auth.complete_factor_login('52000000-0000-4000-8000-0000000000f1', gen_random_uuid(), floor(extract(epoch from now()) / 30)::bigint + 1, 3600), null,
  'pending session cannot be reused');
select is((select aal from auth.sessions where id = '52000000-0000-4000-8000-0000000000f2'), 'aal1', 'replacement session is aal1');
select ok(not has_function_privilege(r, 'auth.complete_factor_login(uuid,uuid,bigint,integer)', 'execute'), r || ' cannot complete a factor login')
  from unnest(array['anon','authenticated','service_role']) r;

-- Sign-in factor applies to trainees only; the owner's authenticator cannot be removed through the trainee path.
insert into auth.totp_factors(user_id, secret_box, confirmed_at) values
 ('52000000-0000-4000-8000-000000000002', 'v1.a.b.c', now()),
 ('52000000-0000-4000-8000-000000000001', 'v1.a.b.c', now());
select ok(auth.requires_login_factor('52000000-0000-4000-8000-000000000002'), 'trainee with authenticator needs the code at sign-in');
select ok(not auth.requires_login_factor('52000000-0000-4000-8000-000000000001'), 'owner sign-in unchanged (step-up stays for sensitive actions)');
select ok(not auth.remove_trainee_factor('52000000-0000-4000-8000-000000000001'), 'owner authenticator not removable here');
select is((select count(*)::int from auth.totp_factors where user_id = '52000000-0000-4000-8000-000000000001'), 1, 'owner authenticator kept');
select ok(auth.remove_trainee_factor('52000000-0000-4000-8000-000000000002'), 'trainee removes own authenticator');

select * from finish();
rollback;
