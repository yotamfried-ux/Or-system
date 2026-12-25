-- Every combination of the booking rules, against every kind of workout and every kind of new time, through the real
-- functions. What should happen is worked out here from the rules alone, in the order in which a person would say them.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();
create function pg_temp.id(p_kind integer, n integer) returns uuid language sql immutable as $$ select format('c2c00000-0000-4000-80%s-0000000000%s', lpad(p_kind::text,2,'0'), lpad(n::text,2,'0'))::uuid $$;
create function pg_temp.at(n integer, h time) returns timestamptz language sql stable as $$ select timezone('Asia/Jerusalem', (or_private.today() + n) + h) $$;
create function pg_temp.actor(n integer) returns void language sql as $$
 select set_config('request.jwt.claims', jsonb_build_object('sub',pg_temp.id(0,n),'session_id',pg_temp.id(1,n))::text, true) $$;

-- 1 the coach. 2 trains alone. 3 personal, no signed terms. 4 personal under the signed terms. 5 the same with no sessions left.
-- 6 in a group. 7 joined through the site and her membership has ended. 8 group membership, single workout. 9 may not move. 10 stands where nobody else can.
insert into auth.users(id,email) select pg_temp.id(0,n),'matrix'||n||'@example.invalid' from generate_series(1,10) n;
update profiles set role='coach' where id=pg_temp.id(0,1);
insert into auth.sessions(id,user_id) select pg_temp.id(1,n),pg_temp.id(0,n) from generate_series(1,10) n;
insert into or_private.owner_grants(profile_id) values (pg_temp.id(0,1));
insert into coach_trainees(id,coach_id,trainee_id) select pg_temp.id(2,n),pg_temp.id(0,1),pg_temp.id(0,n) from generate_series(2,10) n;
update coach_trainees set origin='self_registration' where id=pg_temp.id(2,7);
insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months)
 select pg_temp.id(2,n),t,or_private.today()-90,or_private.today()+case when n=7 then 0 else 90 end,3
 from (values (2,'basic'),(3,'personal'),(6,'group'),(7,'personal'),(8,'group'),(9,'group'),(10,'personal')) v(n,t);
insert into content_versions(id,kind,tier,version,content,approved_at) values(pg_temp.id(3,1),'terms','personal',977,'{"service_policy":"v2","text":"synthetic","disclaimer":"fixture"}',now());
insert into membership_policies(id,terms_id,freeze_max_days,freeze_notice_days,approved_at) values(pg_temp.id(3,2),pg_temp.id(3,1),14,0,now());
insert into consents(relationship_id,content_version_id,signed_name) select pg_temp.id(2,n),pg_temp.id(3,1),'Example Test' from generate_series(4,5) n;
insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months,policy_id,initial_sessions,remaining_sessions)
 select pg_temp.id(2,n),'personal',or_private.today()-90,or_private.today()+90,3,pg_temp.id(3,2),6,case n when 4 then 6 else 0 end from generate_series(4,5) n;
insert into booking_restrictions(id,relationship_id,actions,reason,starts_at,created_by) values(pg_temp.id(3,3),pg_temp.id(2,9),array['move'],'synthetic',now()-interval '1 day',pg_temp.id(0,1));

do $$ begin
  perform pg_temp.actor(1);
  perform save_exercise_v1(pg_temp.id(4,1),'Squat','legs','{}','','');
  perform publish_program_v1(pg_temp.id(4,2),'Strength',0,jsonb_build_array(jsonb_build_object('key','A','name','Legs','classification','other','groups',
    jsonb_build_array(jsonb_build_object('type','regular','exercises',jsonb_build_array(jsonb_build_object('exercise_id',pg_temp.id(4,1),'sets','[{"reps":8,"rest_seconds":60}]'::jsonb)))))));
  for n in 2..10 loop
    if n = 7 then insert into program_assignments(id,relationship_id,program_id,program_version) values(pg_temp.id(5,n),pg_temp.id(2,n),pg_temp.id(4,2),1);
    else perform assign_program_v1(pg_temp.id(5,n),pg_temp.id(2,n),pg_temp.id(4,2),1); end if;
  end loop;
end $$;

-- Her workout starts in five days, in thirty hours, or in ten hours.
create temp table mine(w uuid primary key, who integer, ahead interval);
insert into mine select pg_temp.id(6,who*3+k),who,a from generate_series(2,9) who, (values (0,interval '5 days'),(1,interval '30 hours'),(2,interval '10 hours')) v(k,a) where who<>6 or k=0;
insert into calendar_workouts(id,relationship_id,assignment_id,workout_key,scheduled_at,time_zone,kind)
 select w,pg_temp.id(2,who),pg_temp.id(5,who),'A',now()+ahead,'Asia/Jerusalem',case who when 2 then 'self' else 'coach' end from mine;
