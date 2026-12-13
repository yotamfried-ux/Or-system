# Runbook: Scheduled Jobs & Cloud Scheduler (`Q10`)

## Endpoint & Authentication
- **Route:** `GET / POST /api/internal/jobs` (`src/app/api/internal/jobs/route.ts`)
- **Auth:** `Authorization: Bearer <CRON_SECRET>` (stored in GCP Secret Manager `CRON_SECRET`).
- **Jobs:** `membership`, `engagement`, `media_deletion`, `export_purge`, `retention`, `eos_export`, `email_delivery`.
- **Execution ledger:** `or_private.job_runs` (records `started_at`, `finished_at`, `outcome`).

## Current GCP Project Status (`or-review-client`)
- **Finding (2026-12-13):** `cloudscheduler.googleapis.com` is currently **disabled** on `or-review-client`, so no automated Cloud Scheduler triggers are firing yet.
- **Required Enablement (Operator):**
  1. `gcloud services enable cloudscheduler.googleapis.com --project=or-review-client`
  2. Create a Cloud Scheduler HTTP job targeting `https://or-system-127461815212.us-central1.run.app/api/internal/jobs` every 5 minutes (`*/5 * * * *`, time zone `Asia/Jerusalem`) with `Authorization: Bearer <CRON_SECRET>` header (or OIDC + secret).
  3. Verify `or_private.job_runs` records fresh `succeeded` rows and alert on stale `job_runs` (>15 minutes).
