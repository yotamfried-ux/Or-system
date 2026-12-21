# Scalability, Data Architecture, Growth & Durability Report

> Historical record only. Refer to the [independent execution record](independent-results.md) and [current gates](gate-matrix.md) for this candidate. Earlier completion labels and configuration snapshots are unverified.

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

## 3. Superseded capacity statements

The earlier assertion that a 161-client scenario demonstrated S0 was incorrect. That case exercised pagination only. The suggested database tiers, replicas and partitions were unverified hypotheses. See [actual fixtures and loads](independent-results.md#scale-and-data-integrity), [storage estimates](storage-growth.md) and [current review inventory](data-paths.md). Full production capacity remains unverified.
