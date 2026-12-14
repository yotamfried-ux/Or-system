-- Composite partial indexes for coach dashboard & client roster queries (Q12).
create index if not exists idx_calendar_workouts_rel_sched_active
  on public.calendar_workouts (relationship_id, scheduled_at)
  where state <> 'cancelled';

create index if not exists idx_workout_sessions_rel_finished_desc
  on public.workout_sessions (relationship_id, finished_at desc)
  where finished_at is not null;

create index if not exists idx_notifications_unread_created_desc
  on public.notifications (created_at desc, kind)
  where read_at is null;

create index if not exists idx_checkins_rel_sched_open
  on public.checkins (relationship_id, scheduled_date)
  where status <> 'submitted';

create index if not exists idx_memberships_rel_active
  on public.memberships (relationship_id)
  where status = 'active';