insert into group_sessions(id,coach_id,label,scheduled_at,time_zone) values(pg_temp.id(7,1),pg_temp.id(0,1),'Group',now()+interval '5 days','Asia/Jerusalem');
insert into group_session_participants(group_session_id,relationship_id,calendar_workout_id,request_id) select pg_temp.id(7,1),pg_temp.id(2,6),w,gen_random_uuid() from mine where who=6;
-- Somebody else has the coach at 08:00 of day 8. Everybody has another workout with the coach at 08:00 of day 9.
insert into calendar_workouts(id,relationship_id,assignment_id,workout_key,scheduled_at,time_zone,kind)
 values(pg_temp.id(8,10),pg_temp.id(2,10),pg_temp.id(5,10),'A',pg_temp.at(8,'08:00'),'Asia/Jerusalem','coach');
insert into calendar_workouts(id,relationship_id,assignment_id,workout_key,scheduled_at,time_zone,kind)
 select pg_temp.id(8,n),pg_temp.id(2,n),pg_temp.id(5,n),'A',pg_temp.at(9,'08:00'),'Asia/Jerusalem','coach' from generate_series(2,9) n;
select is((select count(*) from or_private.personal_reservations where workout in (select w from mine)),6::bigint,'only the two under the signed terms hold a session');

create temp table wanted(name text primary key, at timestamptz);
insert into wanted values ('cancel',null),('good',pg_temp.at(8,'10:00')),('far',pg_temp.at(20,'10:00')),('soon',pg_temp.at(2,'10:00')),('past',now()-interval '1 hour'),
 ('late in the day',pg_temp.at(8,'11:30')),('taken',pg_temp.at(8,'08:00')),('beside her own',pg_temp.at(9,'09:00'));

create temp table rules as select row_number() over() as n, * from unnest(array[false,true]) asks, unnest(array[false,true]) notice, unnest(array[false,true]) horizon,
 unnest(array[false,true]) lead, unnest(array[false,true]) hours, unnest(array[false,true]) closed, unnest(array[false,true]) spaced;
create temp table seen(rule bigint, who integer, ahead interval, target text, expected text, got text, screen text, moved text);
create function pg_temp.policy(r rules) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid(); m jsonb := '{}';
begin
  if r.notice then m := m || '{"reschedule_notice_minutes":4320,"cancel_notice_minutes":4320}'; end if;
  if r.horizon then m := m || '{"horizon_days":10}'; end if;
  if r.lead then m := m || '{"min_lead_minutes":4320}'; end if;
  if r.spaced then m := m || '{"min_interval_minutes":120}'; end if;
  if r.hours then m := m || jsonb_build_object('availability',(select jsonb_object_agg(d,'[["08:00","12:00"]]'::jsonb) from generate_series(0,6) d)); end if;
  insert into business_setting_versions(id,category,version,state,settings,effective_from,change_reason,published_at)
  select v,'booking',coalesce(max(version),0)+1,'published',or_private.validate_settings('booking',
    jsonb_build_object('modes',jsonb_build_object('personal',m),'approval_required',r.asks,'exception_dates',case when r.closed then jsonb_build_array(or_private.today()+8) else '[]' end)),now(),'matrix',now()
  from business_setting_versions where category='booking';
  return v;
end $$;

-- As if every workout had been booked under these rules.
create function pg_temp.hold(r rules) returns void language plpgsql as $$
declare v uuid := pg_temp.policy(r);
begin
  alter table calendar_workouts disable trigger user;
  update calendar_workouts set booking_policy_version_id=v where id in (select w from mine);
  alter table calendar_workouts enable trigger user;
end $$;

-- The rules in words. The first sentence that is not kept is the answer.
create function pg_temp.should(r rules, who integer, ahead interval, target text) returns text language sql immutable as $$
  select case
    when who = 6 then 'calendar_workout_not_found'             -- a group moves with the coach
    when who = 7 then 'service_entitlement_required'           -- no membership, no changes
    when target = 'cancel' and who = 2 then 'done'
    when target = 'cancel' and who not in (4,5) and r.notice and ahead < interval '3 days' then 'cancel_window_closed'
    when target <> 'cancel' and who = 9 then 'booking_restricted'
    when target <> 'cancel' and who = 2 then case target when 'past' then 'invalid_workout_schedule' else 'done' end
    when target <> 'cancel' and r.asks then 'approval_required'
    when target <> 'cancel' and who not in (4,5) and r.notice and ahead < interval '3 days' then 'reschedule_window_closed'
    when target <> 'cancel' and who = 3 and ahead < interval '24 hours' then 'reschedule_notice_required'
    when target = 'past' then 'invalid_workout_schedule'
    when target in ('good','late in the day','taken') and r.closed then 'booking_date_unavailable'
    when target = 'soon' and r.lead then 'booking_lead_time'
    when target = 'far' and r.horizon then 'booking_horizon'
    when target = 'late in the day' and r.hours then 'outside_availability'
    when target = 'beside her own' and r.spaced then 'booking_interval'
    when target = 'taken' then 'coach_time_taken'
    when who = 5 and ahead <= interval '48 hours' then 'session_balance_unavailable'
    when who = 4 and ahead <= interval '48 hours' then 'done for a session'
    else 'done' end
