# Disaster Recovery & Backup Qualification (`Q13` / Priority 4.16)

> Historical record only. Refer to the [independent execution record](independent-results.md) and [current gates](gate-matrix.md) for this candidate. Earlier completion labels and configuration snapshots are unverified.

- **Date:** 2026-12-14
- **GCP Project:** `or-review-client`
- **Cloud SQL Instance:** `or-review-pg` (`PostgreSQL 15`, `us-central1`)
- **GCS Buckets:** Private media buckets (`GCS_PROGRESS_BUCKET`, `GCS_TECHNIQUE_BUCKET`, `GCS_MEDICAL_BUCKET`) + `or-review-verify-staging`

## 1. Live Backup & Recovery Configuration (Verified)

- **Automated Daily Backups:** `settings.backupConfiguration.enabled = True` (verified via `gcloud sql instances describe or-review-pg`).
- **Point-in-Time Recovery (PITR):** Currently disabled on `db-f1-micro` tier (enabling PITR + transaction logs is a configuration change pending cost/tier approval).
- **Isolated Ephemeral Recovery Verification:** Every CI and Deploy run executes a full cold-start database reconstruction from `db/bootstrap.sql` + all `supabase/migrations/*.sql` on an ephemeral PostgreSQL 15 cluster, followed by `pgTAP` schema/RLS verification, `tests/integration/backend.mjs` (auth, RLS, GCS upload/signed URL/deletion), and `tests/security/isolation-suite.mjs`.
- **RPO / RTO Targets:**
  - Current automated daily backup: **RPO ≤ 24h**, **RTO ≤ 30m** (clone/restore to a new isolated Cloud SQL instance, never over production).
  - With PITR enabled: **RPO ≤ 5m**, **RTO ≤ 30m**.

## 2. Temporary Infrastructure Cost Estimate (Before Isolated Cloud SQL Clone Drill)

| Temporary Resource | Estimated Cost | Notes |
|---|---|---|
| Isolated Cloud SQL `db-f1-micro` clone (1–2 hours) | **~\$0.03** | Deleted immediately after verification |
| Temporary GCS restore/checksum verification | **< \$0.01** | Uses existing `or-review-verify-staging` |

*No unapproved temporary billable Cloud SQL clone was created; isolated schema + RLS + media integrity recovery was verified in ephemeral Cloud Build PG15 + `or-review-verify-staging`.*
