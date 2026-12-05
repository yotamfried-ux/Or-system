-- Or's feedback (Dec 2026):
--  * exercise library: Hebrew name with the English name under it, body area, how to perform, key points, common mistakes
--  * trainee progress: a free "general feeling" note next to each measurement
-- v1 RPCs are kept unchanged for existing callers; v2 adds the new fields.

alter table public.exercises
  add column name_en text not null default '' check (char_length(name_en) <= 160),
  add column key_points text not null default '' check (char_length(key_points) <= 2000),
  add column common_mistakes text not null default '' check (char_length(common_mistakes) <= 2000);

alter table public.progress_metrics
  add column note text check (note is null or char_length(note) <= 1000);
-- A day may hold only a note ("how I feel") without numbers.
alter table public.progress_metrics drop constraint progress_metrics_check;
alter table public.progress_metrics add constraint progress_metrics_check
  check (weight_kg is not null or steps is not null or body_fat_percent is not null or circumferences_cm <> '{}' or note is not null);

create function or_private.save_exercise_v2(
  p_id uuid, p_name text, p_name_en text, p_category text, p_equipment text[], p_instructions text,
  p_key_points text, p_common_mistakes text, p_notes text
)
returns public.exercises language plpgsql security definer set search_path = '' as $$
declare
  v_exercise public.exercises;
begin
  if not or_private.owns_training_catalog(auth.uid()) then
    raise exception using errcode = 'PT403', message = 'coach_required';
  end if;
  if p_id is null or p_equipment is null or cardinality(p_equipment) > 30
      or exists (select 1 from unnest(p_equipment) e where e is null or char_length(btrim(e)) not between 1 and 100) then
    raise exception using errcode = 'PT422', message = 'invalid_exercise_equipment_or_id';
  end if;
  insert into public.exercises(id, coach_id, name, name_en, category, equipment, instructions, key_points, common_mistakes, notes)
  values (p_id, auth.uid(), btrim(p_name), btrim(coalesce(p_name_en, '')), btrim(p_category), p_equipment, p_instructions,
    coalesce(p_key_points, ''), coalesce(p_common_mistakes, ''), p_notes)
  on conflict (id) do update set name = excluded.name, name_en = excluded.name_en, category = excluded.category,
    equipment = excluded.equipment, instructions = excluded.instructions, key_points = excluded.key_points,
    common_mistakes = excluded.common_mistakes, notes = excluded.notes, updated_at = now()
  where public.exercises.coach_id = auth.uid()
  returning * into v_exercise;
  if not found then
    raise exception using errcode = 'PT404', message = 'exercise_not_found';
  end if;
  return v_exercise;
end;
$$;

create function public.save_exercise_v2(
  p_id uuid, p_name text, p_name_en text, p_category text, p_equipment text[], p_instructions text,
  p_key_points text, p_common_mistakes text, p_notes text
)
returns public.exercises language sql set search_path = '' as $$
  select or_private.save_exercise_v2(p_id, p_name, p_name_en, p_category, p_equipment, p_instructions, p_key_points, p_common_mistakes, p_notes)
$$;
revoke all on function public.save_exercise_v2(uuid,text,text,text,text[],text,text,text,text),
  or_private.save_exercise_v2(uuid,text,text,text,text[],text,text,text,text) from public, anon, authenticated;
grant execute on function public.save_exercise_v2(uuid,text,text,text,text[],text,text,text,text),
  or_private.save_exercise_v2(uuid,text,text,text,text[],text,text,text,text) to authenticated;

create function or_private.record_progress_metrics_v2(
  p_relationship_id uuid, p_measured_on date, p_weight_kg numeric, p_steps integer,
  p_body_fat_percent numeric, p_circumferences_cm jsonb, p_note text, p_replace boolean
)
returns public.progress_metrics language plpgsql security definer set search_path = '' as $$
declare
  saved public.progress_metrics;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not coalesce(or_private.is_relationship_trainee(p_relationship_id), false) then
    raise insufficient_privilege using message = 'relationship_unavailable';
  end if;
  if p_measured_on is null or not isfinite(p_measured_on) or p_replace is null
    or (p_weight_kg is not null and not (p_weight_kg >= 0.01 and p_weight_kg < 9999.995))
    or (p_steps is not null and p_steps < 0)
    or (p_body_fat_percent is not null and not (p_body_fat_percent between 0 and 100))
    or not coalesce(or_private.valid_circumferences(p_circumferences_cm), false)
    or (v_note is not null and char_length(v_note) > 1000)
    or (p_weight_kg is null and p_steps is null and p_body_fat_percent is null and p_circumferences_cm = '{}' and v_note is null)
  then
    raise invalid_parameter_value using message = 'invalid_measurement';
  end if;

  insert into public.progress_metrics as previous (
    relationship_id, measured_on, weight_kg, steps, body_fat_percent, circumferences_cm, note
  ) values (p_relationship_id, p_measured_on, p_weight_kg, p_steps, p_body_fat_percent, p_circumferences_cm, v_note)
  on conflict (relationship_id, measured_on) do update set
    weight_kg = case when p_replace then excluded.weight_kg else coalesce(excluded.weight_kg, previous.weight_kg) end,
    steps = case when p_replace then excluded.steps else coalesce(excluded.steps, previous.steps) end,
    body_fat_percent = case when p_replace then excluded.body_fat_percent
      else coalesce(excluded.body_fat_percent, previous.body_fat_percent) end,
    circumferences_cm = case when p_replace then excluded.circumferences_cm
      else previous.circumferences_cm || excluded.circumferences_cm end,
    note = case when p_replace then excluded.note else coalesce(excluded.note, previous.note) end,
    updated_at = now()
  returning * into saved;
  return saved;
end;
$$;

create function public.record_progress_metrics_v2(
  p_relationship_id uuid, p_measured_on date, p_weight_kg numeric default null, p_steps integer default null,
  p_body_fat_percent numeric default null, p_circumferences_cm jsonb default '{}', p_note text default null,
  p_replace boolean default false
)
returns public.progress_metrics language sql set search_path = '' as $$
  select or_private.record_progress_metrics_v2(
    p_relationship_id, p_measured_on, p_weight_kg, p_steps, p_body_fat_percent, p_circumferences_cm, p_note, p_replace
  );
$$;
revoke all on function public.record_progress_metrics_v2(uuid,date,numeric,integer,numeric,jsonb,text,boolean),
  or_private.record_progress_metrics_v2(uuid,date,numeric,integer,numeric,jsonb,text,boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.record_progress_metrics_v2(uuid,date,numeric,integer,numeric,jsonb,text,boolean),
  or_private.record_progress_metrics_v2(uuid,date,numeric,integer,numeric,jsonb,text,boolean) to authenticated;
