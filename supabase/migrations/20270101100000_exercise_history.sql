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
    with done as (
      select i.exercise_id as id, i.group_order, i.exercise_order, w.ordinal, w.weight_kg, w.reps, w.seconds,
        dense_rank() over (partition by i.exercise_id order by s.finished_at desc, s.id desc) as turn
      from public.workout_sessions s join public.workout_items i on i.session_id = s.id
      join public.workout_sets w on w.session_id = i.session_id and w.item_id = i.id
      where s.relationship_id = p_relationship_id and s.finished_at < p_before and i.exercise_id = any(p_exercises) and w.completed)
    select d.id,
      jsonb_agg(jsonb_build_object('weightKg', d.weight_kg, 'reps', d.reps, 'seconds', d.seconds) order by d.group_order, d.exercise_order, d.ordinal) filter (where d.turn = 1),
      max(d.weight_kg), max(d.reps), max(d.seconds)
    from done d group by d.id;
end $$;
revoke all on function or_private.exercise_history(uuid, uuid[], timestamptz) from public, anon, service_role;
grant execute on function or_private.exercise_history(uuid, uuid[], timestamptz) to authenticated;
