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


---

# 2026-12-27 / 2026-12-28 Cloud Gaps Execution Log

All observations below are from live commands, API responses, and GitHub Actions runs. No secrets, tokens, emails, or client data are recorded.

## Baseline (Step 0)
- Run: `production-ops.yml` `action=status` run `52132788387` (`2026-12-27T15:49Z`, success).
- Live commit: `ee4db7fc62a3c0dcbe915779af6718443e2f9efc` (matched `main`). Revision: `or-system-00106-xoz` (100%).
- Database: `or-review-pg`, `POSTGRES_15`, `db-f1-micro`, `ZONAL`, `deletionProtectionEnabled: true`, PITR enabled (7 days), latest automated backup `2026-12-27T04:30:52.436Z` `SUCCESSFUL`.
- Scheduler: 5 `ENABLED`, `or-email-delivery` `PAUSED` (`status.code=-1`). Mail queue: 2 `sent/delivered`, 0 queued/failed.
- Runtime SA: `127461815212-compute@developer.gserviceaccount.com` (`roles/editor`, `roles/secretmanager.secretAccessor`).
- Alerts: 4 live policies (`Momentus Uptime Check Failed`, `Momentus Cloud Run 5xx Errors`, `OR-system Scheduled Job Failed`, `OR-system Cloud SQL Backup Failed`). Channel `Momentus Ops Email` (`8587810202344822017`) enabled; `verificationStatus` field empty in API response.

## Task 1 — Automatic Mail (`or-email-delivery`) — CLOSED
- Before: `PAUSED` (`status.code=-1`), 2 delivered messages, 0 queued/failed.
- Action (`2026-12-27T15:50:25Z`): `gcloud scheduler jobs resume or-email-delivery --project=or-review-client --location=us-central1`.
- After: `ENABLED`. `production-ops` run `52289556384` (`2026-12-28T11:55Z`): `or-email-delivery` `ENABLED`, last attempt `2026-12-28T11:50:15Z` (empty error code), `email_delivery` `succeeded` at `2026-12-28 11:55:07.569 UTC` (`00:00:02`), mail queue 4 `sent/delivered`, 0 queued, 0 failed.
- Health after change: `database: "ok"`.
- Undo: `gcloud scheduler jobs pause or-email-delivery --project=or-review-client --location=us-central1`.

## Task 2 — Restore Drill — CLOSED
- Temporary permission granted: `roles/cloudsql.admin` to `or-cd-deployer@or-review-client.iam.gserviceaccount.com` (`2026-12-27T15:51Z`).
- Run: `production-ops.yml` `action=restore-drill` `confirm=PRODUCTION` run `52133130653` (`2026-12-27T15:51Z`).
- Evidence: restore point `2026-12-27T15:52:17Z`, clone `or-drill-52133130653-1` ready after `1095 seconds`, comparison output: `113 tables matched exactly, 0 changed during the reading`.
- Cleanup issue: run failed at cleanup because the clone kept `deletionProtectionEnabled=true` / HTTP 409 busy. Manually patched `deletionProtectionEnabled=false` and deleted `or-drill-52133130653-1` (`2026-12-27T21:19Z`). Confirmed only `or-review-pg` remains.
- Temporary permission removed: `roles/cloudsql.admin` removed from `or-cd-deployer` (`2026-12-27T21:18Z`). Confirmed `remaining cloudsql.admin: []`.
- Fix committed: `scripts/ops/restore-drill.sh` retries disabling deletion protection and deleting on HTTP 409.
- Documented in `docs/runbooks/incident-and-restore.md`.

## Task 3 — Database Connections — WAITING FOR 24H WINDOW (`2026-12-28T21:21Z`)
- Measured (`2026-12-27T15:55Z`): `max_connections=25`, `superuser_reserved_connections=3` (22 usable). Role limits: `or_demo_runtime=10`, others unlimited (`-1`). 14-day hourly max `num_backends`: `18`. `53300` in last 30d: 9 log entries, all `or-review-staging` (`or_demo_runtime` role limit) on `2026-12-26` at `09:43Z` and `13:01Z`; 0 in production.
- Before: `or-system` `maxScale=5`, `PG_POOL_MAX` unset (default `15`); `or-review-staging` `maxScale=1`, `PG_POOL_MAX=4`.
- Load test S0 (isolated PG15, 500 trainees, 25 users, 1800s):
  - Before (`PG_POOL_MAX=15`, run `52133787727`, `main`): `rps=24.00`, `peakPool=15`, `peakWait=9`, max `p95=6.34ms`, max `p99=9.29ms`, `valid=true`.
  - After (`PG_POOL_MAX=2`, run `52133839588`, branch): `rps=24.01`, `peakPool=2`, `peakWait=22`, max `p95=3.80ms`, max `p99=5.17ms`, `valid=true`.
