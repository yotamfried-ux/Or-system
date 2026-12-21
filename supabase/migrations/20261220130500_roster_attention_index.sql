-- The roster probes a single (relationship, recipient) for urgent unread
-- items. A generic inbox scan can visit thousands of unrelated notices.
-- The transactional migration runner cannot use CREATE INDEX CONCURRENTLY.
-- Bound both waiting and index construction. Retry a failed migration only
-- in a suitable maintenance window, or prebuild the same index concurrently.
set local lock_timeout='2s';
set local statement_timeout='15s';
create index if not exists notifications_roster_attention
  on public.notifications(relationship_id,recipient_id)
  where read_at is null and kind in ('pain_reported','checkin_pain','checkin_low_score');
