# Scheduled work and monitoring

## Contract

An authorized POST to `/api/internal/jobs?job=engagement` runs only engagement. Exactly one known job is required for POST. A GET without a selector remains the compatibility sweep. Reject unknown or duplicate selections. All invocations authenticate with a bearer secret and return 503 on a failed job or heartbeat. The ledger records the last attempt, last success and outcome per job. No raw token or request data belongs in logs.

| Job | Proposed local schedule | Check |
|---|---|---|
| email_delivery | Every 5 minutes | Also queues reminders and workout changes ([details](mail-and-auth-emails.md#reminders-and-changed-workouts)). At most 20 attempts, 35 s dispatch budget, last send and heartbeat headroom. Inspect email_queue warnings and the [mail runbook](mail-and-auth-emails.md). |
| engagement | Every 10 minutes | Newest eligible questionnaire, deduplication and 1,000 active relationships per measurement window. Respect the effective Israel quiet hours. |
| membership | Hourly at minute 15 | Up to 100 membership changes per invocation. Alert on more than 100 pending active relationships. Multiple slots recover after missed local hours. |
| retention | Daily 03:30 | Approved policies only. Inspect holds and dry runs first. |
| media_deletion | Hourly | Up to 15 approved removals. Confirmation follows object removal. |
| export_purge | Every 10 minutes | Up to 50 expired files and 50 abandoned generations per call. Check active locks, depth and oldest expiry separately. |
| eos_export | Unscheduled | Keep external delivery disabled pending separate authorization. The compatibility sweep can evaluate local build eligibility. |

At 10,000 active relationships a full measurement sweep needs ten successful non-quiet triggers, roughly 100 minutes at the proposed interval. Skipped or failed runs extend the interval. This is arithmetic, not an observed production guarantee. A cursor and the notifications commit together. A rerun can process the next window without duplicating prior slots.

A concurrent engagement invocation that cannot acquire the advisory lock returns HTTP 202 with skipped=busy. It leaves the active worker responsible for its heartbeat. Inspect recurring busy events and the last actual success. A failed attempt or heartbeat produces a redacted job_failed event. Each structured event contains only the known job and outcome fields.

## Operator checks

Historical reports described Scheduler as disabled. Current API state, job inventory, costs and alert destinations require an authorized live inspection. No cloud changes are part of the local test. Check existing duplicate triggers, time zone, service limits, failure policy and billing before any provisioning. The provisioning script handles six explicitly scheduled jobs. Protect read access to Scheduler configuration, including authentication headers. The deployment script now defaults to a local preview. Run `bash scripts/ops/setup-cloud-scheduler.sh --plan` without credentials. The proposed intervals increase invocations for membership and export cleanup. Check execution, database and logging costs against current usage. The six jobs exclude EOS. No paid activation is authorized by this plan.

Only an authorized operator may select --apply after confirming the project, region, service, canonical run.app endpoint, cost, API status, allowed schedules and existing job names. The script checks the service URL and requires a successful job listing before reading the configured secret. Temporary flags files use owner-only permissions and are removed on exit. Do not use shell tracing. Inspect actual Scheduler configuration securely after a change. Treat a partially applied operation as an incident, compare all six jobs and reconcile with the approved prior plan. The offline tests replace gcloud and do not prove CLI version support, workload permissions or live delivery.

```sql
select job,attempted_at,succeeded_at,outcome,now()-succeeded_at as age
from or_private.job_runs order by job;
```

Investigate missing rows, failures and ages beyond two expected intervals. For daily tasks check local calendar and DST before declaring a miss. Review the application error rate, saturation, backend locks, oldest queued work, retention and object reconciliation. Replay only the affected job after confirming pending scope and that prior writes have committed or rolled back. Check the heartbeat and business effect again.

## Monitoring preparation

The offline policy renderer needs a service name, an existing project-scoped notification channel ID, an uptime check ID, the Cloud SQL project and instance identifier, and the measured PostgreSQL connection limit. Run `bash scripts/ops/setup-monitoring.sh --preview` for JSON Lines. The tested renderer encodes the query filters and separates count, latency, distribution, gauge and boolean alignment. Thresholds are provisional. Verify metric descriptors, units, labels and existing channel ownership before applying. The apply mode skips matching names. Review drift explicitly. No destination is created by this tool.

No policy was uploaded or triggered here. Log-based alerts for missing heartbeats, lock waits, stale queues, failed backups and reconciliation still need deployed routing and controlled incident exercises. Measure detection, acknowledgement, recovery and cleared alert delivery separately.

## Operational signals and incident response

Run `node scripts/ops/health-signals.mjs` as a separate monitoring process with an explicitly authorized read-only `MONITOR_DATABASE_URL`. Never substitute the web application's identity. The probe requests a read-only repeatable-read snapshot, fails on incomplete RLS visibility and limits each statement to 5 seconds with a 500 ms lock budget. Review PG plans on a replica before authorizing a schedule, particularly the global media and workout checks. A timeout is a probe failure. The probe reads no message content, recipient address, object key or health values. It writes one JSON record per signal to stdout for the operator's existing log collector.

Supply current values from authorized sources through `MONITOR_BACKUP_AGE_HOURS`, `MONITOR_BUDGET_PERCENT` and `MONITOR_QUOTA_PERCENT` (highest applicable utilization). Omit unavailable or stale measurements. The script does not discover them. Exit 0 means all checks were known and within thresholds, 1 means probe failure, 2 means an alert and 3 means missing evidence. Monitor missing probe invocations independently. Thresholds are provisional operational defaults, requiring calibration to the authorized deployment.

| Signal | Action | Recovery check |
|---|---|---|
| Job age above two intervals, missing heartbeat or failed attempt | Inspect Scheduler history and authenticated route status. Check DST and quiet hours. Replay only the affected bounded job when authorized. Keep external aggregate delivery disabled. | A more recent successful heartbeat and falling backlog. |
| More than 20 due emails, oldest due over 10 min, expired leases or recent dead letters | Check sender status, transport configuration, rate limits and lease recovery. Never log contents or manually resend an uncertain delivery. Due count saturates at 1,001. | Confirm provider idempotency and that due age and lease counts normalize. Review the rolling hour of failures. |
| Lock waits or connections above 80% | Identify blockers by aggregate lock type, throttle optional work and inspect pool saturation. Avoid dumping SQL or terminating production sessions. | Recheck waiters and connection use during normal demand. |
| More than 50 expired files, oldest expiry over 20 min, more than 100 due memberships | Check active locks and worker latency. Review each queue before a controlled replay. The bounded count probes stop at 1,001. Preserve active files and membership history. |
| Failed or stalled exports, failed media or delayed approved deletions | Inspect worker health and storage availability. Verify holds, approval and object generation before any replay. Keep download and media permissions unchanged. | Confirm file lifecycle and absence of new failures over an hour. |
| Recent finished workout and calendar state disagree | Suspend affected rollout and preserve evidence. Reconcile sessions and sets in an isolated restore. | Verify the affected range separately. A quiet rolling hour alone cannot establish repair. |
| Backup age above 26 h or quota/budget above 80% | Verify backup logs and restorability, review traffic, storage and spend with the owner. Escalate before increasing limits. | Confirm a fresh usable backup and measured headroom. |

Local log delivery test on a dedicated empty queue and heartbeat ledger only — `node --test tests/integration/operational-signals.mjs`. It creates 21 synthetic overdue entries and a failed heartbeat, captures the actual child process output, then checks recovery and removes fixtures. It does not contact an alert destination. Cloud routing, actual notification receipt, quota collection and backup monitoring remain unverified.
