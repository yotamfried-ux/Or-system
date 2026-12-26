-- The trainee's progress page opens with what changed: the weights that were lifted, computed from the saved sets, and a
-- choice not to see one's own weight there. The coach, her schedule of measuring and the reminders are not affected by it.
alter table public.trainee_preferences add column hide_weight boolean not null default false;

create function or_private.set_weight_hidden(rel uuid,hidden boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
  if or_private.is_relationship_trainee(rel) is not true or hidden is null then
    raise exception using errcode='42501',message='relationship_unavailable';
  end if;
  insert into public.trainee_preferences as p(relationship_id,hide_weight) values(rel,hidden)
    on conflict(relationship_id) do update set hide_weight=excluded.hide_weight;
end;
$$;

-- Both functions check access once. Through the row policies the check runs again for every set, which takes seconds after a year of
-- workouts. Only completed sets with a weight, in workouts that ended, count. An exercise that was swapped counts as the one that was done.

-- For each exercise and calendar month: the heaviest weight and the number of workouts. `last_*` is the exercise's latest workout.
create function or_private.strength_months(rel uuid)
returns table(exercise_id uuid,name text,month date,heaviest numeric,workouts integer,last_on date,last_weight numeric)
language plpgsql stable security definer set search_path='' as $$
#variable_conflict use_column
begin
  if rel is null or or_private.can_access(rel) is not true then
    raise exception using errcode='42501',message='relationship_unavailable';
  end if;
  return query
    with done as (
      select i.exercise_id,s.id as session_id,s.finished_at,(s.finished_at at time zone 'Asia/Jerusalem')::date as day,
        max(i.display_name) as display_name,max(p.weight_kg) as weight
      from public.workout_sessions s
      join public.workout_items i on i.session_id=s.id
      join public.workout_sets p on p.session_id=i.session_id and p.item_id=i.id and p.completed and p.weight_kg>0
      where s.relationship_id=rel and s.finished_at is not null
      group by i.exercise_id,s.id
    ), latest as (
      select distinct on (d.exercise_id) d.exercise_id,d.display_name,d.day,d.weight from done d
      order by d.exercise_id,d.finished_at desc,d.session_id desc
    )
    select d.exercise_id,l.display_name,date_trunc('month',d.day)::date,max(d.weight),count(*)::int,l.day,l.weight
    from done d join latest l on l.exercise_id=d.exercise_id
    group by d.exercise_id,l.display_name,l.day,l.weight,date_trunc('month',d.day)
    order by l.day desc,l.display_name,d.exercise_id,date_trunc('month',d.day);
end;
$$;

-- One exercise: the heaviest weight of each day on which it was done, oldest first. The last 400 days of it.
create function or_private.strength_days(rel uuid,exercise uuid)
returns table(day date,weight numeric)
language plpgsql stable security definer set search_path='' as $$
#variable_conflict use_column
begin
  if rel is null or or_private.can_access(rel) is not true then
    raise exception using errcode='42501',message='relationship_unavailable';
  end if;
  return query
    select x.day,x.weight from (
      select (s.finished_at at time zone 'Asia/Jerusalem')::date as day,max(p.weight_kg) as weight
      from public.workout_sessions s
      join public.workout_items i on i.session_id=s.id and i.exercise_id=exercise
      join public.workout_sets p on p.session_id=i.session_id and p.item_id=i.id and p.completed and p.weight_kg>0
      where s.relationship_id=rel and s.finished_at is not null
      group by 1 order by 1 desc limit 400
    ) x order by x.day;
end;
$$;

revoke all on function or_private.set_weight_hidden(uuid,boolean),or_private.strength_months(uuid),or_private.strength_days(uuid,uuid)
  from public,anon,authenticated,service_role;
grant execute on function or_private.set_weight_hidden(uuid,boolean),or_private.strength_months(uuid),or_private.strength_days(uuid,uuid) to authenticated;