- Changes applied (`2026-12-27T21:21-21:23Z`):
  - `or-system` updated to `max-instances=3`, `PG_POOL_MAX=2` (rev `or-system-00059-r77` at 100%, `database: "ok"`).
  - `or-review-staging` updated to `PG_POOL_MAX=2` (rev `or-review-staging-00019-8st` at 100%).
  - Worst case budget: prod 2 revs × 3 × 2 = 12 + demo 2 revs × 1 × 2 = 4 + 1 migrate/admin = 17 ≤ 22 usable connections.
  - Pinned in `scripts/ops/promote-candidate.sh` and `scripts/ops/demo-site.sh`.
- Logs since change (`2026-12-28T11:54Z`, ~14.5h elapsed): `LOGS_53300_SINCE_CHANGE: 0`. 24h check completes at `2026-12-28T21:21Z`.
- Undo: `gcloud run services update or-system --project=or-review-client --region=us-central1 --max-instances=5 --remove-env-vars=PG_POOL_MAX` and `gcloud run services update or-review-staging --project=or-review-client --region=us-central1 --update-env-vars=PG_POOL_MAX=4`.

## Task 4 — Alerts — WAITING FOR RECIPIENT CONFIRMATION
- Live before: 4 policies (2 log alerts + `Momentus Uptime Check Failed` + `Momentus Cloud Run 5xx Errors`).
- Created 6 missing policies from `scripts/ops/monitoring-policies.mjs` with `SQL_MAX_CONNECTIONS=22` (connections threshold `17`) on existing channel `8587810202344822017` (`2026-12-27T21:24Z`): `p95 request ms` (`6069523964285731820`), `p95 memory` (`2820372353429854754`), `p95 CPU` (`16183009447913512340`), `SQL storage` (`16183009447913509817`), `SQL CPU` (`15703309754848362789`), `SQL connections` (`16183009447913510742`). Total live: 10.
- Test alert (`TEMP harmless test alert (delete me)`, `6069523964285734372`): incident `0.ogpkflacxoud` OPEN at `2026-12-27T21:29:28Z`, threshold patched to `5` at `2026-12-28T06:40Z`, policy deleted at `2026-12-28T06:56:35Z`, incident CLOSED at `2026-12-28T06:57:10Z`. Verified `TEMP_POLICIES: []`.
- Not yet confirmed: recipient must confirm receipt of both open and close emails.
- Undo: delete the 6 created policy IDs via Monitoring API.

## Task 5 — Narrow Runtime Permissions — PARTLY CLOSED (24h window & full deploy pending; default SA editor kept)
- Audit of `127461815212-compute@developer.gserviceaccount.com` (30d): `cloudsql.instances.connect` (269), `iamcredentials.SignBlob` (151), `GenerateIdToken` (25), `storage.buckets.create` (1). Also found in use by: **all 5 recent Cloud Build builds** (`e62428da`, `1dc556b0`, `b64e0269`, `306c1c14`, `49a2fe04`) and `or-review-staging`. Also 4 Cloud Run Jobs exist (`auth-migrator`, `or-diag`, `or-schema-sync`, `pg-migrator`).
- Created SAs (`2026-12-28T06:40Z`): `or-system-runtime@or-review-client.iam.gserviceaccount.com` and `or-demo-runtime@or-review-client.iam.gserviceaccount.com`.
- Permissions granted to `or-system-runtime`:
  - `roles/cloudsql.client` with IAM condition `only-or-review-pg` (`resource.name == "projects/or-review-client/instances/or-review-pg" && resource.service == "sqladmin.googleapis.com"`).
  - `roles/secretmanager.secretAccessor` on secrets: `OR_SYSTEM_DATABASE_URL`, `SESSION_SECRET`, `CRON_SECRET`, `LEAD_HASH_SECRET`, `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`.
  - `roles/storage.objectUser` on `or-review-progress-photos`, `or-review-technique-videos`, `or-review-medical-docs`, `or-review-professional-media`.
  - `roles/storage.objectCreator` + `roles/storage.objectViewer` on `or-review-site-media`.
  - `roles/iam.serviceAccountTokenCreator` on itself (for `signBlob`).
  - `roles/iam.serviceAccountUser` granted to `or-cd-deployer` on `or-system-runtime` and `or-demo-runtime`.
