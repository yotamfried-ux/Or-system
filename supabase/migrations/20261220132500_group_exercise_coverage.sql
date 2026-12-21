-- Avoid a correlated lookup of the alternatives and video tables per
-- exercise when statistics lag after imports. Each input has one row per
-- exercise at the join boundary, regardless of the number of related rows.
create or replace function or_private.exercise_link_coverage(p_archived boolean)
returns table (exercise_id uuid, has_video boolean, has_alternative boolean)
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
  if not coalesce(or_private.owns_training_catalog(actor),false) then return; end if;
  return query
    with owned as materialized (
      select e.id,e.archived_at is not null as archived
      from public.exercises e where e.coach_id=actor
    ), reviewed as materialized (
      select distinct v.exercise_id as id
      from public.exercise_videos v join owned src on src.id=v.exercise_id
      where src.archived=p_archived and v.reviewed_at is not null and v.withdrawn_at is null
    ), alternatives as materialized (
      select distinct a.exercise_id as id
      from public.exercise_alternatives a join owned src on src.id=a.exercise_id
        join owned target on target.id=a.alternative_id
      where src.archived=p_archived and not target.archived
    )
    select e.id, e.id in (select r.id from reviewed r), e.id in (select a.id from alternatives a)
    from owned e where e.archived=p_archived;
end $$;
