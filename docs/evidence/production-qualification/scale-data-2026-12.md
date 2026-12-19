# Scale & Data Qualification — Part A (`A3a`)

- **Date:** 2026-12-19
- **Branch:** `agy/orsys-scale`
- **Scope:** Static query inventory, pagination/N+1 remediations, composite indexes migration, pg Pool sizing math, transaction audit, and live read-only Cloud SQL backup/PITR check.

## 1. Query Inventory

| Query Site | Filter Cols | Order | Has LIMIT? | max_limit Cap? | N+1 Risk | Supporting Index |
|---|---|---|---|---|---|---|
| `src/lib/coach.ts` `coachClientCounts` | RLS (`coach_trainees`) | — (aggregate) | N/A | N/A | No | `idx_coach_trainees_coach_active_created` |
| `src/lib/coach.ts` `coachClientPage` | `active`, `notifications` / `memberships` EXISTS, `display_name` ILIKE | `ct.created_at` | Yes | **Fixed** (`clampLimit`, def 25, max 200) | No | `idx_coach_trainees_coach_active_created` |
| `src/lib/coach.ts` `coachClients` | RLS (`coach_trainees`) | `created_at` | **Fixed** (`LIMIT $1 OFFSET $2`) | **Fixed** (def 50, max 200) | No | **Added** `idx_coach_trainees_coach_created_id` |
| `src/lib/coach.ts` `attentionQueue` (`notifications`) | `read_at is null`, `kind = any($1)` | `created_at desc` | Yes (200) | Yes (200) | No | `idx_notifications_unread_created_desc` |
| `src/lib/coach.ts` `attentionQueue` (`pain_reports`) | `id = any($1)` | — | Bounded by notes (<=200) | Yes (<=200) | No | PK `pain_reports(id)` |
| `src/lib/coach.ts` `attentionQueue` (`memberships`) | `status = 'active'`, `ends_on <= $2` | **Fixed** `ends_on asc` | **Fixed** (200) | **Fixed** (200) | No | **Added** `idx_memberships_status_ends_on` |
| `src/lib/coach.ts` `todayAgenda` (`calendar_workouts`) | `scheduled_at` range, `state <> 'cancelled'` | `scheduled_at` | **Fixed** (200) | **Fixed** (200) | No | **Added** `idx_calendar_workouts_active_sched_at` |
| `src/lib/coach.ts` `todayAgenda` (`group_sessions`) | `scheduled_at` range, `state = 'planned'` | `scheduled_at` | **Fixed** (200) | **Fixed** (200) | No | **Added** `idx_group_sessions_planned_sched_at` |
| `src/lib/coach.ts` `weekSnapshot` | `scheduled_at` range, `state <> 'cancelled'` | group by day/state | N/A (agg) | N/A | No | `idx_calendar_workouts_active_sched_at` |
| `src/lib/clients.ts` `clientFilterCounts` | `search` ILIKE, RLS | — (aggregate) | N/A | N/A | No | `idx_coach_trainees_coach_active_created` |
| `src/lib/clients.ts` `clientPageRows` | delegates `coachClientPage` | `ct.created_at` | Yes | **Fixed** (def 50, max 200) | No | `idx_coach_trainees_coach_active_created` |
| `src/lib/clients.ts` `clientRows` (`notifications`) | **Fixed** `relationship_id = any($2)`, `read_at is null`, `kind` | — | Scoped to page | Yes (page) | No | `idx_notifications_rel_kind_unread` |
| `src/lib/clients.ts` `clientRows` (`checkin_schedules`) | **Fixed** `enabled = true`, `relationship_id = any($1) or null` | — | Scoped to page | Yes (page) | No | **Added** `idx_checkin_schedules_enabled_rel` |
| `src/lib/chat.ts` `loadThread` | `relationship_id`, optional `before` cursor | `created_at desc` | Yes | **Fixed** (def 50, max 200) | No | `chat_thread_history` / `idx_chat_messages_rel_created_desc` |
| `src/lib/chat.ts` `loadInbox` | `relationship_id in (...)` | `created_at desc` | Yes (was 500) | **Fixed** (200 ids, limit 200) | No | `idx_chat_messages_rel_created_desc` |
| `src/lib/workout/load.ts` `loadWorkout` (`prior`) | `session_id`, `unnest(item_ids)` | `u.item_id, set_ordinal asc` | Bounded by session items | N/A | **Fixed N+1** (`LATERAL`) | **Added** `idx_workout_items_session_order`, `idx_workout_sets_session_item_ordinal`, `idx_exercise_videos_live` |
| `src/app/api/v1/owner/customers/route.ts` | `filters` | `name` | Yes | Yes (def 25, max 100) | No | Read-only (security owns route.ts) |
| `src/server/exports.ts` | `export_payload_v1` | — | DB cap (20k check) | DB cap | No | Read-only (`savepoint` guarded) |
| `src/lib/client-profile.ts` (`loadClientProfile`) | `relationship_id` | various | Partial (missing on `notifications`/`program_assignments`) | No | **Open (read-only)** `program_versions` loop + calls `coachClients()` | See `CROSS_TRACK_REQUEST` |

