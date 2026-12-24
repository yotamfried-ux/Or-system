-- The trainee is told that the coach sees a moved or cancelled workout. Until now the change was only in the calendar;
-- this puts it on the coach's "today" page. The alert's key holds the workout, its revision and the old and new times.
create or replace function or_private.trainee_change_booking(workout uuid,expected bigint,replacement timestamptz,accept_credit boolean)
returns void language plpgsql security definer set search_path='' as $$
declare
  w public.calendar_workouts;
  snapshot or_private.personal_reservations;
  receipt_id uuid;
  known_time text;
  membership public.memberships;
begin
  select * into w from public.calendar_workouts c where c.id=workout
    and or_private.is_relationship_trainee(c.relationship_id) for update;
  if not found or exists(select from public.group_session_participants where calendar_workout_id=w.id and removed_at is null)
    then raise exception using errcode='PT404',message='calendar_workout_not_found'; end if;
  if w.revision=expected+1 and ((w.state='cancelled' and replacement is null)
    or (w.state='planned' and w.scheduled_at=replacement)) then return; end if;
  if w.revision is distinct from expected or w.state<>'planned' then
    raise exception using errcode='PT409',message='calendar_revision_conflict';
  end if;
  if replacement=w.scheduled_at then return; end if;
  select * into snapshot from or_private.personal_reservations b where b.workout=w.id;
  if found and w.scheduled_at<=now()+interval '48 hours' then
    if accept_credit is not true then
      raise exception using errcode='PT409',message='late_credit_confirmation_required';
    end if;
    perform 1 from public.coach_trainees where id=w.relationship_id and active for share;
    if not found then raise insufficient_privilege; end if;
    select * into membership from public.memberships m where m.id=snapshot.membership
      and m.relationship_id=w.relationship_id and m.status='active' and m.remaining_sessions>0 for update;
    if not found then raise exception using errcode='PT409',message='session_balance_unavailable'; end if;
    insert into or_private.late_changes(workout,revision,scheduled_at,moved_to)
      values(w.id,w.revision,w.scheduled_at,replacement) returning receipt into receipt_id;
    update public.memberships set remaining_sessions=remaining_sessions-1,revision=revision+1 where id=membership.id;
    insert into public.membership_events(membership_id,relationship_id,request_id,kind,data)
    values(membership.id,w.relationship_id,receipt_id,'session_used',jsonb_build_object(
      'covered',true,'reason','late_change','workout',w.id,'revision',w.revision,'policy',snapshot.policy));
  end if;
  if replacement is null then
    perform or_private.trainee_cancel_workout(w.id,w.revision);
  else
    perform or_private.move_workout_v1(w.id,w.revision,replacement);
  end if;
  -- One open alert for a workout: a second change keeps the time the coach last knew, and a return to it cancels the alert.
  select split_part(n.dedupe_key,':',4) into known_time from public.notifications n
    where n.relationship_id=w.relationship_id and n.read_at is null and n.kind in ('booking_moved','booking_cancelled')
      and split_part(n.dedupe_key,':',2)=w.id::text order by n.created_at desc,n.id limit 1;
  known_time:=coalesce(known_time,extract(epoch from w.scheduled_at)::bigint::text);
  update public.notifications n set read_at=clock_timestamp()
    where n.relationship_id=w.relationship_id and n.read_at is null and n.kind in ('booking_moved','booking_cancelled')
      and split_part(n.dedupe_key,':',2)=w.id::text;
  if replacement is null or known_time<>extract(epoch from replacement)::bigint::text then
    perform or_private.notify(r.coach_id,r.id,case when replacement is null then 'booking_cancelled' else 'booking_moved' end,
      concat_ws(':','booking',w.id,w.revision+1,known_time,extract(epoch from replacement)::bigint),'attention')
      from public.coach_trainees r where r.id=w.relationship_id;
  end if;
end;
$$;

-- A trainee who wrote the protein of the wrong day takes that day out. Writing 0 instead would lower the average.
create function or_private.remove_protein(p_relationship_id uuid,p_consumed_on date)
returns void language plpgsql security definer set search_path='' as $$
begin
  if or_private.is_relationship_trainee(p_relationship_id) is not true then
    raise insufficient_privilege using message='relationship_unavailable';
  end if;
  delete from public.protein_entries where relationship_id=p_relationship_id and consumed_on=p_consumed_on;
end;
$$;
revoke all on function or_private.remove_protein(uuid,date) from public,anon;
grant execute on function or_private.remove_protein(uuid,date) to authenticated;
