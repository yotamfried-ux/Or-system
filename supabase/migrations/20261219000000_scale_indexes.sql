-- Scale indexes for list/agenda/workout/roster hot paths (A3a).
-- All statements are idempotent (CREATE INDEX IF NOT EXISTS) and safe to re-run.

-- coachClients(): ordered roster scan by coach including inactive relationships
create index if not exists idx_coach_trainees_coach_created_id
  on public.coach_trainees (coach_id, created_at desc, id);

-- attentionQueue(): active memberships expiring soon, ordered by ends_on
create index if not exists idx_memberships_status_ends_on
  on public.memberships (status, ends_on asc)
  where status = 'active';

-- todayAgenda(): non-cancelled calendar workouts in a UTC day window
create index if not exists idx_calendar_workouts_active_sched_at
  on public.calendar_workouts (scheduled_at asc, id)
  where state <> 'cancelled';

-- todayAgenda(): planned group sessions in a UTC day window
create index if not exists idx_group_sessions_planned_sched_at
  on public.group_sessions (scheduled_at asc, id)
  where state = 'planned';

-- loadWorkout(): ordered items and sets per session
create index if not exists idx_workout_items_session_order
  on public.workout_items (session_id, group_order asc, exercise_order asc);

create index if not exists idx_workout_sets_session_item_ordinal
  on public.workout_sets (session_id, item_id, ordinal asc);

-- loadWorkout(): reviewed non-withdrawn exercise videos
create index if not exists idx_exercise_videos_live
  on public.exercise_videos (exercise_id, reviewed_at desc)
  where withdrawn_at is null and reviewed_at is not null;

-- clientRows(): enabled check-in schedules scoped to relationship or tier default
create index if not exists idx_checkin_schedules_enabled_rel
  on public.checkin_schedules (relationship_id, coach_id)
  where enabled = true;
