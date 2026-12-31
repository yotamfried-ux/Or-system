-- One coach and one trainee of that coach, for whoever tests the demo site. Never on production.
-- A second run only gives both a new password. Everything goes through the application's own functions, as if the two did it themselves.
-- Needs coach_hash and trainee_hash (passwordHash in src/server/credentials.mjs).
\set ON_ERROR_STOP on
begin;
set local lock_timeout='15s';
select set_config('test.coach',:'coach_hash',true) is null as a, set_config('test.trainee',:'trainee_hash',true) is null as b \gset
do $$
declare
  coach uuid; trainee uuid; link uuid; health uuid; questions jsonb; plan uuid; as_coach text; as_trainee text;
  coach_mail constant text:='delivered+tester-coach@resend.dev'; trainee_mail constant text:='delivered+tester-trainee@resend.dev';
begin
  if current_database() not in ('or_demo_db','or_verify') then raise exception 'Expected the demo database'; end if;
  if (select count(*) from auth.users u join public.profiles p on p.id=u.id where p.role='coach' and u.email='delivered+coach@resend.dev')<>1
    then raise exception 'The demo coach is missing'; end if;
  if current_setting('test.coach') !~ '^s1\.[0-9a-f]{32}\.[0-9a-f]{128}$' or current_setting('test.trainee') !~ '^s1\.[0-9a-f]{32}\.[0-9a-f]{128}$'
    then raise exception 'Two password hashes are needed'; end if;
  select id into coach from auth.users where email=coach_mail;
  select id into trainee from auth.users where email=trainee_mail;
  if (coach is null)<>(trainee is null) then raise exception 'Only one of the two accounts exists'; end if;
  if coach is not null then
    update auth.users set password_hash=current_setting('test.coach') where id=coach;
    update auth.users set password_hash=current_setting('test.trainee') where id=trainee;
    delete from auth.sessions where user_id in (coach,trainee);
    raise notice 'The two test accounts have new passwords';
    return;
  end if;

  coach:=gen_random_uuid(); trainee:=gen_random_uuid();
  insert into auth.users(id,email,password_hash,email_confirmed_at) values
    (coach,coach_mail,current_setting('test.coach'),now()),(trainee,trainee_mail,current_setting('test.trainee'),now());
  update public.profiles set role='coach' where id=coach;
  -- The whole coach's side can only be tried with the owner's permissions.
  insert into or_private.owner_grants(profile_id) values(coach);
  perform or_private.install_starter_exercises(coach);
  as_coach:=json_build_object('sub',coach,'session_id',gen_random_uuid(),'aal','aal2','amr',json_build_array(json_build_object('method','totp','timestamp',extract(epoch from now())::bigint)));
  as_trainee:=json_build_object('sub',trainee,'session_id',gen_random_uuid(),'aal','aal1');
  insert into auth.sessions(id,user_id,aal,factor_at) values((as_coach::json->>'session_id')::uuid,coach,'aal2',now()),((as_trainee::json->>'session_id')::uuid,trainee,'aal1',null);

  perform set_config('request.jwt.claims',as_coach,true);
  perform public.set_display_name_v1('מאמנת בדיקות');
  perform set_config('test.token',public.create_invitation_v1(trainee_mail)->>'token',true);

  perform set_config('request.jwt.claims',as_trainee,true);
  perform public.set_display_name_v1('מתאמן בדיקות');
  link:=public.accept_invitation_v1(current_setting('test.token'));
  select id,content->'questions' into strict health,questions from public.content_versions where kind='health' and approved_at is not null order by version desc limit 1;
  perform public.save_onboarding_v1(link,0,jsonb_build_object('full_name','מתאמן בדיקות','age_years',30,'email',trainee_mail,'phone','+972500000000','preferred_address','אתה','city','תל אביב','tier','basic',
    'motivation','חשבון לבדיקות','daily_routine','חשבון לבדיקות','previous_experience','חשבון לבדיקות','training_levels',jsonb_build_array('beginner'),'workouts_per_week',3,'workout_minutes',45,
    'training_location','gym','equipment','[]'::jsonb,'goals',jsonb_build_array('strength'),'exercise_preferences',''),false);
  perform public.submit_health_v1(link,health,'מתאמן בדיקות',(select jsonb_object_agg(q->>'id',false) from jsonb_array_elements(questions) q),gen_random_uuid());
  perform public.accept_terms_v1(link,(select id from public.content_versions where kind='terms' and tier='basic' and approved_at is not null order by version desc limit 1),'מתאמן בדיקות');
  perform public.save_onboarding_v1(link,1,'{}'::jsonb,true);

  perform set_config('request.jwt.claims',as_coach,true);
  select v.id into strict plan from public.plan_versions v join public.plans p on p.id=v.plan_id where v.state='published' and p.tier='basic' and v.available and or_private.plan_offered(v.id,or_private.today()) order by v.published_at desc,v.id limit 1;
  perform public.start_membership_from_plan_v1(link,gen_random_uuid(),plan,or_private.today());
  perform set_config('request.jwt.claims','',true);

  delete from auth.sessions where user_id in (coach,trainee);
  if not exists(select from public.coach_trainees r join public.memberships m on m.relationship_id=r.id and m.status='active'
    join public.onboarding o on o.relationship_id=r.id and o.completed_at is not null
    where r.id=link and r.coach_id=coach and r.trainee_id=trainee and r.active) then raise exception 'The two accounts are not connected'; end if;
  raise notice 'A test coach and a connected test trainee were created';
end $$;
commit;
