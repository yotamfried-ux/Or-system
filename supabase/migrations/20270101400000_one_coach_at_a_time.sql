-- A trainee has one coach at a time. A second coach's invitation used to add a second active relationship, and the
-- application then worked with either of the two, so what the trainee filled in could reach the wrong coach.
-- Pairs that already exist are left as they are: choosing between them is a decision about real people.
create function or_private.one_coach_at_a_time()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if not new.active or (tg_op='UPDATE' and old.active) then return new; end if;
  -- Two invitations accepted at the same moment wait for each other here.
  perform pg_advisory_xact_lock(hashtextextended('coach_of:'||new.trainee_id,0));
  if exists(select from public.coach_trainees r where r.trainee_id=new.trainee_id and r.active and r.coach_id<>new.coach_id) then
    raise exception using errcode='42501',message='trainee_has_coach';
  end if;
  return new;
end $$;
revoke all on function or_private.one_coach_at_a_time() from public,anon,authenticated,service_role;
create trigger one_coach_at_a_time before insert or update of active on public.coach_trainees
  for each row execute function or_private.one_coach_at_a_time();
