-- Q05/Q09. Use the disposable cluster's login identity and transaction role.
-- Only the fixture setup below runs as the database administrator.
begin;
set local search_path = public, extensions;
select plan(12);

insert into auth.users (id, email) values
  ('61000000-0000-4000-a000-000000000001', 'photo-a@example.test'),
  ('61000000-0000-4000-a000-000000000002', 'photo-b@example.test'),
  ('61000000-0000-4000-a000-000000000003', 'photo-coach@example.test');
update public.profiles set role = 'coach' where id = '61000000-0000-4000-a000-000000000003';
insert into auth.sessions (id, user_id) values
  ('62000000-0000-4000-a000-000000000001', '61000000-0000-4000-a000-000000000001'),
  ('62000000-0000-4000-a000-000000000002', '61000000-0000-4000-a000-000000000002'),
  ('62000000-0000-4000-a000-000000000003', '61000000-0000-4000-a000-000000000003');
insert into public.coach_trainees (id, coach_id, trainee_id, active) values
  ('63000000-0000-4000-a000-000000000001', '61000000-0000-4000-a000-000000000003',
   '61000000-0000-4000-a000-000000000001', true);

\set trainee '{"sub":"61000000-0000-4000-a000-000000000001","session_id":"62000000-0000-4000-a000-000000000001","role":"authenticated"}'
\set unrelated '{"sub":"61000000-0000-4000-a000-000000000002","session_id":"62000000-0000-4000-a000-000000000002","role":"authenticated"}'
\set coach '{"sub":"61000000-0000-4000-a000-000000000003","session_id":"62000000-0000-4000-a000-000000000003","role":"authenticated"}'
\set photo '64000000-0000-4000-a000-000000000001'
\set relationship '63000000-0000-4000-a000-000000000001'

set local session authorization or_runtime;
set local role authenticated;
select is(session_user::text, 'or_runtime', 'runtime session');
select is(current_user::text, 'authenticated', 'authenticated transaction');
select ok(row_security_active('public.private_media'), 'media RLS is active');

set local request.jwt.claims = :'trainee';
select public.reserve_private_media_v1(:'photo', :'relationship', 'progress_photo',
  date_trunc('month', current_date)::date, 'front', true);
insert into storage.objects(bucket_id, name) values ('or-progress-photos', :'photo');
select is((public.finalize_private_media_v1(:'photo')).state, 'ready', 'photo ready');
select is((select object_name from public.private_media_download_v1(:'photo')), :'photo', 'trainee can obtain locator');

set local request.jwt.claims = :'unrelated';
select is((select count(*) from public.private_media where id = :'photo'), 0::bigint, 'other trainee sees no metadata');
select throws_ok(format('select public.private_media_download_v1(%L)', :'photo'),
  '42501', 'media_unavailable', 'other trainee cannot obtain locator');

set local request.jwt.claims = :'coach';
select is((select object_name from public.private_media_download_v1(:'photo')), :'photo', 'sharing permits coach access');
set local request.jwt.claims = :'trainee';
select public.set_private_media_sharing_v1(:'photo', false);
set local request.jwt.claims = :'coach';
select throws_ok(format('select public.private_media_download_v1(%L)', :'photo'),
  '42501', 'media_unavailable', 'unsharing stops new coach locators');

set local request.jwt.claims = :'trainee';
select is((select object_name from public.private_media_download_v1(:'photo')), :'photo', 'unsharing preserves own access');
select public.set_private_media_sharing_v1(:'photo', true);
set local request.jwt.claims = :'coach';
select is((select object_name from public.private_media_download_v1(:'photo')), :'photo', 're-sharing restores coach access');
select public.close_relationship_v1(:'relationship');
select throws_ok(format('select public.private_media_download_v1(%L)', :'photo'),
  '42501', 'media_unavailable', 'closing relationship stops new locators despite sharing');

select * from finish();
rollback;
