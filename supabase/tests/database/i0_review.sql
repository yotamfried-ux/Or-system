begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
select no_plan();
insert into auth.users (id, email) values
 ('40000000-0000-4000-8000-000000000001', 'engagement-coach@example.test'),
 ('40000000-0000-4000-8000-000000000002', 'engagement-trainee@example.test'),
 ('40000000-0000-4000-8000-000000000003', 'engagement-outsider@example.test');
insert into auth.sessions (id, user_id) values
 ('40000000-0000-4000-8000-000000000011','40000000-0000-4000-8000-000000000001'),
 ('40000000-0000-4000-8000-000000000012','40000000-0000-4000-8000-000000000002'),
 ('40000000-0000-4000-8000-000000000013','40000000-0000-4000-8000-000000000003');
update public.profiles set role = 'coach' where id = '40000000-0000-4000-8000-000000000001';
insert into public.coach_trainees (id, coach_id, trainee_id, active) values
 ('40000000-0000-4000-8000-000000000021','40000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000002',true);
insert into public.memberships (id, relationship_id, tier, starts_on, ends_on, initial_months) values
 ('40000000-0000-4000-8000-000000000025', '40000000-0000-4000-8000-000000000021',
 'premium', current_date - 2, current_date + 90, 3);
set local role authenticated;
set local request.jwt.claims='{"sub":"40000000-0000-4000-8000-000000000001","session_id":"40000000-0000-4000-8000-000000000011","role":"authenticated"}';
select lives_ok($$select or_private.save_training_defaults(8,12,120,60,3,2,5)$$,'coach sets defaults');
select throws_ok($$select or_private.save_training_defaults(13,12,120,60,3,2,5)$$,'23514',null,'reject inverted ranges');
select lives_ok($$select or_private.set_followup('40000000-0000-4000-8000-000000000021',(now() at time zone 'Asia/Jerusalem')::date-1,'08:00',true,true)$$,'weekly plus monthly');
reset role;
update public.checkin_schedules set effective_at=now()-interval '2 days';
select is((or_private.run_engagement_jobs(now())->>'checkins_created')::integer,2,'same-day slots can coexist');
select is((or_private.run_engagement_jobs(now())->>'checkins_created')::integer,0,'scheduler is idempotent');
set local role authenticated;
set local request.jwt.claims='{"sub":"40000000-0000-4000-8000-000000000002","session_id":"40000000-0000-4000-8000-000000000012","role":"authenticated"}';
select is_empty('select from public.training_defaults','trainee cannot see defaults');
select throws_ok($$select or_private.save_training_defaults(8,12,120,60,3,2,5)$$,'42501',null,'trainee cannot edit defaults');
select lives_ok($$select or_private.measurement_sides('40000000-0000-4000-8000-000000000021','left','right')$$,'initial sides');
select or_private.measurement_sides('40000000-0000-4000-8000-000000000021','right','left');
select is((select arm from public.trainee_preferences),'left','fixed measurement side');
select lives_ok($$select public.reserve_private_media_v1(gen_random_uuid(),'40000000-0000-4000-8000-000000000021','technique_video') from generate_series(1,3)$$,'three uploads');
select throws_ok($$select public.reserve_private_media_v1(gen_random_uuid(),'40000000-0000-4000-8000-000000000021','technique_video')$$,'PT429','weekly_video_limit','fourth reservation rejected');
set local request.jwt.claims='{"sub":"40000000-0000-4000-8000-000000000003","session_id":"40000000-0000-4000-8000-000000000013","role":"authenticated"}';
select is_empty('select from public.checkins','outsider cannot see check-ins');
select throws_ok($$select or_private.remember_guide('40000000-0000-4000-8000-000000000021',true)$$,'42501',null,'no cross-account dismissal');
reset role;
update auth.sessions set revoked_at=now() where id='40000000-0000-4000-8000-000000000011';
set local role authenticated;
set local request.jwt.claims='{"sub":"40000000-0000-4000-8000-000000000001","session_id":"40000000-0000-4000-8000-000000000011","role":"authenticated"}';
select is_empty('select from public.training_defaults','revoked coach loses access');
reset role;
update auth.users set email_confirmed_at=now();
update auth.sessions set not_after=now()+interval '10 minutes' where revoked_at is null;
select or_private.grant_owner('40000000-0000-4000-8000-000000000001');
insert into auth.sessions(id,user_id,not_after) values
 ('40000000-0000-4000-8000-000000000014','40000000-0000-4000-8000-000000000001',now()+interval '1 hour');
select ok(not has_function_privilege('authenticated','auth.rotate_owner_session(uuid,uuid,bigint)','execute'),'end users cannot promote sessions');
select ok(auth.rotate_owner_session('40000000-0000-4000-8000-000000000012',gen_random_uuid(),floor(extract(epoch from now())/30)::bigint) is null,'trainee refused');
select is(auth.rotate_owner_session('40000000-0000-4000-8000-000000000014','40000000-0000-4000-8000-000000000015',floor(extract(epoch from now())/30)::bigint),now()+interval '1 hour','factor rotates session with original expiry');
select ok((select revoked_at is not null from auth.sessions where id='40000000-0000-4000-8000-000000000014'),'old cookie loses access');
select ok(auth.rotate_owner_session('40000000-0000-4000-8000-000000000015',gen_random_uuid(),floor(extract(epoch from now())/30)::bigint) is null,'factor replay rejected');
select * from finish();
rollback;
