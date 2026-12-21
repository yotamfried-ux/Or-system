-- P05/P06. Fail fast if a populated catalog cannot be locked in a maintenance window.
set local lock_timeout='2s';
create extension if not exists pg_trgm with schema extensions;
create index exercises_coach_order_idx on public.exercises(coach_id,(archived_at is not null),name,id);
create index exercises_text_search_idx on public.exercises using gin
  ((name || chr(10) || name_en || chr(10) || category || chr(10) || muscles) extensions.gin_trgm_ops);
create index exercise_live_video_idx on public.exercise_videos(exercise_id,reviewed_at desc,id)
  where reviewed_at is not null and withdrawn_at is null;
