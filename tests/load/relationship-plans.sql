-- Call via psql -XqtA on a synthetic cluster after mixed-runtime.
\set ON_ERROR_STOP on
begin read only;
set local statement_timeout='10s';
do $$ begin
  if current_database()<>'or_verify' or not exists(select from scale_test.run where completed=trainees) then
    raise exception 'synthetic dataset required';
  end if;
end $$;
select s.user_id as uid,s.id as sid,r.id as rel from auth.sessions s join public.coach_trainees r on s.user_id=r.trainee_id
 where s.not_after>now() and r.active order by r.id,s.not_after desc limit 1
\gset
select set_config('request.jwt.claims',json_build_object('sub',:'uid','session_id',:'sid','role','authenticated')::text,true) as claims,
  set_config('request.jwt.claim.sub',:'uid',true) as sub
\gset
set local role authenticated;
explain(analyze,buffers) select id,state from workout_sessions where relationship_id=:'rel' order by started_at desc,id limit 10;
explain(analyze,buffers) select measured_on,steps from progress_metrics where relationship_id=:'rel' order by measured_on desc limit 25;
explain(analyze,buffers) select id,created_at from chat_messages where relationship_id=:'rel' order by created_at desc,id limit 30;
rollback;
