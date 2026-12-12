alter table public.exercises add column muscles text not null default '' check(length(muscles)<=500);
create function or_private.exercise_muscles(exercise uuid, description text) returns void
 language plpgsql security definer set search_path='' as $$
begin
 if or_private.is_coach() is not true then raise insufficient_privilege; end if;
 update public.exercises set muscles=btrim(description) where id=exercise and coach_id=auth.uid();
 if not found then raise insufficient_privilege; end if;
end $$;
grant execute on function or_private.exercise_muscles(uuid,text) to authenticated;
