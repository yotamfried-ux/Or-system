-- P05/P06 Q08. One revision for the editor, archive state, reviews and alternatives.
-- A missing revision means INSERT only, even for historical clients.
alter table public.exercises add column alternatives_na boolean not null default false;

create or replace function or_private.save_exercise_v3(
  p_id uuid, p_name text, p_category text, p_equipment text[], p_instructions text,
  p_common_mistakes text, p_name_en text default '', p_key_points text default '',
  p_notes text default '', p_expected_revision integer default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare rev integer;
begin
  if not or_private.owns_training_catalog(auth.uid()) then
    raise sqlstate 'PT403' using message='coach_required';
  end if;
  if p_id is null or p_equipment is null or cardinality(p_equipment)>30 or
     exists(select from unnest(p_equipment) e where e is null or length(btrim(e)) not between 1 and 100) then
    raise sqlstate 'PT422' using message='invalid_exercise_equipment_or_id';
  end if;
  if p_expected_revision is null then
    insert into public.exercises(id,coach_id,name,category,equipment,instructions,common_mistakes,name_en,key_points,notes)
    values(p_id,auth.uid(),btrim(p_name),btrim(p_category),p_equipment,p_instructions,
           coalesce(p_common_mistakes,''),btrim(coalesce(p_name_en,'')),coalesce(p_key_points,''),p_notes)
    on conflict(id) do nothing returning revision into rev;
    if not found and not exists(select from public.exercises where id=p_id and coach_id=auth.uid()) then
      raise sqlstate 'PT404' using message='exercise_not_found';
    end if;
  else
    update public.exercises set name=btrim(p_name), category=btrim(p_category), equipment=p_equipment,
      instructions=p_instructions, common_mistakes=coalesce(p_common_mistakes,''),
      name_en=btrim(coalesce(p_name_en,'')), key_points=coalesce(p_key_points,''), notes=p_notes,
      revision=revision+1, updated_at=now()
    where id=p_id and coach_id=auth.uid() and revision=p_expected_revision and p_expected_revision>0
    returning revision into rev;
  end if;
  if rev is null then raise sqlstate 'PT409' using message='exercise_revision_conflict'; end if;
  return jsonb_build_object('id',p_id,'revision',rev);
end $$;

create or replace function or_private.save_exercise_v2(
  p_id uuid, p_name text, p_name_en text, p_category text, p_equipment text[], p_instructions text,
  p_key_points text, p_common_mistakes text, p_notes text
) returns public.exercises language plpgsql security definer set search_path='' as $$
begin
  perform or_private.save_exercise_v3(p_id,p_name,p_category,p_equipment,p_instructions,
    p_common_mistakes,p_name_en,p_key_points,p_notes,null);
  return (select e from public.exercises e where id=p_id and coach_id=auth.uid());
end $$;

create or replace function or_private.save_exercise_v1(
  p_id uuid, p_name text, p_category text, p_equipment text[], p_instructions text, p_notes text
) returns public.exercises language sql security definer set search_path='' as $$
  select or_private.save_exercise_v2(p_id,p_name,'',p_category,p_equipment,p_instructions,'','',p_notes)
$$;

-- p_video = NULL preserves all existing reviews. An explicit replacement only
-- withdraws the displayed video, leaving other licensed/AI assets intact.
create function public.edit_exercise_v1(
  p_id uuid, p_expected_revision integer, p_name text, p_category text, p_equipment text[],
  p_instructions text, p_common_mistakes text, p_name_en text, p_key_points text, p_notes text,
  p_muscles text, p_video text, p_alternatives_na boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare receipt jsonb; current_video public.exercise_videos; new_id uuid;
begin
  receipt := or_private.save_exercise_v3(p_id,p_name,p_category,p_equipment,p_instructions,
    p_common_mistakes,p_name_en,p_key_points,p_notes,p_expected_revision);
  update public.exercises set muscles=btrim(p_muscles), alternatives_na=p_alternatives_na
    where id=p_id and coach_id=auth.uid();
  if p_video is not null then
    select * into current_video from public.exercise_videos where exercise_id=p_id
      and reviewed_at is not null and withdrawn_at is null order by reviewed_at desc,id limit 1;
    if current_video.url is distinct from p_video then
      if current_video.id is not null then
        perform or_private.approve_exercise_video_v1(current_video.id,false);
      end if;
      if p_video<>'' then
        new_id := gen_random_uuid();
        perform or_private.add_exercise_video_v1(p_id,new_id,p_video,'coach','');
        perform or_private.approve_exercise_video_v1(new_id,true);
      end if;
    end if;
  end if;
  return receipt;
end $$;

create function or_private.advance_exercise(p_id uuid,p_expected_revision integer)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not or_private.owns_training_catalog(auth.uid()) then
    raise sqlstate 'PT403' using message='coach_required';
  end if;
  update public.exercises set revision=revision+1,updated_at=now()
    where id=p_id and coach_id=auth.uid() and revision=p_expected_revision and p_expected_revision>0;
  if not found then raise sqlstate 'PT409' using message='exercise_revision_conflict'; end if;
end $$;

create function public.set_exercise_archived_v2(p_id uuid,p_archived boolean,p_expected_revision integer)
returns public.exercises language plpgsql security definer set search_path='' as $$
begin
  perform or_private.advance_exercise(p_id,p_expected_revision);
  return or_private.set_exercise_archived_v1(p_id,p_archived);
end $$;

create function public.approve_exercise_video_v2(p_id uuid,p_approved boolean,p_expected_revision integer)
returns public.exercise_videos language plpgsql security definer set search_path='' as $$
begin
  perform or_private.advance_exercise((select exercise_id from public.exercise_videos where id=p_id),p_expected_revision);
  return or_private.approve_exercise_video_v1(p_id,p_approved);
end $$;

create function public.set_exercise_alternative_v2(p_exercise_id uuid,p_alternative_id uuid,p_enabled boolean,p_expected_revision integer)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform or_private.advance_exercise(p_exercise_id,p_expected_revision);
  perform or_private.set_exercise_alternative_v1(p_exercise_id,p_alternative_id,p_enabled);
  if p_enabled then update public.exercises set alternatives_na=false where id=p_exercise_id; end if;
end $$;

revoke all on function or_private.exercise_muscles(uuid,text),
  or_private.advance_exercise(uuid,integer),
  or_private.save_exercise_v3(uuid,text,text,text[],text,text,text,text,text,integer),
  or_private.set_exercise_archived_v1(uuid,boolean), public.set_exercise_archived_v1(uuid,boolean),
  or_private.approve_exercise_video_v1(uuid,boolean), public.approve_exercise_video_v1(uuid,boolean),
  or_private.set_exercise_alternative_v1(uuid,uuid,boolean), public.set_exercise_alternative_v1(uuid,uuid,boolean)
  from public,anon,authenticated,service_role;
revoke all on function public.save_exercise_v3(uuid,text,text,text[],text,text,text,text,text,integer),
  public.edit_exercise_v1(uuid,integer,text,text,text[],text,text,text,text,text,text,text,boolean),
  public.set_exercise_archived_v2(uuid,boolean,integer), public.approve_exercise_video_v2(uuid,boolean,integer),
  public.set_exercise_alternative_v2(uuid,uuid,boolean,integer) from public,anon,service_role;
grant execute on function public.save_exercise_v3(uuid,text,text,text[],text,text,text,text,text,integer),
  public.edit_exercise_v1(uuid,integer,text,text,text[],text,text,text,text,text,text,text,boolean),
  public.set_exercise_archived_v2(uuid,boolean,integer), public.approve_exercise_video_v2(uuid,boolean,integer),
  public.set_exercise_alternative_v2(uuid,uuid,boolean,integer) to authenticated;
