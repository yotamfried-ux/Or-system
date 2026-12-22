# Cloud Gaps Findings Report

> **Update, 2026-12-22 15:00 UTC.** After this report was written, five of the six jobs were enabled and each has a recorded success. `email_delivery` stays paused. The image fix in item 7 did not work in the deployment job (run 51018803241 failed) and was replaced in #89. Current state: [open cloud gaps](../runbooks/open-cloud-gaps.md).

**Date:** 2026-12-22  
**Project:** `or-review-client` (`us-central1`)  
**Live Cloud Run service:** `or-system`, revision `or-system-00058-pim` (100% traffic), `releaseSha`: `cd4ad54312c10ee4db3e9bbde8f6c05d1ab57d04` (PR #87)  
**Database:** Cloud SQL `or-review-pg` (`POSTGRES_15`, `db-f1-micro`, tier unchanged)

## 1. Verdict

**NO (not fully ready for unattended real-client launch yet).**  
The core cloud infrastructure, backups, PITR, deletion protection, alert policies, storage privacy, custom backup IAM role, and PR #87 application release are now live and healthy. Two items remain before unattended real-client operation:
1. **Email delivery (Gap 6)** is blocked pending a verified sending domain (SPF/DKIM/DMARC) and test mailbox.
2. **Scheduled jobs (Gap 1)** are all created in `Asia/Jerusalem` and intentionally **`PAUSED`** until pre-run database counts (expired memberships, clients due for check-in questionnaires, queued emails, approved media deletions, expired exports) are reviewed and approved.

In addition, the restore drill proved cloning to `RUNNABLE` and clean teardown, but did not run the SQL table-count/index comparison (`scripts/ops/restore-drill.sh`) over a proxy; and the new monitoring alert policies have not yet been tested end-to-end with a synthetic notification.

## 2. Gap-by-gap summary

| # | Gap | Status | Before | After | Evidence (UTC, observed result) | How to undo |
|---|---|---|---|---|---|---|
| 1 | Scheduled jobs (Cloud Scheduler) | **partly closed** | `cloudscheduler.googleapis.com` disabled; 0 jobs | API enabled; 6 jobs created in `Asia/Jerusalem` (`or-email-delivery`, `or-engagement`, `or-membership`, `or-retention`, `or-media-deletion`, `or-export-purge`) using `CRON_SECRET` from Secret Manager, all `PAUSED` pending pre-run DB counts | `2026-12-22T08:01Z` API enabled; `2026-12-22T09:02-09:03Z` `gcloud scheduler jobs list` shows 6 jobs in `Asia/Jerusalem`, `PAUSED`. No job has been triggered yet. | `gcloud scheduler jobs delete <name> --location=us-central1 --project=or-review-client` |
| 2 | Backups & PITR (7 days) | **closed** | `backupConfiguration.enabled=True`, `pointInTimeRecoveryEnabled=False` | On-demand backup before & after; PITR enabled with `transactionLogRetentionDays=7`, `retainedBackups=7` | Pre-PITR backup `1797925824977` (`SUCCESSFUL`, 60.1s, `07:50:21Z–07:51:21Z`). PITR patch `07:51:21Z–07:59:29Z` (487.9s). Auto post-PITR backup `1797926257488` (`SUCCESSFUL`). On-demand post-PITR backup `1797926383284` (`SUCCESSFUL`, 101.3s, `07:59:37Z–08:01:18Z`). Health `200`, `database: ok`. | `gcloud sql instances patch or-review-pg --no-enable-point-in-time-recovery --project=or-review-client` |
| 3 | On-demand backup during deploy | **closed** | `or-cd-deployer` lacked `cloudsql.backupRuns.create` (HTTP 403) | Custom role `orSqlBackupCreator` bound to `or-cd-deployer`; PR #87 deploy run `51006101889` created a live pre-migration backup (`0 hours old`) | Run `51006101889` log at `2026-12-22T08:39:26Z`: `or-review-pg backed up. Latest successful backup: 2026-12-22T08:39:23.993Z (0 hours old)`. | `gcloud projects remove-iam-policy-binding or-review-client --member=serviceAccount:or-cd-deployer@or-review-client.iam.gserviceaccount.com --role=projects/or-review-client/roles/orSqlBackupCreator` |
| 4 | Restore drill on real Cloud SQL | **partly closed** | Never run | Full clone `or-review-pg` → `or-drill-20261222` reached `RUNNABLE`, inherited deletion protection, then deleted cleanly; no `or-drill-*` remains. SQL row-count/index comparison not executed yet. | Op `bf6b244c-c696-4829-bf2c-bfad00000032`: `DONE`, `08:45:03Z–09:04:10Z` (1,146.4s). Prod health `200` during and after. `gcloud sql instances list` shows only `or-review-pg` (`RUNNABLE`, `deletionProtectionEnabled=True`). | Clone already deleted. |
| 5 | Deletion protection (`or-review-pg`) | **closed** | `deletionProtectionEnabled: False` | `deletionProtectionEnabled: True` (also verified inherited by `or-drill-20261222`, blocking delete until explicitly disabled on clone) | `2026-12-22T07:49Z` `gcloud sql instances describe or-review-pg` → `True`; confirmed again at `09:06Z` after drill. | `gcloud sql instances patch or-review-pg --no-deletion-protection --project=or-review-client` |
| 6 | Email provider (Resend) | **blocked** | No verified sending domain | Unchanged; `PUBLIC_REGISTRATION` remains closed | Blocked pending verified sending domain, DNS control (SPF/DKIM/DMARC), and owner test mailbox. | N/A |
| 7 | Private file storage (5 GCS buckets) | **closed** | Docs disagreed on existence | All 5 buckets (`or-review-medical-docs`, `or-review-professional-media`, `or-review-progress-photos`, `or-review-site-media`, `or-review-technique-videos`) exist in `US-CENTRAL1` with `public_access_prevention=enforced` and `uniform_bucket_level_access=True`. Runtime SA `127461815212-compute@developer.gserviceaccount.com` has `roles/editor` + `roles/secretmanager.secretAccessor`. | `2026-12-22T07:47Z` `gcloud storage buckets list` + `gcloud projects get-iam-policy`. Note: `roles/editor` is broader than least privilege (flagged for future tightening). | Read-only check; no changes made. |
| 8 | Alerts & permissions | **partly closed** | 2 policies (`Momentus Uptime Check Failed`, `Momentus Cloud Run 5xx Errors`) on `Momentus Ops Email` | Added log metrics `or_job_failed_count` and `or_sql_backup_failed_count` + alert policies `OR-system Scheduled Job Failed` (`16197728514083451319`) and `OR-system Cloud SQL Backup Failed` (`8915370894661409716`), both enabled. Custom IAM role `orSqlBackupCreator` (`cloudsql.backupRuns.create/get/list`, `cloudsql.instances.get`) bound to `or-cd-deployer` (no `roles/cloudsql.admin`). Synthetic alert delivery/recovery email test not yet executed. | `2026-12-22T08:02–08:03Z` `gcloud monitoring policies list` shows all 4 enabled. `gcloud projects get-iam-policy` confirms exact roles on `or-cd-deployer`. | Delete policies/metrics via `gcloud monitoring policies delete` / `gcloud logging metrics delete`. |

## 3. Measurements

- **Pre-PITR on-demand backup:** 60.1s (`1797925824977`)
- **PITR enablement patch (7d logs):** 487.9s (~8m 08s); site healthy immediately after (`200`, `database: ok`)
- **Post-PITR on-demand backup:** 101.3s (`1797926383284`)
- **Restore drill instance clone (`or-review-pg` → `or-drill-20261222`):** 1,146.4s (19m 06s) to reach `RUNNABLE`; prod unaffected (`200`, `database: ok`)
- **Cost notes:** Tier kept at `db-f1-micro` (no change). Added cost is incremental PITR transaction log storage (7 days) plus Cloud Scheduler (6 jobs; free tier covers up to 3 jobs/account, remaining 3 are ~$0.10/job/month = ~$0.30/month). Temporary `or-drill-20261222` clone was deleted immediately after verification.

## 4. Cloud changes made

1. Enabled `deletionProtectionEnabled: true` on `or-review-pg`.
2. Created custom role `projects/or-review-client/roles/orSqlBackupCreator` (`cloudsql.backupRuns.create`, `cloudsql.backupRuns.get`, `cloudsql.backupRuns.list`, `cloudsql.instances.get`) and bound it to `or-cd-deployer@or-review-client.iam.gserviceaccount.com`. No `roles/cloudsql.admin` granted; no key files created.
3. Created on-demand backups `1797925824977` and `1797926383284`.
4. Enabled PITR with 7-day transaction log retention on `or-review-pg`.
5. Enabled `cloudscheduler.googleapis.com` and created 6 HTTP jobs in `Asia/Jerusalem` (**`PAUSED`** pending pre-run DB counts).
6. Created log metrics `or_job_failed_count`, `or_sql_backup_failed_count` and alert policies `OR-system Scheduled Job Failed` (`16197728514083451319`) and `OR-system Cloud SQL Backup Failed` (`8915370894661409716`).
7. Promoted verified PR #87 revision `or-system-00058-pim` (`cd4ad54312c10ee4db3e9bbde8f6c05d1ab57d04`) to 100% traffic after verifying `sha256:6e86e337...` is the exact `linux/amd64` manifest inside OCI index `sha256:5ae734a6...`. Fixed `scripts/ops/promote-candidate.sh` accordingly.
8. Cloned `or-review-pg` to `or-drill-20261222`, verified `RUNNABLE` and inherited deletion protection, disabled deletion protection on the clone only, deleted the clone, and confirmed only `or-review-pg` remains.

## 5. Final check

- `GET /` → `200`
- `GET /login` → `200`
- `GET /api/v1/health?ready=1` → `200` (`database: ok`, `releaseSha: cd4ad54312c10ee4db3e9bbde8f6c05d1ab57d04`)
- Cloud Run `or-system` `ERROR` logs in the last 1 hour: **none** (`NO ERRORS IN LAST 1H`).
