-- Same active, live-session and either-party conditions as can_access(uuid).
-- The uncorrelated relationship set lets PG validate a session once per scan.
-- Keep the explicit actor test as well as coach_trainees' own RLS policy.
alter policy read_memberships on public.memberships using (
  (select or_private.has_live_session()) and relationship_id in (
    select r.id from public.coach_trainees r where r.active
      and (r.coach_id=(select auth.uid()) or r.trainee_id=(select auth.uid()))
  )
);
