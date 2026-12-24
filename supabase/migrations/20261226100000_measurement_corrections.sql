-- A trainee corrects or removes a measurement that was entered wrongly, and can change the fixed side of one limb.
-- `seen` is the row's updated_at as the trainee read it: a row that changed since then is left as it is.
create function or_private.amend_measurement(
  rel uuid,p_on date,seen timestamptz,p_new_on date,p_weight numeric,p_steps integer,p_fat numeric,p_circ jsonb,p_note text
)
returns void language plpgsql security definer set search_path='' as $$
declare
  row public.progress_metrics;
  v_note text:=nullif(btrim(coalesce(p_note,'')),'');
begin
  if or_private.is_relationship_trainee(rel) is not true then
    raise exception using errcode='42501',message='relationship_unavailable';
  end if;
  if p_new_on is null or not isfinite(p_new_on) or p_new_on>or_private.today() then
    raise exception using errcode='22023',message='invalid_measurement_date';
  end if;
  if (p_weight is not null and not (p_weight>=0.01 and p_weight<9999.995))
    or (p_steps is not null and p_steps<0)
    or (p_fat is not null and not (p_fat between 0 and 100))
    or not coalesce(or_private.valid_circumferences(p_circ),false)
    or (v_note is not null and char_length(v_note)>1000)
    or (p_weight is null and p_steps is null and p_fat is null and p_circ='{}' and v_note is null) then
    raise exception using errcode='22023',message='invalid_measurement';
  end if;
  select * into row from public.progress_metrics where relationship_id=rel and measured_on=p_on for update;
  if not found or row.updated_at is distinct from seen then
    -- The answer to an earlier attempt was lost, and the correction is already there.
    if exists(select from public.progress_metrics m where m.relationship_id=rel and m.measured_on=p_new_on
      and m.weight_kg is not distinct from round(p_weight,2) and m.steps is not distinct from p_steps
      and m.body_fat_percent is not distinct from round(p_fat,2) and m.circumferences_cm=p_circ
      and m.note is not distinct from v_note) then return; end if;
    raise exception using errcode='PT409',message='stale_revision';
  end if;
  begin
    update public.progress_metrics set measured_on=p_new_on,weight_kg=p_weight,steps=p_steps,body_fat_percent=p_fat,
      circumferences_cm=p_circ,note=v_note,updated_at=clock_timestamp()
      where relationship_id=rel and measured_on=p_on;
  exception when unique_violation then
    raise exception using errcode='PT409',message='measurement_date_taken';
  end;
  perform or_private.audit('measurement_corrected',rel,null);
end;
$$;

create function or_private.remove_measurement(rel uuid,p_on date,seen timestamptz)
returns void language plpgsql security definer set search_path='' as $$
declare found_at timestamptz;
begin
  if or_private.is_relationship_trainee(rel) is not true then
    raise exception using errcode='42501',message='relationship_unavailable';
  end if;
  select updated_at into found_at from public.progress_metrics where relationship_id=rel and measured_on=p_on for update;
  -- Removing it again changes nothing.
  if not found then return; end if;
  if found_at is distinct from seen then raise exception using errcode='PT409',message='stale_revision'; end if;
  if exists(select from or_private.legal_holds h where h.profile_id=auth.uid() and h.released_at is null) then
    raise exception using errcode='PT409',message='measurement_on_hold';
  end if;
  delete from public.progress_metrics where relationship_id=rel and measured_on=p_on;
  -- That it happened, never what was measured.
  perform or_private.audit('measurement_removed',rel,null);
end;
$$;

create function or_private.set_measurement_side(rel uuid,limb text,side text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if or_private.is_relationship_trainee(rel) is not true or limb is null or limb not in ('arm','leg') then
    raise exception using errcode='42501',message='relationship_unavailable';
  end if;
  insert into public.trainee_preferences as p(relationship_id,arm,leg)
    values(rel,case when limb='arm' then side end,case when limb='leg' then side end)
    on conflict(relationship_id) do update set arm=coalesce(excluded.arm,p.arm),leg=coalesce(excluded.leg,p.leg);
end;
$$;

revoke all on function or_private.amend_measurement(uuid,date,timestamptz,date,numeric,integer,numeric,jsonb,text),
  or_private.remove_measurement(uuid,date,timestamptz),or_private.set_measurement_side(uuid,text,text) from public,anon;
grant execute on function or_private.amend_measurement(uuid,date,timestamptz,date,numeric,integer,numeric,jsonb,text),
  or_private.remove_measurement(uuid,date,timestamptz),or_private.set_measurement_side(uuid,text,text) to authenticated;
