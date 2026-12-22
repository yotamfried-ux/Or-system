-- The original bonus writer upserted and removed assignments without checking
-- what the coach saw. Keep old insert callers compatible. Reuse the existing
-- full-precision activation timestamp so populated tables need no backfill.
create function public.set_trainee_bonus_v2(p_relationship_id uuid,p_exercise_id uuid,
    p_prescription jsonb,p_expected_activation timestamptz)
returns void language plpgsql security definer set search_path='' as $$
declare
  observed timestamptz;
begin
  if or_private.is_relationship_coach(p_relationship_id) is not true then
    raise exception using errcode='PT404',message='relationship_not_found';
  end if;
  -- Serialize creates too, even when there is no bonus row to lock.
  perform from public.coach_trainees where id=p_relationship_id and coach_id=auth.uid() and active for update;
  if not found then raise exception using errcode='PT404',message='relationship_not_found'; end if;
  select activated_at into observed from public.trainee_bonuses
    where relationship_id=p_relationship_id and exercise_id=p_exercise_id for update;
  if observed is distinct from p_expected_activation or (observed is null and p_prescription is null) then
    raise exception using errcode='PT409',message='bonus_revision_conflict';
  end if;
  perform or_private.set_trainee_bonus_v1(p_relationship_id,p_exercise_id,p_prescription);
  if p_prescription is not null then
    update public.trainee_bonuses
      set activated_at=greatest(clock_timestamp(),observed+interval '1 microsecond')
      where relationship_id=p_relationship_id and exercise_id=p_exercise_id;
  end if;
end $$;
create or replace function public.set_trainee_bonus_v1(p_relationship_id uuid,p_exercise_id uuid,p_prescription jsonb)
returns void language sql set search_path='' as $$
  select public.set_trainee_bonus_v2(p_relationship_id,p_exercise_id,p_prescription,null)
$$;
revoke all on function or_private.set_trainee_bonus_v1(uuid,uuid,jsonb),
  public.set_trainee_bonus_v2(uuid,uuid,jsonb,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.set_trainee_bonus_v2(uuid,uuid,jsonb,timestamptz) to authenticated;
