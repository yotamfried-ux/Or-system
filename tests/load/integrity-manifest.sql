-- Disposable synthetic clusters only. Stable JSONB field order and two
-- independent, order-insensitive 64-bit checksums. Counts detect duplicates.
-- Include objects and audit history. Normalize only the expected defaults of
-- additive columns when comparing pre-upgrade rows across releases.
\set ON_ERROR_STOP on
begin isolation level repeatable read read only;
set local timezone='UTC';
do $$ begin
  if current_database() not in ('or_verify','or_restore') or to_regclass('scale_test.run') is null
    or not exists(select from scale_test.run where completed=trainees)
    then raise exception 'synthetic dataset required'; end if;
end $$;
select format(
  'select %L, count(*),coalesce(bit_xor(hashtextextended(j,7)),0),coalesce(sum(hashtextextended(j,137)),0)
   from (select %s as j from %I.%I as t) s',
  schemaname||'.'||tablename,
  case when tablename='export_jobs' then
    $x$(case when to_jsonb(t)->>'preview_digest' is null then to_jsonb(t)-'preview_digest' else to_jsonb(t) end)::text$x$
    when tablename='email_outbox' then
    $x$(case when to_jsonb(t)->>'lease_id' is null then to_jsonb(t)-'lease_id' else to_jsonb(t) end)::text$x$
    when tablename='exercises' then
    $x$(case when to_jsonb(t)->'alternatives_na'='false'::jsonb then to_jsonb(t)-'alternatives_na' else to_jsonb(t) end)::text$x$
    when tablename='medical_clearances' then
    $x$(case when to_jsonb(t)->>'submitted_policy_version' is null and to_jsonb(t)->>'separate_renewal'='false'
      then to_jsonb(t)-'submitted_policy_version'-'separate_renewal' else to_jsonb(t) end)::text$x$
    when tablename='medical_policies' then
    $x$(case when to_jsonb(t)->>'validity_basis' is null and to_jsonb(t)->>'enforce_workout_start'='false'
      then to_jsonb(t)-'validity_basis'-'enforce_workout_start' else to_jsonb(t) end)::text$x$
    when tablename='pi_reports' then
    $x$(case when to_jsonb(t)->>'claim_id' is null then to_jsonb(t)-'claim_id' else to_jsonb(t) end)::text$x$
    when tablename='invitations' then
    $x$(case when to_jsonb(t)->>'cancelled_at' is null then to_jsonb(t)-'cancelled_at' else to_jsonb(t) end)::text$x$
    when tablename='calendar_workouts' then
    -- kind has no single default: rows of before the column get it from the membership.
    $x$((case when to_jsonb(t)->>'series_id' is null then to_jsonb(t)-'series_id' else to_jsonb(t) end)-'kind'
      -(case when to_jsonb(t)->>'duration_minutes'='60' then 'duration_minutes' else '' end)
      -(case when to_jsonb(t)->>'has_time'='true' then 'has_time' else '' end)
      -array(select k from unnest(array['missed_at','move_state','move_from','move_asked_at','fixed_day']) k where to_jsonb(t)->>k is null))::text$x$
    when tablename='chat_mentions' then
    $x$(case when to_jsonb(t)->>'note_id' is null then to_jsonb(t)-'note_id' else to_jsonb(t) end)::text$x$
    when tablename='late_changes' then
    $x$(case when to_jsonb(t)->>'returned_at' is null then to_jsonb(t)-'returned_at' else to_jsonb(t) end)::text$x$
    when tablename='group_sessions' then
    $x$((case when to_jsonb(t)->>'duration_minutes'='60' then to_jsonb(t)-'duration_minutes' else to_jsonb(t) end)
      -array(select k from unnest(array['capacity','sign_up']) k where to_jsonb(t)->>k is null))::text$x$
    when tablename='programs' then
    -- "reusable" is filled from the assignments when it is added, so it is left out as a whole.
    $x$(to_jsonb(t)-'reusable'-case when to_jsonb(t)->>'archived_at' is null then 'archived_at' else '' end
      -case when to_jsonb(t)->>'continues' is null then 'continues' else '' end)::text$x$
    when tablename='workout_sets' then
    $x$(to_jsonb(t)-case when to_jsonb(t)->>'prescribed_reps_max' is null then 'prescribed_reps_max' else '' end
      -case when to_jsonb(t)->>'prescribed_seconds' is null then 'prescribed_seconds' else '' end
      -case when to_jsonb(t)->>'seconds' is null then 'seconds' else '' end)::text$x$
    when tablename='program_assignments' then
    $x$(case when to_jsonb(t)->>'replaced_by' is null then to_jsonb(t)-'replaced_by' else to_jsonb(t) end)::text$x$
    when tablename='checkin_schedules' then
    $x$(case when to_jsonb(t)->>'any_plan'='false' then to_jsonb(t)-'any_plan' else to_jsonb(t) end)::text$x$
    when tablename='checkins' then
    $x$(case when to_jsonb(t)->>'requested_at' is null then to_jsonb(t)-'requested_at' else to_jsonb(t) end)::text$x$
    when tablename='notifications' then
    $x$(case when to_jsonb(t)->>'snoozed_until' is null then to_jsonb(t)-'snoozed_until' else to_jsonb(t) end)::text$x$
    when tablename='plan_versions' then
    $x$(to_jsonb(t)-case when to_jsonb(t)->>'title' is null then 'title' else '' end
      -case when to_jsonb(t)->>'price_basis' is null then 'price_basis' else '' end)::text$x$
    when tablename='memberships' then
    $x$(to_jsonb(t)-case when to_jsonb(t)->>'price_basis' is null then 'price_basis' else '' end
      -case when to_jsonb(t)->>'renewal_price_minor' is null then 'renewal_price_minor' else '' end
      -case when to_jsonb(t)->>'renewal_price_months' is null then 'renewal_price_months' else '' end)::text$x$
    when tablename='trainee_preferences' then
    $x$(case when to_jsonb(t)->>'hide_weight'='false' then to_jsonb(t)-'hide_weight' else to_jsonb(t) end)::text$x$
    when tablename='payment_records' then
    $x$(case when to_jsonb(t)->>'charge_id' is null then to_jsonb(t)-'charge_id' else to_jsonb(t) end)::text$x$
    else 'to_jsonb(t)::text' end,schemaname,tablename)
from pg_tables where schemaname in ('auth','public','storage','scale_test','or_private')
order by schemaname collate "C",tablename collate "C"
\gexec
commit;
