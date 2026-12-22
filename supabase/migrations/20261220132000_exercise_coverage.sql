-- Compute two presence flags, never the media URL or another coach's ID.
-- Only a live coach can inspect their own catalog. This is a relational input
-- to the server's bounded page query. Detail and link reads keep their RLS.
create function or_private.exercise_link_coverage(p_archived boolean)
returns table (exercise_id uuid, has_video boolean, has_alternative boolean)
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
  if not coalesce(or_private.owns_training_catalog(actor),false) then return; end if;
  return query
    select e.id,
      exists(select from public.exercise_videos v where v.exercise_id=e.id
        and v.reviewed_at is not null and v.withdrawn_at is null),
      exists(select from public.exercise_alternatives a
        join public.exercises target on target.id=a.alternative_id
        where a.exercise_id=e.id and target.coach_id=actor and target.archived_at is null)
    from public.exercises e
    where e.coach_id=actor and (e.archived_at is not null)=p_archived;
end $$;
revoke all on function or_private.exercise_link_coverage(boolean)
  from public, anon, authenticated, service_role;
grant execute on function or_private.exercise_link_coverage(boolean) to authenticated;
