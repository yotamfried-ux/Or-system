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

---

# Scale & Data Qualification — Part B (`A3b`)

- **Date:** 2026-12-19
- **Branch:** `agy/orsys-scale` (commit `3549d3b`)
- **Cloud Build (`_TIER=database`, async):** `e0599354-5ce0-4f6f-a7ec-325753fb1fdf` (submitted; awaiting completion)

## 1. Cross-Track Client Profile & Helper Fixes
- `src/lib/coach.ts`: added `coachClientById(coachId, clientId, sharedClient?)` single-row lookup (`where ct.coach_id = $1 and ct.id = $2 limit 1`, fail-closed when `session.userId !== coachId`). Ready for `src/app/(coach)/coach/messages/[id]/page.tsx` in `scale-c`.
- `src/lib/client-profile.ts`: replaced `coachClients().find(...)` with `coachClientById`, capped `notifications` (`limit 200`) and `program_assignments` (`limit 50`), and batched `program_versions` N+1 into a single `.in("program_id", ...).in("version", ...)` query.
- Unit tests: `tests/scale-client-profile.test.ts`.

## 2. Synthetic Scale Baseline & Ephemeral EXPLAIN Pipeline
- `tests/load/synthetic-generator.mjs`: added `coaches` and `S2_EXPLAIN` tier (`200` coaches, `5,000` trainees = `5,200` users, `>200k` meaningful records).
- `scripts/load/explain-hot-queries.mjs`: enforces `OR_EPHEMERAL=1` + loopback-only guard; seeds `200` coaches / `5,000` trainees (`5,200` users) and `~270,400` rows across `calendar_workouts` (100k), `chat_messages` (60k), `progress_metrics` (50k), `notifications` (25k), `group_sessions` (15k), `memberships` (5k), `coach_trainees` (5k), `profiles` (5.2k), `programs`/`program_versions`/`program_assignments`.
- Runs `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` on 11 hot queries; fails on any `Seq Scan` over a table `>10k` rows or `Execution Time >200ms`.
- Wired via `scripts/verify/explain.sh` and 1 added call in `scripts/verify/cluster.sh` under `schema)`.

## 3. Load Suite & Production Target Guard
- `tests/load/load-guard.mjs`: validates `LOAD_BASE_URL` (fallback `OR_TEST_APP_URL`); refuses any hostname containing `or-system-` (case-insensitive) with exit code `2`. Exports SLO targets (`p95 < 800ms`, `p99 < 1500ms`, `errorRate < 1%`, `scenarioTimeoutMs = 180_000`).
- `tests/load/production-suite.mjs`: added stepped ramp-up, hard 180s per-scenario cap, JSON summary with `p50Ms`/`p95Ms`/`p99Ms`/`errorRate`/`rps`/`durationMs`/`passed`, and scenarios covering `dashboard`, `client_list`, `reports_exports`, `workout_log_write`, and `login`.
- Unit tests: `tests/scale-load-guard.test.ts` (including CLI exit-code-2 check).
- Local load smoke: deferred to `scale-c` (staging) because `production-suite.mjs` requires an ephemeral Postgres fixture and no local DB is running.

---

# Scale & Data Qualification — Part B2 (`A3` EXPLAIN Gate PASS)

- **Date:** 2026-12-19
- **Branch:** `agy/orsys-scale` (seed fix commit `72a364b`)
- **Prior build:** `e0599354-5ce0-4f6f-a7ec-325753fb1fdf` (`FAILURE` — `coach_trainees_check1`: `active = false` with `closed_at = null`)
- **Passing build (`_TIER=database`):** `e97d375a-f840-4df0-91f8-2688920335bc` (`SUCCESS`, 234s, `EXIT=0`)
- **Seeded volume:** `200` coaches, `5,000` trainees (`5,200` users), `270,600` hot rows
- **Gate thresholds:** `maxExecMs = 200`, `seqScanRowLimit = 10,000` — **11/11 PASS**

## 1. Per-Query EXPLAIN Results

| query | rows (target) | plan (seq scans >10k) | exec ms | planning ms | shared hit / read | verdict |
| --- | ---: | --- | ---: | ---: | ---: | --- |
| `coach_clients_page` | 5,000 | none (`largeSeqScans: []`) | 1.14 | 0.44 | 120 / 0 | PASS |
| `coach_client_by_id` | 5,000 | none (`largeSeqScans: []`) | 0.03 | 0.13 | 7 / 0 | PASS |
| `attention_queue_notifications` | 25,000 | none (`largeSeqScans: []`) | 0.16 | 0.22 | 77 / 0 | PASS |
| `attention_queue_memberships` | 5,000 | none (`largeSeqScans: []`) | 0.15 | 0.27 | 152 / 0 | PASS |
| `today_agenda_calendar_workouts` | 100,000 | none (`largeSeqScans: []`) | 0.16 | 0.22 | 201 / 0 | PASS |
| `today_agenda_group_sessions` | 15,000 | none (`largeSeqScans: []`) | 0.12 | 0.14 | 156 / 0 | PASS |
| `client_rows_notifications` | 25,000 | none (`largeSeqScans: []`) | 0.12 | 0.10 | 102 / 0 | PASS |
| `client_profile_upcoming_workouts` | 100,000 | none (`largeSeqScans: []`) | 0.06 | 0.23 | 12 / 0 | PASS |
| `client_profile_past_workouts` | 100,000 | none (`largeSeqScans: []`) | 0.06 | 0.07 | 12 / 0 | PASS |
| `client_profile_metrics` | 50,000 | none (`largeSeqScans: []`) | 0.03 | 0.15 | 11 / 0 | PASS |
| `chat_messages_page` | 60,000 | none (`largeSeqScans: []`) | 0.05 | 0.20 | 15 / 0 | PASS |

## 2. Schema-Driven Seed Audit Notes
- `coach_trainees`: **fixed** — added `closed_at` (`case when g % 10 = 0 then now() - ((g % 30) || ' days')::interval else null end`) to satisfy `check (active = (closed_at is null))` (`coach_trainees_check1`).
- `auth.users`, `profiles`, `programs`, `program_versions`, `program_assignments`, `calendar_workouts`, `progress_metrics`, `chat_messages`, `notifications`, `memberships`, `group_sessions`: all NOT NULL/CHECK/FK/deferrable/UNIQUE constraints and BEFORE INSERT triggers verified compatible under fresh-DB superuser seed inside transaction (`programs_latest_version_fk` is `deferrable initially deferred`).
- No additional index migration required (all 11 queries passed with zero large Seq Scans and max `1.14ms`).


## 4. Verification Evidence
- `npx tsc --noEmit`: exit 0 (`29.6s`)
- `npx vitest run --testTimeout=60000 --exclude tests/xlsx.test.ts`: exit 0 (`26/26` files, `183/183` tests passed, `67.3s` wall / `53.31s` vitest)
- `cloudbuild.p1-verify.yaml` (`_TIER=database`): submitted async as `e0599354-5ce0-4f6f-a7ec-325753fb1fdf` (status pending in Cloud Build; no pass claimed until it finishes).
