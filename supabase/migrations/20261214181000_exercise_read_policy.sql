-- P06/Q05. For the owning coach the authorization decision is constant
-- across the entire catalog. Preserve the assignment/bonus checks for others.
alter policy exercise_read on public.exercises using (
  case when coach_id=(select auth.uid()) then (select or_private.owns_training_catalog(auth.uid()))
    else or_private.can_read_exercise(id) end
);
