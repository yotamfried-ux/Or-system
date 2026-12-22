# Open cloud gaps

State read from the live project on 2026-12-22 at 19:31 UTC (`production-ops` → `status`, run 51149837323; live commit `d35a90e`), after the work described in the [findings report](../evidence/cloud-gaps-findings.md). Items marked "report" come from that report and were not read again.

| # | Gap | State | What is left |
|---|---|---|---|
| 1 | Scheduled jobs | **Closed for five of six.** `engagement`, `membership`, `media_deletion`, `export_purge` and `retention` are enabled, and each has a success in `or_private.job_runs`. | `email_delivery` is paused on purpose. Its only run (10:13 UTC) failed. Resume it after gap 6. |
| 2 | Point-in-time recovery | **Closed.** On, seven days of logs. | |
| 3 | On-demand backup during deployment | **Closed.** Deployment 51006101889 created one before its migrations. | |
| 4 | Restore drill | **Open.** A clone became ready in 19 minutes and was deleted (report). Its data was never compared with the source. | `production-ops` → `restore-drill`. Tried on 2026-12-22 (run 51150052709): it stopped before creating anything, because the deployment account lacks `cloudsql.instances.clone`, `.delete` and `.update`. Grant access as described below, then run it again. |
| 5 | Deletion protection | **Closed.** On. | |
| 6 | Email provider | **Open.** No verified sending domain. No password reset, activation or notification emails. Or copies invitation links by hand. Self-registration stays closed. | Domain and DNS access from the owner, then the [mail runbook](mail-and-auth-emails.md). Inspect the queue before resuming the job, so old messages are not sent. |
| 7 | Alerts | **Partly closed.** Four policies are enabled (report). | Send one harmless test alert and confirm that the recipient got it and its recovery message. |
| 8 | Runtime permissions | **Open.** The application's service account holds `roles/editor` (report), which is far more than it needs. | Replace it with narrow roles, one at a time, with a rollback. |
| 9 | Old candidate addresses | **Open until the next completed deployment** (51151401018 stopped before promotion: browser packages downloaded too slowly on the runner). Failed releases left `cand-*` addresses of old versions reachable on the live database (seen in deployment 51104345120). | The deployment now closes them after a verified release. Confirm in `production-ops` → `status`. |

**Custom domain.** `Custom Domain (operator)` (`.github/workflows/domain-setup.yml`) with `records` prints the DNS records to add. After the domain owner adds them, `connect` proves ownership to Google, maps the address to `or-system` and asks Resend to check the mail records. The links in the application move to the new address in a separate step, after it answers over HTTPS.

An AI agent with cloud permissions can use the [ready prompt](../handoff/cloud-gaps-agent-prompt.md).

## Granting access for the restore drill

A project owner runs this once in Cloud Shell. `DEPLOYER_EMAIL` is the account stored in the `GCP_DEPLOYER_SA` GitHub secret. `roles/cloudsql.admin` can delete databases, so remove it as soon as the drill ends.

```bash
SA=DEPLOYER_EMAIL
gcloud projects add-iam-policy-binding or-review-client --member="serviceAccount:$SA" --role=roles/cloudsql.admin --condition=None
# after the drill
gcloud projects remove-iam-policy-binding or-review-client --member="serviceAccount:$SA" --role=roles/cloudsql.admin --condition=None
```

Record the measured time in [incident and restore](incident-and-restore.md), then update this page, `INFRASTRUCTURE.md` and `docs/infrastructure/manifest.json`.
