# Prompt: close the open cloud gaps

Give the text below to an AI agent that has access to this repository and an authenticated `gcloud` for `or-review-client`.

---

You are closing the open cloud gaps of OR-system, the live web app of a fitness coach and her clients. Work in the repository `yotamfried-ux/or-system` and in the Google Cloud project `or-review-client` only. The job is finished when every gap is closed or has a precise blocker, **and** you have delivered the findings report described at the end. A gap without observed evidence counts as open.

## Read first

`CLAUDE.md`, `AGENTS.md`, `INFRASTRUCTURE.md`, `docs/infrastructure/manifest.json`, `docs/runbooks/open-cloud-gaps.md`, `docs/runbooks/jobs-and-scheduler.md`, `docs/runbooks/incident-and-restore.md`, `docs/runbooks/mail-and-auth-emails.md`, `.github/workflows/production-ops.yml` and the scripts in `scripts/ops/`. Trust the live state over the documents and report every difference.

## Production

- Cloud Run `or-system`, `us-central1`, `https://or-system-127461815212.us-central1.run.app`
- Cloud SQL `or-review-pg` (PostgreSQL 15), database `or_system_db`. The same instance holds the staging database `or_review_db`.
- Deployment: `.github/workflows/deploy.yml`, from `main` only.

## What the owner has approved

- Scheduled jobs, point-in-time recovery, and a restore drill on a temporary clone that is deleted afterwards.
- Closing the other gaps listed below, within these limits.

Ask the owner before anything else that costs money, before any purchase, and before a real email goes to anyone except a test mailbox the owner names. **Do not change the database tier.** The owner decided to keep it.

## Rules

- Never print, commit or paste a secret, token, password, connection string or client data. The repository is public. This includes Scheduler configuration, which contains an authorization header.
- Never restore over production. Never delete or edit client data. Never delete `or-review-pg`.
- Do not use Supabase or Vercel.
- Before each change, record the current value and how to undo it. Change one thing at a time and check the site after it: `/api/v1/health?ready=1` must report `database: ok`.
- Do not start while a deployment is running. Do not weaken a test, check or safeguard to get a green result.
- If a step fails, stop that step, restore the earlier state and report the real error. Do not mark it done.

## Step 0: starting state

Record: the live commit SHA against `main`, whether pull request #87 is merged and live, the database settings, the last three backups, enabled APIs, existing Scheduler jobs, uptime checks and alert policies, the roles of the deployment service account, and the names (never the values) of the environment variables and secrets on `or-system`. If #87 is not live, stop and tell the owner: the steps below need that release.

## Gaps

### 1. Scheduled jobs. Do this first.

Without them check-in questionnaires are not created, reminders are not sent and memberships do not renew or expire.

1. Confirm that `CRON_SECRET` exists and is attached to `or-system`. If it is missing, create a strong random value without displaying it.
2. **Before the first run, count what it would change:** active memberships whose end date has passed, active clients due for a questionnaire, queued emails, approved media deletions, and expired exports. If real clients would be renewed, expired or notified, show the owner the counts and wait for approval.
3. Enable the Cloud Scheduler API. Run `scripts/ops/setup-cloud-scheduler.sh` for the plan, then `--apply`, or `production-ops` with `action=scheduler` and `confirm=PRODUCTION`.
4. Done when: six jobs are enabled in time zone `Asia/Jerusalem`, each has returned HTTP 200 or 202, and `or_private.job_runs` shows a success for each. Watch two scheduled runs of `or-engagement` that you did not start by hand. `or-retention` runs at 03:30, so trigger it once, only after checking that no retention policy would delete data unexpectedly.

### 2. Backups and point-in-time recovery

1. Create an on-demand backup and wait until it succeeds.
2. Enable point-in-time recovery with seven days of logs (`production-ops`, `enable-pitr`). Check whether the change restarts the instance, and do it at a quiet hour in Israel.
3. Done when: the setting is on, a backup taken **after** the change succeeded, and the site is healthy. Report storage cost and any interruption you measured.

### 3. Restore drill

1. Run `production-ops` with `action=restore-drill`. It clones to `or-drill-*`, compares row counts in every table, checks indexes and deletes the clone.
2. Done when: the comparison passed and a listing shows that no `or-drill-*` instance remains. Report the measured recovery time and the age of the recovered data.

### 4. Deletion protection

Enable it on `or-review-pg`. Done when a fresh `describe` shows it on. Do not test it by trying to delete the instance.

### 5. Alerts

1. Ask the owner who receives alerts and at which address.
2. Create the notification channel, an uptime check on `/api/v1/health?ready=1`, and the policies from `scripts/ops/setup-monitoring.sh` (preview first). Add an alert for a failed scheduled job (`job_failed` log event) and for a missing or failed backup.
3. Done when: a harmless test alert was received by that person and its recovery message too. Do not take production down to test it.

### 6. Email

Resend is the chosen provider. Follow `docs/handoff/resend-activation.md`.

1. Ask the owner which domain to send from and who controls its DNS.
2. Verify the domain (SPF, DKIM, DMARC). Store a sending-only key and the webhook secret in Secret Manager and attach them to `or-system`. Set `EMAIL_PROVIDER=resend` and `EMAIL_FROM`.
3. Before enabling, inspect the queue so that old messages are not sent to real people.
4. Keep `PUBLIC_REGISTRATION` closed. Opening it is a separate decision that also depends on legal approval.
5. Done when: the owner's test mailbox received a password reset, its link worked once and was refused the second time, and the delivery event reached the webhook. Without a domain, report this gap as blocked. Do not use a shared sender instead.

### 7. Private file storage

The documents disagree on whether the upload buckets exist. Check that each `GCS_*_BUCKET` variable on `or-system` points to an existing bucket, that public access prevention and uniform access are on, and that the runtime account can use it. Report differences. Ask before creating a bucket.

### 8. Permissions

`production-ops` failed because the deployment service account could not create a backup. Grant only what a step needs. Prefer a custom role over `roles/cloudsql.admin`, which can delete databases. At the end remove every temporary grant, keep on-demand backup creation so that deployments can use it, and list the roles before and after. Do not leave key files behind.

## Final check

1. Run `production-ops` with `action=status` from `main` and link the run.
2. Check the landing page, `/login` and the readiness endpoint. Confirm that the last hour of logs has no new errors.
3. Open a pull request that updates `docs/runbooks/open-cloud-gaps.md`, `INFRASTRUCTURE.md`, `docs/infrastructure/manifest.json` and `docs/runbooks/incident-and-restore.md` with observed facts, and adds the report below. No secrets or personal data.

## Findings report: required

Add `docs/evidence/cloud-gaps-findings.md`, and send the owner a short summary **in Hebrew, in plain language**. The task is not complete without both. The report contains:

1. **Verdict:** can real clients start using the system from the cloud side? Yes or no, and why.
2. **One row for each of the eight gaps:**

   | Gap | Status: closed / partly closed / blocked | Before | After | Evidence (command or run link, UTC time, observed result) | How to undo |
   |---|---|---|---|---|---|

3. **Measurements:** backup duration, recovery time, age of recovered data, any interruption, and expected monthly cost added.
4. **Every change made** in the cloud, including permissions granted and removed.
5. **Everything found on the way,** including document errors, unexpected resources, failures and anything not checked.
6. **What is left for the owner,** each with one exact action.

Quote real output with secrets removed. Do not write "should work" or "verified" without the matching evidence. If something was not run, say so.