- Permissions granted to `or-demo-runtime`: conditional `roles/cloudsql.client` (`only-or-review-pg`), `secretAccessor` on `RESEND_API_KEY` and `RESEND_WEBHOOK_SECRET` (service not yet switched).
- No-traffic revision `or-system-00110-pez` (`sa-test`) smoke test (`2026-12-28T11:57-11:58Z`):
  - `GET /api/v1/health?ready=1` -> `200`, `database: ok`.
  - `POST /api/internal/jobs?job=export_purge` -> `200`, `ok: true`.
  - `GET /` -> `200`, `GET /login` -> `200`.
  - Synthetic trainee (`4e209fe1-2d88-4b2f-9999-7358c5da7b2a`, no email sent): `POST /api/v1/media` (`progress_photo`) -> `201`, `GET /api/v1/media/<id>/download` -> `200` (`signBlob` inside Cloud Run), signed URL fetch -> `200` (`bytesMatch=true`), GCS object deleted (`204`), DB rows cleaned (`OK`).
- Traffic moved (`2026-12-28T11:59Z`): `or-system` 100% -> `or-system-00110-pez` (`or-system-runtime`, `maxScale=3`). Previous rev `or-system-00059-r77` kept ready. Health `database: ok`.
- Pinned `--service-account` in `scripts/ops/promote-candidate.sh`.
- `roles/editor` was **NOT** removed from `127461815212-compute@developer.gserviceaccount.com` because Cloud Build and `or-review-staging` still depend on it.
- Temporary permissions granted & removed in Task 6 attempt: `roles/iam.serviceAccountTokenCreator` to `user:yotam.fried@gmail.com` on `or-system-runtime` (granted and removed inside `finally`).
- Undo: `gcloud run services update-traffic or-system --project=or-review-client --region=us-central1 --to-revisions=or-system-00059-r77=100`.

## Task 6 — Exercise Video Storage (`or-review-professional-media`) — CLOSED
- Before: `location=US-CENTRAL1`, `PAP=enforced`, `UBLA=true`, `CORS=[]`, 0 objects.
- Action (`2026-12-28T11:56Z`): set CORS for `https://app.orzandbank.com` (`GET`, `HEAD`, `OPTIONS`, `responseHeader: Content-Type, Content-Length, Content-Range, Accept-Ranges`, `maxAgeSeconds: 3600`).
- Granted `roles/storage.objectUser` to `or-system-runtime` on `or-review-professional-media`.
- Live test as `or-system-runtime` (`2026-12-28T12:01Z`, temporary owner `roles/iam.serviceAccountTokenCreator` granted and removed in `finally`):
  - `UPLOAD: 200 _synthetic-test-1798459281236.mp4`
  - `SIGN_BLOB: OK`
  - `SIGNED_GET: 200 bytesMatch= true acao= https://app.orzandbank.com`
  - `DELETE: 204`
  - `TEMP_REMOVED: roles/iam.serviceAccountTokenCreator removed from owner on or-system-runtime@or-review-client.iam.gserviceaccount.com`

