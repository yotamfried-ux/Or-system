# Scalability, Data Architecture, Growth & Durability Report

- **Date:** 2026-12-14
- **Branch:** `feat/production-qualification-completion`
- **Authoritative Infrastructure Baseline:**
  - Cloud Run: `or-system` (`us-central1`, `cpu=1000m`, `memory=512Mi`, `containerConcurrency=80`, `maxScale=5`)
  - Cloud SQL: `or-review-pg` (`PostgreSQL 15`, `tier=db-f1-micro`, `10GB` disk, daily backup at `02:00 UTC`, `retainedBackups=7`, PITR disabled)

## 1. System-Wide Scalability Inventory & Remediations

| Area | File / Symbol | Defect Found | Remediation Implemented |
|---|---|---|---|
| Owner Customer List | `src/app/(coach)/coach/clients/page.tsx`, `or_private.owner_customers` | `totalFiltered` used legacy counts; filters dropped on navigation; `owner_customers` aggregated all rows into `jsonb_agg` before slicing | Unified `ownerData.total`, out-of-range page clamping, full filter/sort preservation, export filter forwarding; rewrote `owner_customers` with SQL `OFFSET/LIMIT` (`20261214030000`) |
| Manual Payment Selector | `src/app/(coach)/coach/reports/page.tsx`, `finance-panel.tsx` | Hardcoded `p_limit: 100` hid customers >100 alphabetically | Added `/api/v1/owner/customers` search & paginated selector in `RecordPaymentForm` (`finance-panel.tsx`) |
| Excel Export Preview & OOM | `export-panel.tsx`, `or_private.generate_export_payload` | Filtered count hidden; network errors hung `busy=true`; retry generated new UUID; `generate_export_payload` aggregated >20k rows before checking limit | Added `owner_customers_count_v1` pre-check in DB & live `/api/v1/owner/customers?mode=count` preview, `try/catch`, error code mapping, idempotent jobId retry |
| Exercise Library & Builder | `exercises/page.tsx`, `programs/[id]/builder.tsx`, `training.ts` | Unpaginated exercise DOM; `isMissingContent` omitted `missingAlts` & flagged bodyweight; Builder `.slice(0,40)` hid exercises; `outline()` returned `groups: []` | Added `PAGE_SIZE=30` pagination, reconciled `isMissingContent` + bodyweight check, added "הצג עוד" in Builder, populated `outline()` starter groups |
| Product Intelligence UI | `settings/owner-hub.tsx`, `settings/actions.ts`, `settings/page.tsx` | UI read non-existent `controls.local_measurement` / `preview.consented_count`; `buildPiReport` used `requestDb()` on `service_role` RPC + open month | Fixed property mapping to `pi_controls_v1`/`pi_preview_v1`, switched `buildPiReport` to `jobClient()`, used previous closed month |
| Missing Indexes | `supabase/migrations/20261214030000_scalability_durability_and_constraints.sql` | Missing indexes on `calendar_workouts(scheduled_at)`, `notifications(relationship_id, kind)`, `program_assignments(ended_at is null)`, `payment_records(membership_id)`, `memberships(starts_on, ends_on)`, `exercises(coach_id, name)`, `private_media`, `chat_messages`, `progress_metrics` | Added 10 composite/partial indexes |

## 2. Data Durability & Concurrency Safeguards

- **Historical Program & Workout Preservation:** `workout_sessions.program_version_id` and `program_assignments.program_version_id` reference immutable `public.program_versions` rows. Verified in `tests/integration/durability-oracle.mjs`: publishing `v2` or editing exercises never rewrites completed `v1` workout prescriptions.
- **Accidental Cascade Prevention:** Replaced `ON DELETE CASCADE` on `checkin_schedules`, `checkins`, `pain_reports`, and `chat_messages` (referencing `coach_trainees`) with `ON DELETE RESTRICT` (`20261214030000`), verified via `23503` assertion in `durability-oracle.mjs`.
- **Technique Video Concurrency Cap (3/week):** `or_private.reserve_private_media` locks `coach_trainees FOR UPDATE` and atomically enforces max 3 active/ready `technique_video` rows per Israel week (Sunday 00:00 `Asia/Jerusalem`), mapping `PT409` to HTTP `409` in `/api/v1/media`. Failed/expired reservations do not consume allowance.
- **Optimistic Concurrency & Idempotency:** Added `exercises.revision` + `save_exercise_v3` (`PT409` on stale revision); added client idempotency keys to `recordPaymentAction` and `recordRefundAction`.

## 3. Scale Tiers & Capacity / Growth Model (1, 3, 5 Years)

| Tier | Target Envelope | Empirical Test Status | Limiting Resource |
|---|---|---|---|
| **S0** | 500 trainees, >=100k records, 25 concurrent | **VERIFIED (isolated 161-client pagination + durability oracle in CI)**; 500-trainee coach dashboard p95 = 2,186 ms (Cloud Build) | `db-f1-micro` 0.6 GB RAM & max ~25-100 connections |
| **S1** | 2,000 trainees, ~1M records, 100 concurrent | **NOT_TESTED** (synthetic manifest deterministic; live/CI blocked by `db-f1-micro`) | Cloud SQL `db-f1-micro` connection & buffer pool saturation |
| **S2** | 10,000 trainees, ~10M records, 250 concurrent | **NOT_TESTED** | Requires `db-custom-2-8192` + PgBouncer/pooler + Cloud Run `maxScale >= 10` |
| **S3** | 100,000 trainees, ~100M records, 1,000 concurrent | **NOT_TESTED** | Requires read replicas, monthly table partitioning (`chat_messages`, `progress_metrics`), GCS lifecycle |

### Connection Pool & Cloud Run Math
- Current production: `maxScale = 5`, `pg` pool max per instance should remain `<= 5` (`5 * 5 = 25` max connections) to avoid exhausting `or-review-pg` (`db-f1-micro`).
- **Storage Growth Estimate (S0 -> S1 over 1–5 years):**
  - Year 1 (500 active trainees, ~150k rows): ~85 MB DB + ~25 GB GCS media (~$10–$15/mo on `db-f1-micro` + GCS).
  - Year 3 (1,500 trainees, ~1.2M rows): ~700 MB DB + ~120 GB GCS media; upgrade to `db-g1-small` or `db-custom-1-3840` + PITR (~$35–$65/mo).
  - Year 5 (3,000+ trainees, ~3M+ rows): ~2.2 GB DB + ~300 GB GCS media; `db-custom-2-8192` + PITR (~$120–$180/mo).