$$;

do $$
declare
  r rules; m mine; t wanted; o jsonb; got text; screen text; before integer; days jsonb;
begin
  for r in select * from rules order by n loop
    perform pg_temp.hold(r);
    for m in select * from mine order by who,ahead loop
      perform pg_temp.actor(m.who);
      -- The hours on the screen are asked for once for each kind of rule book, and the rest of the screen every time.
      days := '{}';
      if m.ahead = interval '5 days' then
        select jsonb_object_agg(d, or_private.trainee_booking_options(m.w,d)) into days from (select distinct timezone('Asia/Jerusalem',at)::date d from wanted where name not in ('cancel','past')) x;
      end if;
      o := or_private.trainee_booking_options(m.w,null);
      for t in select * from wanted loop
        select remaining_sessions into before from memberships where relationship_id=pg_temp.id(2,m.who) and status='active' limit 1;
        begin
          perform or_private.trainee_change_booking(m.w,0,t.at,true);
          got := case when t.at is null then (select state from calendar_workouts where id=m.w) else (select case when scheduled_at=t.at then 'moved' else 'not moved' end from calendar_workouts where id=m.w) end;
          if got not in ('cancelled','moved') then raise exception 'nothing happened'; end if;
          got := case when (select remaining_sessions from memberships where relationship_id=pg_temp.id(2,m.who) and status='active' limit 1) < before then 'done for a session' else 'done' end;
          raise exception using errcode='P0099', message=got; -- back to how it was
        exception when others then got := sqlerrm;
        end;
        -- What her screen says before she presses anything.
        screen := coalesce(case when t.at is null then o->>'cancel' else o->>'move' end, case when not (o->>'balance')::boolean then 'session_balance_unavailable' end);
        if screen is null and t.at is not null and o->>'kind'='coach' and days <> '{}' and t.name <> 'past' then
          screen := case when days->(timezone('Asia/Jerusalem',t.at)::date::text)->'times' ? to_char(timezone('Asia/Jerusalem',t.at),'HH24:MI') then 'offered' else 'not offered' end;
        end if;
        insert into seen values(r.n,m.who,m.ahead,t.name,pg_temp.should(r,m.who,m.ahead,t.name),got,screen,null);
      end loop;
    end loop;
  end loop;
end $$;

select is((select count(*) from seen),(select count(*) from rules)*(select count(*) from mine)*(select count(*) from wanted),'every combination was tried');
select is((select count(*) from seen),22528::bigint,'128 rule books, 22 workouts, 8 wishes');
select is(array(select distinct format('%s expected %s, got %s (e.g. rules %s)',row(who,ahead,target),expected,got,min(rule)) from seen where got is distinct from expected group by who,ahead,target,expected,got limit 20),'{}'::text[],
 'the server decides as the rules say');
select is((select count(distinct expected) from seen),17::bigint,'and every answer came up');
-- A group is refused as not hers to change. Her screen says why.
select is(array(select distinct format('%s got %s, the screen says %s',row(who,ahead,target),got,screen) from seen where not case
    when who=6 then screen='group_moves_with_coach'
    when got like 'done%' then coalesce(screen,'offered')='offered'
    when screen='not offered' then got in ('booking_date_unavailable','booking_lead_time','booking_horizon','outside_availability','booking_interval','coach_time_taken')
    when screen is null then ahead<>interval '5 days' or target='past'
    -- Whoever has no session left is told so first, whatever the new time.
    when screen='session_balance_unavailable' then who=5
    else screen=got end limit 20),'{}'::text[],'and the screen says the same before anything is pressed');

-- In the last 48 hours nothing is taken without a yes.
do $$ begin perform pg_temp.hold(r) from rules r where not (asks or notice or horizon or lead or hours or closed or spaced); perform pg_temp.actor(4); end $$;
select throws_ok(format('select or_private.trainee_change_booking(%L,0,%s,false)',w,coalesce(quote_literal(t.at),'null')),'PT409','late_credit_confirmation_required',t.name||' '||ahead||' asks first')
 from mine, wanted t where who=4 and ahead<interval '48 hours' and t.name in ('cancel','good');
-- None of it binds the coach.
do $$ begin perform pg_temp.hold(r) from rules r where asks and notice and horizon and lead and hours and closed and spaced; perform pg_temp.actor(1); end $$;
select lives_ok(format('select or_private.calendar_change(%L,0,''one'',or_private.today()+8,''22:00'',''coach'',60,true)',w),'the coach moves '||who||' '||ahead||' to a closed day at night') from mine where who not in (2,6);
select * from finish();
rollback;
