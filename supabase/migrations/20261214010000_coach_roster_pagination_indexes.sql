-- Composite index for SQL-paginated coach roster queries (Q12).
create index if not exists idx_coach_trainees_coach_active_created
  on public.coach_trainees (coach_id, active, created_at);
