# Production release qualification

A merge to `main` is the approval to release. The deployment then proves, on that exact commit and in the same workflow run, everything the change needs. There is no separate record to fill in and nothing to upload. Decided by the repository owner on 2026-12-21, replacing the earlier manual `RELEASE_QUALIFICATION` record.

[The gate](../../scripts/verify/release-scope.mjs) compares the serving commit with the candidate and lists the required checks. Immediately before the first cloud mutation it reads GitHub's own job results. A failed, cancelled, skipped or missing required job blocks the release. A forced dispatch does not waive this.

| Change | Additional jobs | What they prove |
|---|---|---|
| Migrations, `scripts/db/` | `qualify-upgrade` | At least 100,000 existing rows survive the upgrade, a replay changes nothing, and an independent restore matches every table |
| Migrations, `scripts/db/` | `qualify-compatibility` | The previous release keeps working on the new schema, so a rollback of traffic is safe |
| Server code, data routes, `Dockerfile`, load tests, migrations | `qualify-load` | 25 concurrent users for 30 minutes on a year of data for 500 trainees, every acknowledged write matched before and after a database restart |
| Same as above | `qualify-recovery` | Interrupted writes, worker exits, storage failures and a database outage |
| Anything else (styles, public wording, docs) | none | The ten standard jobs still run |

A release that needs the load check takes about 40 minutes longer. Before a schema change the deployment creates an on-demand Cloud SQL backup if its identity may do so. It always stops unless a successful backup from the last 26 hours exists.

When a release is blocked, open the failed job. Do not reuse results from another commit. If traffic has changed independently, stop and inspect. Restore the database only to a new instance, as in [the restore runbook](incident-and-restore.md).

These controls do not replace branch protection on `main`.