## 2. Indexes Added (`supabase/migrations/20261219000000_scale_indexes.sql`)

- `idx_coach_trainees_coach_created_id` on `public.coach_trainees (coach_id, created_at desc, id)`
- `idx_memberships_status_ends_on` on `public.memberships (status, ends_on asc) where status = 'active'`
- `idx_calendar_workouts_active_sched_at` on `public.calendar_workouts (scheduled_at asc, id) where state <> 'cancelled'`
- `idx_group_sessions_planned_sched_at` on `public.group_sessions (scheduled_at asc, id) where state = 'planned'`
- `idx_workout_items_session_order` on `public.workout_items (session_id, group_order asc, exercise_order asc)`
- `idx_workout_sets_session_item_ordinal` on `public.workout_sets (session_id, item_id, ordinal asc)`
- `idx_exercise_videos_live` on `public.exercise_videos (exercise_id, reviewed_at desc) where withdrawn_at is null and reviewed_at is not null`
- `idx_checkin_schedules_enabled_rel` on `public.checkin_schedules (relationship_id, coach_id) where enabled = true`

## 3. Connection Pool Math (`src/lib/cloudsql-client.ts`)

Only one `new Pool(...)` exists in the repository (`src/lib/cloudsql-client.ts`). `src/lib/auth/db.ts` delegates through `withRequestContext`.

- **Cloud SQL (`or-review-pg`, `db-f1-micro`):** `max_connections` ≈ **25**; reserve **5** for admin/migrations/health checks → **20 usable**.
- **Staging (`or-review-staging`, `maxScale=3`):** `3 * 4 = 12 <= 20` (headroom 8).
- **Prod (`or-system`, `maxScale=5`, `containerConcurrency=80`):** `5 * 4 = 20 <= 20`.
- **Defaults via `resolvePoolConfig()`:** `PG_POOL_MAX=4` (clamped `[1, 20]`), `PG_IDLE_TIMEOUT_MS=30000`, `PG_CONNECTION_TIMEOUT_MS=5000`, `PG_STATEMENT_TIMEOUT_MS=10000` (passed natively as `statement_timeout` startup option, zero extra round trips).

## 4. Transaction Audit

- `src/lib/cloudsql-client.ts` `withRequestContext`: wraps every DB call in `BEGIN` / `SET LOCAL ROLE` / `COMMIT` with `ROLLBACK` on error and `client.release(true)` if rollback fails.
- `src/server/exports.ts` `pgServiceRpc`: wraps each RPC in `SAVEPOINT export_operation` / `RELEASE` / `ROLLBACK TO SAVEPOINT`.
- No unguarded multi-statement write sequences found in `scale`-owned files.

## 5. Cloud SQL Backup & PITR Status (Live Read-Only)

Command: `gcloud sql instances describe or-review-pg --project or-review-client --configuration=claude-ro`
- **Instances in project:** `or-review-pg` (`POSTGRES_15`, `db-f1-micro`, `10GB` disk).
- **Automated backups:** `enabled: true`, `startTime: 02:00` UTC, `retainedBackups: 7` (`COUNT`), `backupTier: STANDARD`.
- **PITR:** **DISABLED** (`pointInTimeRecoveryEnabled` absent; `transactionalLogStorageState: TRANSACTIONAL_LOG_STORAGE_STATE_UNSPECIFIED`, `transactionLogRetentionDays: 7`). Enable before production launch.

## 6. Next Steps Required for Task B (`A3b`)

- Submit ephemeral Postgres 15 Cloud Build run (`cloudbuild.p1-verify.yaml`) applying `20261219000000_scale_indexes.sql`.
- Seed synthetic dataset with **>=5,000 users / >=200,000 rows** and run `EXPLAIN (ANALYZE, BUFFERS)` on top queries to confirm no seq-scans on hot paths.
- Run `tests/load/production-suite.mjs` & `tests/load/owner-reads.mjs` (<=180s/scenario) against local/staging target verifying **p95 < 800ms, p99 < 1500ms, err < 1%**.
- Note: `coachClients()` cap (default 50, max 200) requires cross-track follow-up for `src/lib/client-profile.ts` and `coach/messages/[id]/page.tsx` to query a single relationship directly.
