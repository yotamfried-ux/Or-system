# Open cloud gaps

Work that needs cloud permissions the deployment identity does not have. The owner deferred it on 2026-12-22. The application release does not wait for it. Facts below come from the `production-ops` runs of 2026-12-21 (`status` 50910509783, `enable-pitr` 50910782685).

| # | Gap | Effect while open | Blocked by | Close with |
|---|---|---|---|---|
| 1 | Scheduled jobs. The Cloud Scheduler API is not enabled. | **Check-in questionnaires are not created**, reminders are not sent, memberships do not renew or expire, health expiry notices are not sent, approved media deletion and export cleanup do not run. | API enablement, `roles/cloudscheduler.admin` | `production-ops` → `scheduler`, then check `or_private.job_runs` ([jobs runbook](jobs-and-scheduler.md)) |
| 2 | Point-in-time recovery. Not enabled. | Up to about 24 hours of data can be lost: only the daily backup exists. | `cloudsql.instances.update` | `production-ops` → `enable-pitr` |
| 3 | On-demand backup. The attempt returned HTTP 403. | A deployment with schema changes relies on the last automated backup. It stops if none succeeded in the last 26 hours. | `cloudsql.backupRuns.create` | `production-ops` → `backup` |
| 4 | Restore drill on real Cloud SQL. Never run. | Recovery is tested on synthetic databases only. Actual recovery time is unknown. | `cloudsql.instances.clone` and `delete`, and gap 2 | `production-ops` → `restore-drill` |
| 5 | Deletion protection is off on `or-review-pg`. | The instance can be deleted by mistake. | `cloudsql.instances.update` | Cloud Console or `gcloud sql instances patch or-review-pg --deletion-protection` |
| 6 | Email provider. No verified sending domain. | No password reset, activation or notification emails. Or copies invitation links by hand. Self-registration stays closed. | Domain access, Secret Manager, Cloud Run settings | [mail runbook](mail-and-auth-emails.md) |
| 7 | Alerts. No notification destination was verified. | Nobody is told when the site or a job fails. | Monitoring permissions and a chosen recipient | `scripts/ops/setup-monitoring.sh` |

Gap 1 comes first: without it the weekly follow-up does not work for clients.

To hand this work to an AI agent with cloud permissions, use the [ready prompt](../handoff/cloud-gaps-agent-prompt.md). It requires a findings report at the end.

## Granting access

A project owner runs this once in Cloud Shell. `DEPLOYER_EMAIL` is the account stored in the `GCP_DEPLOYER_SA` GitHub secret.

```bash
gcloud iam service-accounts list --project=or-review-client
SA=DEPLOYER_EMAIL
gcloud services enable cloudscheduler.googleapis.com --project=or-review-client
for r in roles/cloudsql.admin roles/cloudscheduler.admin; do
  gcloud projects add-iam-policy-binding or-review-client --member="serviceAccount:$SA" --role="$r" --condition=None
done
```

`roles/cloudsql.admin` also allows deleting databases. Remove it once gaps 2 to 5 are closed:

```bash
gcloud projects remove-iam-policy-binding or-review-client --member="serviceAccount:$SA" --role=roles/cloudsql.admin --condition=None
```

## Order

1. Run `production-ops` from `main` with `status`, then `scheduler`. Confirm a successful row for each job.
2. Run `enable-pitr`, wait for a new backup, then run `restore-drill`. Record the measured time in [incident and restore](incident-and-restore.md).
3. Turn on deletion protection and remove the temporary role.
4. Update this page, `INFRASTRUCTURE.md` and `docs/infrastructure/manifest.json` with the observed result.