## Task 7 — Protect `main` Branch
- Before: no branch protection (`HTTP 404`) and no rulesets (`[]`).
- Code change in PR #122: removed `paths-ignore` from `.github/workflows/ci.yml` so `secret-scan`, `fast-and-build`, and `postgres-and-integration` always report on docs-only PRs.
- Next (after PR #122 merges): create GitHub ruleset on `main` requiring PR (0 approving reviews so `auto-merge.yml` keeps working), requiring `secret-scan`, `fast-and-build`, `postgres-and-integration`, blocking force-pushes and deletion; verify direct push refused and a docs-only PR merges cleanly.

## Task 8 — Mail Allowance (Resend) — BLOCKED
- Tested `GET /domains`, `/api-keys`, `/audiences`, `/emails?limit=5` using Secret Manager `RESEND_API_KEY` version 1 (key never printed). All returned `401 {"statusCode":401,"message":"This API key is restricted to only send emails","name":"restricted_api_key"}`.
- Unblock: project/Resend owner opens the Resend dashboard to read the plan's daily and monthly sending limits and compares with 5 messages/week/trainee (~21.7/month/trainee).

## Not Checked / Out of Scope
- `roles/editor` removal from default compute SA (blocked by Cloud Build + `or-review-staging`).
- `or-review-staging` migration to `or-demo-runtime` (not switched in this run).
- 24h observation windows end at `2026-12-28T21:21Z` (Task 3: zero 53300) and `2026-12-29T11:59Z` (Task 5: zero permission errors).
- Full `deploy.yml` run on `or-system-runtime` (will run automatically when PR #122 merges to `main`).
- Recipient confirmation of alert emails (Task 4).
- Policies P1–P26, M1–M7, D1–D27, B1–B6; gaps 10–15, 17, 18; PRs 73 and 74.

### Task 7 verification (2026-12-28)
- PR #122 merged automatically at `2026-12-28T12:08:28Z` (secret-scan, nalyze, ast-and-build, postgres-and-integration, ci-summary all `SUCCESS`).
- Created GitHub ruleset `30701688` (`Protect main`, enforcement `active`): PR required (0 approving reviews), required checks `secret-scan`, `fast-and-build`, `postgres-and-integration`, block force-push & deletion. Undo: `gh api --method DELETE repos/yotamfried-ux/or-system/rulesets/30701688`
- Direct push to `main` refused by rule: `GH013: Repository rule violations found for refs/heads/main. - Changes must be made through a pull request. - 3 of 3 required status checks are expected.`
- This docs-only PR tests that all 3 required checks report and allow merging under the ruleset.



---

# 2026-12-28 / 2026-12-29 Closing Verification

All observations below are from live commands, API responses, and GitHub Actions runs. No secrets, tokens, emails, or client data are recorded.

## Task 3 — 24h+ `53300` Check — CLOSED
- Check ran at `2026-12-28T21:23:25Z` (>24h since `2026-12-27T21:20Z`) and again at `2026-12-29T12:07:07Z` (>38h):
  - `LOGS_53300_SINCE_CHANGE: 0`
  - `HEALTH: {"status":"ok","apiVersion":1,"database":"ok","releaseSha":"844e4db25cd28591873af5451061647c12047250"}`

## Task 4 — Alerts — CLOSED (owner confirmed)
- Verified `Momentus Ops Email` (`8587810202344822017`) is enabled and matches the owner's requested email address (address not printed in repo).
- Owner confirmed on `2026-12-29` receipt of the `2026-12-28` temp test alert email.

## Task 5 — Narrow Runtime Permissions & Remaining Default SA Users
- Full `deploy.yml` runs succeeded and preserved `or-system-runtime`, `maxScale=3`, and `PG_POOL_MAX=2` on live revision `or-system-00120-kat` (`844e4db`):
  - `52353291473`, `52361150351`, `52369837038` (all green).
- 24h+ permission error check (`2026-12-29T12:07:07Z`, >24h since `2026-12-28T11:59Z`):
  - `LOGS_PERM_ERRORS_SINCE_CHANGE: 0`.
- Demo service `or-review-staging` moved to `or-demo-runtime@or-review-client.iam.gserviceaccount.com` (`or-review-staging-00025-lv9`, 100% traffic):
  - `DEMO_HEALTH: {"status":"ok","apiVersion":1,"database":"ok","releaseSha":"844e4db25cd28591873af5451061647c12047250"}`.
- All 4 legacy Cloud Run Jobs (`auth-migrator`, `or-diag`, `or-schema-sync`, `pg-migrator`, last run `2026-12-06` to `2026-12-12`) re-pointed from `127461815212-compute@developer.gserviceaccount.com` to `or-system-runtime@or-review-client.iam.gserviceaccount.com`.
- Created dedicated narrow Cloud Build verifier SA `or-cloud-builder@or-review-client.iam.gserviceaccount.com` with:
  - `roles/logging.logWriter` and `roles/artifactregistry.reader` (project)
  - `roles/storage.objectUser` on `gs://or-review-verify-staging` and `gs://127461815212-global-cloudbuild-logs`
  - `roles/storage.objectViewer` on `gs://or-review-client_cloudbuild`
  - `roles/iam.serviceAccountUser` granted to `or-cd-deployer@or-review-client.iam.gserviceaccount.com`
- Wired `--service-account` into `.github/workflows/deploy.yml` and added `options.logging: CLOUD_LOGGING_ONLY` to `cloudbuild.p1-verify.yaml`.
- Verified `deploy.yml` run `52519768318` step `verify-integration-gcs` succeeded via Cloud Build `6058ae5a-1a21-496b-9213-0f310933b845` running as `or-cloud-builder@or-review-client.iam.gserviceaccount.com`.
- **Removed `roles/editor`** from `127461815212-compute@developer.gserviceaccount.com` (`2026-12-29T12:31Z`, IAM etag `BwZjxPcJeFo=`). Remaining role on default compute SA: `roles/secretmanager.secretAccessor`.
- Undo: `gcloud projects add-iam-policy-binding or-review-client --member=serviceAccount:127461815212-compute@developer.gserviceaccount.com --role=roles/editor --condition=None`.
- Post-removal health: prod `database: ok` (`844e4db`), demo `database: ok` (`844e4db`).
- **Task 5 CLOSED.**

## Task 8 — Mail Allowance — Closed by owner decision
- Owner confirmed (`2026-12-28` / `2026-12-29`) that measuring the Resend plan limit is unnecessary because the expected trainee count is small.
