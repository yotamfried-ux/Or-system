-- Joining can finish while there is no approved health declaration, or no approved terms for the plan: there is
-- nothing to sign yet. Each one is required again, with no further change, from the moment its approved text exists.
create or replace function or_private.save_onboarding(
  p_relationship_id uuid,p_expected_revision integer,p_patch jsonb,p_complete boolean
)
returns public.onboarding
language plpgsql security definer set search_path = ''
as $$
declare
  draft public.onboarding;
  existing public.onboarding;
  assigned_tier text;
begin
  if not coalesce(or_private.is_relationship_trainee(p_relationship_id),false) then
    raise exception using errcode = '42501', message = 'relationship_unavailable';
  end if;
  if p_expected_revision is null or p_expected_revision < 0 or p_complete is null
    or jsonb_typeof(p_patch) is distinct from 'object' or pg_column_size(p_patch)>32768 then
    raise exception using errcode = '22023', message = 'invalid_onboarding_input';
  end if;
  if exists (
    select 1 from jsonb_each(p_patch) e
    where e.key not in (
      'full_name','birth_date','age_years','email','phone','preferred_address','city','tier',
      'motivation','daily_routine','previous_experience','training_levels','workouts_per_week',
      'workout_minutes','training_location','equipment','goals','exercise_preferences','preferred_training_times','priorities','success_criteria','consistency','body_focus','goal_choices'
    )
    or (jsonb_typeof(e.value) <> 'null' and jsonb_typeof(e.value) <> case
      when e.key in ('age_years','workouts_per_week','workout_minutes') then 'number'
      when e.key in ('training_levels','equipment','goals','goal_choices') then 'array'
      else 'string' end)
  ) then
    raise exception using errcode = '22023', message = 'invalid_onboarding_input';
  end if;
  if exists (
    select 1 from jsonb_each(p_patch) e
    cross join lateral jsonb_array_elements(case when jsonb_typeof(e.value) = 'array' then e.value else '[]'::jsonb end) as option(item)
    where jsonb_typeof(option.item) <> 'string'
  ) then
    raise exception using errcode = '22023', message = 'invalid_onboarding_options';
  end if;

  perform 1 from public.coach_trainees r where r.id = p_relationship_id and r.active for update;
  if not found then raise exception using errcode = '42501', message = 'relationship_unavailable'; end if;

  select * into existing from public.onboarding o where o.relationship_id = p_relationship_id;
  if coalesce(existing.revision,0) <> p_expected_revision then
    raise exception using errcode = '40001', message = 'stale_onboarding_revision';
  end if;
  draft := jsonb_populate_record(existing,p_patch);
  draft.relationship_id := p_relationship_id;
  draft.revision := p_expected_revision + 1;
  draft.updated_at := now();
  draft.completed_at := existing.completed_at;
  draft.full_name := btrim(draft.full_name);

  select m.tier into assigned_tier from public.memberships m
  where m.relationship_id = p_relationship_id and m.status = 'active';

  if draft.birth_date > or_private.today() or draft.birth_date < (or_private.today() - interval '130 years')::date
    or (assigned_tier is not null and draft.tier is not null and draft.tier <> assigned_tier) then
    raise exception using errcode = '22023', message = 'invalid_onboarding_input';
  end if;

  if p_complete or existing.completed_at is not null then
    if draft.full_name is null or (draft.birth_date is null and draft.age_years is null)
      or draft.email is null or draft.phone is null or draft.preferred_address is null or draft.city is null
      or draft.tier is null then
      raise exception using errcode = '22023', message = 'onboarding_fields_required';
    end if;

    if p_complete and (
      (or_private.active_content('health',null) is not null and not exists (
        select 1 from public.health_declarations h where h.relationship_id = p_relationship_id
          and h.expires_on > or_private.today()
          and h.content_version_id = or_private.active_content('health',null)
      )) or (or_private.active_content('terms',draft.tier) is not null and not exists (
        select 1 from public.consents c where c.relationship_id = p_relationship_id
          and c.content_version_id = or_private.active_content('terms',draft.tier)
      ))
    ) then
      raise exception using errcode = '22023', message = 'onboarding_consents_required';
    end if;
    draft.completed_at := coalesce(existing.completed_at,now());
  end if;

  insert into public.onboarding select (draft).*
  on conflict (relationship_id) do update set
    revision = excluded.revision, full_name = excluded.full_name, birth_date = excluded.birth_date,
    age_years = excluded.age_years, email = excluded.email, phone = excluded.phone,
    preferred_address = excluded.preferred_address, city = excluded.city, tier = excluded.tier,
    motivation = excluded.motivation, daily_routine = excluded.daily_routine,
    previous_experience = excluded.previous_experience, training_levels = excluded.training_levels,
    workouts_per_week = excluded.workouts_per_week, workout_minutes = excluded.workout_minutes,
    training_location = excluded.training_location, equipment = excluded.equipment, goals = excluded.goals,
    exercise_preferences = excluded.exercise_preferences, preferred_training_times = excluded.preferred_training_times,
    priorities = excluded.priorities, success_criteria = excluded.success_criteria, consistency = excluded.consistency, body_focus = excluded.body_focus, goal_choices = excluded.goal_choices,
    updated_at = excluded.updated_at, completed_at = excluded.completed_at;
  return draft;
end;
$$;
