-- One trainee was connected to two coaches before "one coach at a time" existed. The
-- owner of the system decided on 2026-12-28 that this trainee stays with her account.
-- Written for that one case: with none, with several, or without exactly one connection
-- to an owner, nothing changes. The other connection is closed like an ended coaching:
-- its history stays, and nothing is deleted.
do $$
declare
  shared uuid[];
  kept uuid[];
  closed uuid;
begin
  select array_agg(t.trainee_id) into shared from (
    select r.trainee_id from public.coach_trainees r where r.active group by 1 having count(*) > 1) t;
  if coalesce(cardinality(shared), 0) <> 1 then
    raise notice 'Trainees with two coaches: %. Nothing changed.', coalesce(cardinality(shared), 0);
    return;
  end if;
  select array_agg(r.id) into kept from public.coach_trainees r
    where r.active and r.trainee_id = shared[1] and r.coach_id in (select g.profile_id from or_private.owner_grants g where g.revoked_at is null);
  if coalesce(cardinality(kept), 0) <> 1 then
    raise notice 'The shared trainee has % connections to an owner. Nothing changed.', coalesce(cardinality(kept), 0);
    return;
  end if;
  for closed in update public.coach_trainees set active = false, closed_at = clock_timestamp()
    where active and trainee_id = shared[1] and id <> kept[1] returning id loop
    perform or_private.audit('relationship_closed', closed, closed);
  end loop;
  raise notice 'The shared trainee stays with the owner. The other connection is closed.';
end $$;
