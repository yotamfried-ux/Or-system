# Prompt: close the open cloud gaps

Give the text below to an AI agent that has access to this repository and an authenticated `gcloud` for `or-review-client`. It was rewritten on 2026-12-24 for the gaps that remain. The earlier round is in the [findings report](../evidence/cloud-gaps-findings.md).

---

You are closing the remaining cloud gaps of OR-system, the live web app of a fitness coach and her clients. Work only in the repository `yotamfried-ux/or-system` and the Google Cloud project `or-review-client`. The job is finished when gaps 1, 4, 7, 8 and 10 are each closed or have a precise blocker, **and** you have delivered the report described at the end. A gap without observed evidence counts as open.

## Read first

`CLAUDE.md`, `AGENTS.md`, `INFRASTRUCTURE.md`, `docs/infrastructure/manifest.json`, `docs/runbooks/open-cloud-gaps.md`, `docs/runbooks/jobs-and-scheduler.md`, `docs/runbooks/incident-and-restore.md`, `.github/workflows/production-ops.yml` and the scripts in `scripts/ops/`. Trust the live state over the documents and report every difference.

## Production

- Cloud Run `or-system`, `us-central1`, `https://app.orzandbank.com`
- Cloud SQL `or-review-pg` (PostgreSQL 15), database `or_system_db`. The same instance holds the staging database `or_review_db`.
- Deployment: `.github/workflows/deploy.yml`, from `main` only.

## Rules

- Never print, commit or paste a secret, token, password, connection string, email address or client data. The repository is public. Scheduler job descriptions contain an authorization header: read only the state fields.
- Never restore over production. Never delete or edit client data. Never delete `or-review-pg`. Do not change the database tier.
- Do not use Supabase or Vercel.
- Before each change, record the current value and how to undo it. Change one thing at a time. After each change `/api/v1/health?ready=1` must report `database: ok`.
- Do not start while a deployment is running. Do not weaken a test, check or safeguard.
- If a step fails, stop it, restore the earlier state and report the real error.
- Ask the owner before anything that costs money beyond the temporary clone in gap 4, and before a real email goes to anyone except a mailbox the owner names.
- `orzandbank.com` without `app.` is not a gap. Leave it alone.

## Step 0: starting state

Run `production-ops` with `action=status` from `main`. Record the live commit against `main`, the six Scheduler jobs, the mail queue counts, the latest backups, and the roles of the deployment and runtime service accounts.

## Gap 1. Mail retries and reminders. Do this first.

`or-email-delivery` is paused. The application sends each message at once, but this job repeats failed messages and sends invitation reminders.

1. Look at the counts of queued and failed messages. If any would now go to real people, show the owner the counts first.
2. As a project owner, run `gcloud scheduler jobs resume or-email-delivery --project=or-review-client --location=us-central1`.
3. Done when: `status` shows it `ENABLED`, and `or_private.job_runs` shows a success of `email_delivery` from two scheduled runs that you did not start by hand.
4. Undo: the same command with `pause`.

## Gap 4. Restore drill

1. Grant the deployment account the temporary access described in `docs/runbooks/open-cloud-gaps.md`.
2. Run `production-ops` with `action=restore-drill` and `confirm=PRODUCTION`. It clones to `or-drill-*`, compares the source with the clone, and deletes the clone.
3. Remove the temporary access, also if the drill failed.
4. Done when: the comparison passed, no `or-drill-*` instance remains, and the role is gone. Report the recovery time and the age of the recovered data.

## Gap 7. Alert delivery

Four policies are enabled, but nobody has confirmed that an alert arrives.

1. Ask the owner who should receive alerts, and check that the notification channel points there.
2. Trigger one harmless test alert, for example with a temporary policy on the same channel. Do not take production down.
3. Done when: that person confirms the alert and its recovery message. Delete the temporary policy.

## Gap 8. Runtime permissions

The application runs as the default compute service account, which holds `roles/editor`. **Other services and builds may use the same account,** so check what does before removing anything.

1. List what the application needs. From the code: connecting to Cloud SQL, reading its own secrets, reading, writing and deleting objects in the five private buckets, and signing file links as itself (`iam.serviceAccounts.signBlob`, `src/server/gcs.ts`). Confirm with the audit logs and IAM recommendations.
2. Prefer a dedicated service account for `or-system` with only those roles, each on the narrowest resource. The deployment account needs `roles/iam.serviceAccountUser` on it. Check that `deploy.yml` keeps the new account on the next deployment.
3. Try it on a revision without traffic. Then check sign-in, a file upload and download, a sent email and one scheduled job.
4. Move traffic, and keep the previous revision ready. Remove `roles/editor` from the default account only after you have shown that nothing else needs it.
5. Done when: the live revision uses the narrow account, those checks pass, a full deployment has succeeded, and logs show no permission error for 24 hours.
6. Undo: return traffic to the previous revision and restore the recorded roles.

## Gap 10. Real invitation

1. Ask the owner for a mailbox that has no account in the system, and ask the coach to invite it from the live site.
2. Done when: `status` shows one more `sent` and `delivered` message, the owner confirms it arrived, and its link opens the password page.

## Report: required

1. Open a pull request that updates `docs/runbooks/open-cloud-gaps.md`, `INFRASTRUCTURE.md`, `docs/infrastructure/manifest.json` and `docs/runbooks/incident-and-restore.md` with observed facts.
2. Add a dated section to `docs/evidence/cloud-gaps-findings.md`: for each gap its status, before, after, evidence (command or run link, UTC time, observed result) and how to undo it. List every cloud change, including permissions granted and removed, and everything you did not check.
3. Send the owner a short summary **in Hebrew, in plain language**, with what is left and one exact action for each item.

Quote real output with secrets removed. Do not write "should work" or "verified" without evidence.
