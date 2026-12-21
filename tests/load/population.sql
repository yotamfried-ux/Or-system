-- Population snapshots for the isolated synthetic load database only.
-- psql -XqAt -v ON_ERROR_STOP=1 -f tests/load/population.sql
begin isolation level repeatable read read only;
do $guard$
begin
  if current_database()<>'or_verify' or to_regclass('scale_test.run') is null then
    raise exception 'Expected isolated scale fixture';
  end if;
end $guard$;
with counts(name,n) as (
  select 'auth.users', count(*) from auth.users
  union all
  select 'profiles', count(*) from profiles
  union all
  select 'coach_trainees', count(*) from coach_trainees
  union all
  select 'plans', count(*) from plans
  union all
  select 'plan_versions', count(*) from plan_versions
  union all
  select 'memberships', count(*) from memberships
  union all
  select 'membership_events', count(*) from membership_events
  union all
  select 'consents', count(*) from consents
  union all
  select 'program_versions', count(*) from program_versions
  union all
  select 'program_assignments', count(*) from program_assignments
  union all
  select 'calendar_workouts', count(*) from calendar_workouts
  union all
  select 'workout_sessions', count(*) from workout_sessions
  union all
  select 'workout_items', count(*) from workout_items
  union all
  select 'workout_sets', count(*) from workout_sets
  union all
  select 'progress_metrics', count(*) from progress_metrics
  union all
  select 'protein_entries', count(*) from protein_entries
  union all
  select 'chat_messages', count(*) from chat_messages
  union all
  select 'notifications', count(*) from notifications
  union all
  select 'checkin_schedules', count(*) from checkin_schedules
  union all
  select 'checkins', count(*) from checkins
  union all
  select 'private_media', count(*) from private_media
  union all
  select 'payment_records', count(*) from payment_records
  union all
  select 'payment_refunds', count(*) from payment_refunds
  union all
  select 'or_private.audit_events', count(*) from or_private.audit_events
  union all
  select 'privacy_requests', count(*) from privacy_requests
  union all
  select 'auth.email_outbox', count(*) from auth.email_outbox
  union all
  select 'or_private.export_jobs', count(*) from or_private.export_jobs
  union all
  select 'or_private.job_runs', count(*) from or_private.job_runs
)
select jsonb_object_agg(name,n) || jsonb_build_object(
  'oldestDay',(select min(scheduled_at)::date from calendar_workouts),
  'latestDay',(select max(scheduled_at)::date from calendar_workouts),
  'total',sum(n)
) from counts;
commit;
