-- Keep the live session, active relationship and either-party checks. The old
-- nested profile policy re-scanned all relationships for each profile and
-- revalidated the same session once per candidate relationship.
alter policy relationship_read on public.coach_trainees using (
  active and (select or_private.has_live_session())
  and (coach_id=(select auth.uid()) or trainee_id=(select auth.uid()))
);
alter policy profile_read on public.profiles using (
  (select or_private.has_live_session()) and (
    id=(select auth.uid()) or id in (
      select r.coach_id from public.coach_trainees r where r.active and r.trainee_id=(select auth.uid())
      union all
      select r.trainee_id from public.coach_trainees r where r.active and r.coach_id=(select auth.uid())
    )
  )
);
create index if not exists active_trainee_pairs on public.coach_trainees(trainee_id,coach_id) where active;
create index if not exists active_coach_pairs on public.coach_trainees(coach_id,created_at,id) include(trainee_id) where active;
