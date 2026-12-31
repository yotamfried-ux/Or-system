-- What one side saves reaches the open screen of the other side without a reload.
-- Every change of something the coach and a trainee share leaves one short row: whose connection, who did it, and nothing of what was written.
-- Rows are only added, never updated, so two people who save at the same moment do not wait for each other.
create table or_private.side_changes(
  id bigint generated always as identity primary key,
  relationship_id uuid not null references public.coach_trainees(id) on delete cascade,
  actor uuid,
  changed_at timestamptz not null default now()
);
create index side_changes_latest on or_private.side_changes(relationship_id,id desc);
create index side_changes_age on or_private.side_changes(changed_at);
alter table or_private.side_changes enable row level security;
revoke all on or_private.side_changes from public,anon,authenticated,service_role;

create function or_private.note_side_change() returns trigger
language plpgsql security definer set search_path='' as $$
declare ids uuid[]; latest bigint;
begin
  case tg_argv[0]
    when 'connection' then select array_agg(distinct c.relationship_id) into ids from changed c;
    when 'self' then select array_agg(distinct c.id) into ids from changed c;
    when 'session' then select array_agg(distinct s.relationship_id) into ids from changed c join public.workout_sessions s on s.id=c.session_id;
    when 'membership' then select array_agg(distinct m.relationship_id) into ids from changed c join public.memberships m on m.id=c.membership_id;
    when 'requester' then select array_agg(distinct r.id) into ids from changed c join public.coach_trainees r on r.trainee_id=c.requester_id and r.active;
    when 'group' then select array_agg(distinct x.id) into ids from (
      select p.relationship_id as id from changed c join public.group_session_participants p on p.group_session_id=c.id
      union select r.id from changed c join public.coach_trainees r on r.coach_id=c.coach_id and r.active where c.sign_up is not null) x;
  end case;
  if ids is null then return null; end if;
  insert into or_private.side_changes(relationship_id,actor)
    select r.id,auth.uid() from public.coach_trainees r where r.id=any(ids) order by r.id;
  -- Only the latest rows matter. Now and then the old ones are taken away, never waiting for another writer.
  latest:=(select max(s.id) from or_private.side_changes s where s.relationship_id=ids[1]);
  if latest%64=0 then
    delete from or_private.side_changes where id in (
      select s.id from or_private.side_changes s where s.changed_at<now()-interval '1 day' order by s.changed_at limit 500 for update skip locked);
  end if;
  return null;
end $$;
revoke all on function or_private.note_side_change() from public,anon,authenticated,service_role;

do $do$
declare t record; e text;
begin
  for t in select * from (values
    ('public.coach_trainees','self'),('public.workout_sets','session'),('public.membership_freezes','membership'),
    ('public.privacy_requests','requester'),('public.group_sessions','group'),
    ('public.booking_restrictions','connection'),('public.calendar_workouts','connection'),('public.chat_messages','connection'),
    ('public.checkin_schedules','connection'),('public.checkins','connection'),('public.consents','connection'),
    ('public.exercise_notes','connection'),('public.group_session_participants','connection'),('or_private.group_requests','connection'),
    ('public.health_declarations','connection'),('or_private.measurement_cadence','connection'),
    ('public.medical_clearances','connection'),('public.membership_charges','connection'),('public.memberships','connection'),
    ('public.nutrition_preferences','connection'),('public.onboarding','connection'),('public.pain_reports','connection'),
    ('public.payment_records','connection'),('public.private_media','connection'),('public.program_assignments','connection'),
    ('public.progress_metrics','connection'),('public.protein_entries','connection'),('public.trainee_bonuses','connection'),
    ('or_private.trainee_reminders','connection'),('public.workout_sessions','connection')) v(name,how) loop
    foreach e in array array['insert','update','delete'] loop
      execute format('create trigger side_change_%s after %s on %s referencing %s table as changed for each statement execute function or_private.note_side_change(%L)',
        e,e,t.name,case e when 'delete' then 'old' else 'new' end,t.how);
    end loop;
  end loop;
end $do$;

-- A short mark that changes whenever the other side of any of the caller's connections saved something. It holds nothing readable.
create function or_private.other_side_mark() returns text
language sql stable security definer set search_path='' as $$
  select coalesce(md5(string_agg(x.id::text,',' order by x.id)),'')
  from public.coach_trainees r cross join lateral (
    select c.id from or_private.side_changes c where c.relationship_id=r.id and c.actor is distinct from auth.uid() order by c.id desc limit 3) x
  where auth.uid() in (r.coach_id,r.trainee_id)
$$;
revoke all on function or_private.other_side_mark() from public,anon,authenticated,service_role;
grant execute on function or_private.other_side_mark() to authenticated;
