# Open gaps

Everything still open in OR-system, updated 2026-12-24. Live commit when written: `f7a4e5c` (`production-ops` → `status` on 2026-12-24 confirmed it, and that `or-email-delivery` is `PAUSED`). The rows of the cloud table were otherwise last read on 2026-12-22 (run 51149837323) after the work in the [findings report](../evidence/cloud-gaps-findings.md). Items marked "report" come from that report and were not read again. The legal side is out of scope here.

**With cloud permissions, work on 1, 4, 7, 8 and 10, in that order.** The [ready prompt](../handoff/cloud-gaps-agent-prompt.md) has the steps and what counts as proof. The other open items need a person and are listed below the cloud table.

## Cloud

| # | Gap | State | What is left |
|---|---|---|---|
| 1 | Scheduled jobs | **Closed for five of six.** `engagement`, `membership`, `media_deletion`, `export_purge` and `retention` are enabled, and each has a success in `or_private.job_runs`. | `or-email-delivery` is still paused: the deployment account lacks `cloudscheduler.jobs.enable` (run 51554200548, 2026-12-24). A project owner runs `gcloud scheduler jobs resume or-email-delivery --project=or-review-client --location=us-central1` once in Cloud Shell; then `production-ops` → `status` must show it `ENABLED` and `email_delivery` succeeded. Mail itself is sent at once by the application; this job only repeats failed messages and sends invitation reminders. |
| 2 | Point-in-time recovery | **Closed.** On, seven days of logs. | |
| 3 | On-demand backup during deployment | **Closed.** Deployment 51006101889 created one before its migrations. | |
| 4 | Restore drill | **Open.** A clone became ready in 19 minutes and was deleted (report). Its data was never compared with the source. | `production-ops` → `restore-drill`. Tried on 2026-12-22 (run 51150052709): it stopped before creating anything, because the deployment account lacks `cloudsql.instances.clone`, `.delete` and `.update`. Grant access as described below, then run it again. |
| 5 | Deletion protection | **Closed.** On. | |
| 6 | Email provider | **Closed.** The application sends through Resend from `app.orzandbank.com` since 2026-12-23. The keys are in Secret Manager, and a real message was delivered and confirmed by the webhook. | Automatic retries and invitation reminders need `or-email-delivery` (gap 1). |
| 7 | Alerts | **Partly closed.** Four policies are enabled (report). | Send one harmless test alert and confirm that the recipient got it and its recovery message. |
| 8 | Runtime permissions | **Open.** The application's service account holds `roles/editor` (report), which is far more than it needs. | Replace it with narrow roles, one at a time, with a rollback. |
| 9 | Old candidate addresses | **Closed.** Deployment 51173843808 closed all of them (`status` run 51180746636 shows one address). Each deployment closes any that a failed release leaves. | |
| 10 | Real invitation | **Open.** Test mail was delivered from production, and the invitation flow passes in the test environment. An invitation sent from the live site has not been followed to an inbox. | The coach invites a mailbox the owner names. `production-ops` → `status` must then show one more `sent` / `delivered` message, and its link must open the password page. |

**Custom domain.** `Custom Domain (operator)` (`.github/workflows/domain-setup.yml`) with `records` prints the DNS records of the address, and `connect` proves ownership to Google and maps it to `or-system`. `app.orzandbank.com` was mapped on 2026-12-23. The deployment account needs the custom role `orDomainMapper` for that. After the address answers over HTTPS, `production-ops` → `address` makes it the application's own (`APP_ORIGIN`). The earlier address stays accepted through `APP_ORIGIN_PREVIOUS`, so existing links keep working. It was switched on 2026-12-23 (run 51326694530). `production-ops` → `indexing` lets search engines list the published landing page (`LANDING_INDEXING=on`), as the owner asked on 2026-12-23. **The bare domain is not a gap:** on 2026-12-24 the owner decided that `app.orzandbank.com` is the main address and that `orzandbank.com` stays as it is. It does not open, because its DNS does not point to Cloud Run. `orzandbank.com` and `www.orzandbank.com` were mapped on 2026-12-24 (runs 51553745573 and 51553971494) and that mapping can stay unused. If this changes, `records` prints the DNS records to add, and the application redirects both to `app.orzandbank.com` (`bareDomainTarget` in `src/server/app-origin.ts`). `address`, `email` and `indexing` check a new revision before it gets traffic and restore the previous one on failure.

## Needs a person, not cloud permissions

| # | Gap | Who | Action |
|---|---|---|---|
| 11 | Follow-up questionnaires for everyone | Coach | Save "שאלוני מעקב לכולן" once in the settings. Until then they are not sent automatically. |
| 12 | Exercise demonstrations | Coach | Review the 18 that were assembled from other drawings. They are listed in [exercise demos](../content/exercise-demos.md). |
| 13 | Two-step sign-in | Coach | Confirm that it is on for the coach account. |
| 18 | Medical certificate after a "yes" | Owner | The upload (home page and account), the coach's review screen and the decision are built and tested, and closed. They open when three things exist: an approved row in `or_private.medical_policies` (with `coach_reviews=true` if Or checks the certificates herself; otherwise she never sees them), a published health collection notice that says who sees the document, and the private medical bucket. The owner decides who reviews certificates and approves the notice. Until then the certificate reaches the coach outside the app. |
| 14 | Real iPhone | Owner | Go through joining, a workout, a check-in and messages on a physical iPhone. Only emulation was tested. |
| 15 | Mail key | Resend account owner | Replace the Resend key if it was ever sent in a chat, store the new one in Secret Manager, deploy, send one test message, then revoke the old key. Remove copies kept outside Secret Manager. |
| 16 | Protection of `main` | Repository admin | Require a pull request and the CI checks before merging. Confirm that `auto-merge.yml` still works. |
| 17 | Old draft pull requests | Owner | Decide whether to close #73 and #74. |

## Owner decisions, closed on purpose

- **Payments:** recorded by hand until a payment provider is chosen.
- **Contact form on the landing page:** off (`LEADS_ENABLED`). Enquiries arrive through WhatsApp.
- **Self-registration:** off (`PUBLIC_REGISTRATION`). It also depends on legal approval.
- **Database tier:** stays as it is.

## Granting access for the restore drill

A project owner runs this once in Cloud Shell. `DEPLOYER_EMAIL` is the account stored in the `GCP_DEPLOYER_SA` GitHub secret. `roles/cloudsql.admin` can delete databases, so remove it as soon as the drill ends.

```bash
SA=DEPLOYER_EMAIL
gcloud projects add-iam-policy-binding or-review-client --member="serviceAccount:$SA" --role=roles/cloudsql.admin --condition=None
# after the drill
gcloud projects remove-iam-policy-binding or-review-client --member="serviceAccount:$SA" --role=roles/cloudsql.admin --condition=None
```

Record the measured recovery time in [incident and restore](incident-and-restore.md), then update this page, `INFRASTRUCTURE.md` and `docs/infrastructure/manifest.json`.
