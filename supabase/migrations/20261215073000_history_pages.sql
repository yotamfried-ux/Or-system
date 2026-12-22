-- Match can_access(id) as a set. The membership source is itself protected
-- by relationship_read. Repeat its predicates so changes to relationship
-- visibility cannot implicitly grant access to the underlying histories.
alter policy workout_sessions_read on public.workout_sessions using (
  (select or_private.has_live_session()) and relationship_id in (
    select r.id from public.coach_trainees r where r.active
      and (r.coach_id=(select auth.uid()) or r.trainee_id=(select auth.uid()))
  )
);
alter policy metrics_related_read on public.progress_metrics using (
  (select or_private.has_live_session()) and relationship_id in (
    select r.id from public.coach_trainees r where r.active
      and (r.coach_id=(select auth.uid()) or r.trainee_id=(select auth.uid()))
  )
);
alter policy chat_members_read on public.chat_messages using (
  (select or_private.has_live_session()) and relationship_id in (
    select r.id from public.coach_trainees r where r.active
      and (r.coach_id=(select auth.uid()) or r.trainee_id=(select auth.uid()))
  )
);
alter policy calendar_read on public.calendar_workouts using (
  (select or_private.has_live_session()) and relationship_id in (
    select r.id from public.coach_trainees r where r.active
      and (r.coach_id=(select auth.uid()) or r.trainee_id=(select auth.uid()))
  )
);
alter policy media_related_read on public.private_media using (
  (select or_private.has_live_session()) and relationship_id in (
    select r.id from public.coach_trainees r where r.active
      and (r.coach_id=(select auth.uid()) or r.trainee_id=(select auth.uid()))
  ) and (owner_id=(select auth.uid()) or (
    state='ready' and share_with_coach and kind<>'medical_document'
    and or_private.is_relationship_coach(relationship_id)))
);
