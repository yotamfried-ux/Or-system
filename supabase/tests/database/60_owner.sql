-- ADR 0001: owner capability is database-held, operator-granted, audited and
-- re-checked on every call; step-up (aal2) is required for sensitive owner work.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(19);

insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data,raw_app_meta_data) values
 ('61000000-0000-4000-8000-000000000001','owner@example.test',now(),'{}','{}'),
 ('61000000-0000-4000-8000-000000000002','coach2@example.test',now(),'{"owner":true}','{"owner":true}'),
 ('61000000-0000-4000-8000-000000000003','trainee@example.test',now(),'{}','{}');
update public.profiles set role='coach' where id in ('61000000-0000-4000-8000-000000000001','61000000-0000-4000-8000-000000000002');
insert into auth.sessions(id,user_id,aal) values
 ('62000000-0000-4000-8000-000000000001','61000000-0000-4000-8000-000000000001','aal1'),
 ('62000000-0000-4000-8000-000000000011','61000000-0000-4000-8000-000000000001','aal2'),
 ('62000000-0000-4000-8000-000000000002','61000000-0000-4000-8000-000000000002','aal2'),
 ('62000000-0000-4000-8000-000000000003','61000000-0000-4000-8000-000000000003','aal1');

-- Operator grant (service_role)
set local role service_role;
select lives_ok($$select public.grant_owner_v1('61000000-0000-4000-8000-000000000001')$$,'operator can grant owner capability');
select lives_ok($$select public.grant_owner_v1('61000000-0000-4000-8000-000000000001')$$,'granting twice is idempotent');
reset role;
select is((select count(*) from or_private.audit_events where action='owner_granted' and subject_id='61000000-0000-4000-8000-000000000001'),1::bigint,'grant is audited once');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"61000000-0000-4000-8000-000000000001","session_id":"62000000-0000-4000-8000-000000000001","aal":"aal1"}',true);
select throws_ok($$select public.grant_owner_v1('61000000-0000-4000-8000-000000000002')$$,'42501',null,'authenticated users (even owners) cannot grant');
select is(public.my_capabilities_v1(),'{"coach": true, "owner": true, "step_up": false}'::jsonb,'owner with aal1 session');
select lives_ok($$select or_private.require_owner(false)$$,'owner passes the basic owner check');
select throws_ok($$select or_private.require_owner(true)$$,'42501','step_up_required','aal1 session is refused for step-up work');

-- Forged aal claim on an aal1 session is not enough
select set_config('request.jwt.claims','{"sub":"61000000-0000-4000-8000-000000000001","session_id":"62000000-0000-4000-8000-000000000001","aal":"aal2","amr":[{"method":"totp","timestamp":'||extract(epoch from now())::bigint||'}]}',true);
select throws_ok($$select or_private.require_owner(true)$$,'42501','step_up_required','aal2 claim must match the stored session level');

select set_config('request.jwt.claims','{"sub":"61000000-0000-4000-8000-000000000001","session_id":"62000000-0000-4000-8000-000000000011","aal":"aal2","amr":[{"method":"totp","timestamp":'||extract(epoch from now())::bigint||'}]}',true);
select lives_ok($$select or_private.require_owner(true)$$,'aal2 session passes step-up');
select set_config('request.jwt.claims','{"sub":"61000000-0000-4000-8000-000000000001","session_id":"62000000-0000-4000-8000-000000000011","aal":"aal2","amr":[{"method":"totp","timestamp":'||(extract(epoch from now())::bigint-3600)||'}]}',true);
select throws_ok($$select or_private.require_owner(true)$$,'42501','step_up_required','second factor older than 15 minutes requires reauthentication');
select set_config('request.jwt.claims','{"sub":"61000000-0000-4000-8000-000000000001","session_id":"62000000-0000-4000-8000-000000000011","aal":"aal2","amr":[{"method":"password","timestamp":'||extract(epoch from now())::bigint||'}]}',true);
select throws_ok($$select or_private.require_owner(true)$$,'42501','step_up_required','a fresh password login is not a second factor');
reset role;
delete from auth.sessions where id='62000000-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"61000000-0000-4000-8000-000000000001","session_id":"62000000-0000-4000-8000-000000000001","aal":"aal1"}',true);
select throws_ok($$select or_private.require_owner(false)$$,'42501','owner_required','owner grant needs a live session');

-- Metadata never confers ownership
select set_config('request.jwt.claims','{"sub":"61000000-0000-4000-8000-000000000002","session_id":"62000000-0000-4000-8000-000000000002","aal":"aal2","amr":[{"method":"totp","timestamp":'||extract(epoch from now())::bigint||'}],"app_metadata":{"owner":true}}',true);
select throws_ok($$select or_private.require_owner(false)$$,'42501','owner_required','coach without grant is not owner despite metadata');
select set_config('request.jwt.claims','{"sub":"61000000-0000-4000-8000-000000000003","session_id":"62000000-0000-4000-8000-000000000003","aal":"aal1"}',true);
select throws_ok($$select or_private.require_owner(false)$$,'42501','owner_required','trainee is not owner');
select is(public.my_capabilities_v1(),'{"coach": false, "owner": false, "step_up": false}'::jsonb,'trainee capabilities');
select throws_ok($$select * from or_private.owner_grants$$,'42501',null,'grant table is not readable by clients');

-- Revocation applies on the next call even with a valid token
reset role;
set local role service_role;
select lives_ok($$select public.revoke_owner_v1('61000000-0000-4000-8000-000000000001')$$,'operator can revoke');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"61000000-0000-4000-8000-000000000001","session_id":"62000000-0000-4000-8000-000000000011","aal":"aal2","amr":[{"method":"totp","timestamp":'||extract(epoch from now())::bigint||'}]}',true);
select throws_ok($$select or_private.require_owner(false)$$,'42501','owner_required','revoked grant is refused despite a live aal2 session');
reset role;
select is((select count(*) from or_private.audit_events where action='owner_revoked' and subject_id='61000000-0000-4000-8000-000000000001'),1::bigint,'revocation is audited');

select * from finish();
rollback;
