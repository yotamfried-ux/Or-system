-- What was saved for each exercise before a moment: the sets of the last time, and the most ever. For "the last time" and "your heaviest" on the trainee's screens.
-- Access is checked once here. The row policies would check it again for every set of the whole history.
create function or_private.exercise_history(p_relationship_id uuid, p_exercises uuid[], p_before timestamptz)
returns table(exercise_id uuid, last_sets jsonb, weight_kg numeric, reps integer, seconds integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not or_private.can_access(p_relationship_id) then
    raise exception using errcode = 'PT404', message = 'relationship_not_found';
  end if;
  return query
    with item as materialized (
      select i.id, i.session_id, i.exercise_id as exercise, i.group_order, i.exercise_order, s.finished_at
      from public.workout_sessions s join public.workout_items i on i.session_id = s.id
      where s.relationship_id = p_relationship_id and s.finished_at < p_before and i.exercise_id = any(p_exercises)),
    most as (
      select d.exercise, max(w.weight_kg) as weight, max(w.reps) as reps, max(w.seconds) as seconds, max(d.finished_at) as at
      from item d join public.workout_sets w on w.session_id = d.session_id and w.item_id = d.id where w.completed group by d.exercise)
    select m.exercise,
      (select jsonb_agg(jsonb_build_object('weightKg', w.weight_kg, 'reps', w.reps, 'seconds', w.seconds) order by d.group_order, d.exercise_order, w.ordinal)
        from item d join public.workout_sets w on w.session_id = d.session_id and w.item_id = d.id
        where d.exercise = m.exercise and w.completed and d.session_id = (select x.session_id from item x where x.exercise = m.exercise and x.finished_at = m.at
          and exists (select from public.workout_sets y where y.session_id = x.session_id and y.item_id = x.id and y.completed) order by x.session_id desc limit 1)),
      m.weight, m.reps, m.seconds
    from most m;
end $$;
revoke all on function or_private.exercise_history(uuid, uuid[], timestamptz) from public, anon, service_role;
grant execute on function or_private.exercise_history(uuid, uuid[], timestamptz) to authenticated;
