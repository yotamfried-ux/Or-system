# Runbook: Release & Rollback (`Q17`)

## Automated Pipeline
1. Every PR to `main` runs `.github/workflows/ci.yml`: `secret-scan` (Gitleaks), `fast-and-build` (`npm ci`, `npm audit --audit-level=high`, `test:review`, `check:inventory`, `typecheck`, `test`, `build`), and `postgres-and-integration` (isolated PostgreSQL 15 + pgTAP + integration).
2. Merge to `main` triggers `.github/workflows/deploy.yml`:
   - Builds immutable container image → Artifact Registry (`us-central1-docker.pkg.dev/or-review-client/cloud-run-source-deploy/or-system`).
   - Runs non-destructive forward-only migrations (`scripts/db/migrate-live.sh`).
   - Deploys a **no-traffic candidate revision** (`--no-traffic --tag=cand-<sha7>`).
   - Runs smoke checks against the candidate URL (`/api/v1/health` verifying `releaseSha`).
   - Promotes candidate to 100% traffic only if smoke passes.
   - Closes every other `cand-*` address. A failed release leaves its address open, and the old version behind it still reads the live database. The revisions stay for rollback.

## Rollback Procedure
If post-promotion regression occurs:
1. List revisions: `gcloud run revisions list --service=or-system --project=or-review-client --region=us-central1`
2. Route 100% traffic to the previous known-good revision:
   `gcloud run services update-traffic or-system --project=or-review-client --region=us-central1 --to-revisions=<PREV_REVISION>=100`
3. Verify `/api/v1/health` returns the expected `releaseSha`.
4. Note: Database migrations are expand/contract forward-only; never run destructive down-migrations against production.

## Migration ledger and interruption recovery

The live runner upgrades only a tracked `or_system_db` database via the existing proxy. Never initialize or fill a missing ledger from the presence of a table. Stop an untracked, empty, gapped or divergent release for independent reconciliation with previously deployed source and a restored copy. The runner holds one session advisory lock, waits at most two seconds for a relation lock and sets a 60-second statement limit. It runs each file and records that file in one transaction. New entries have SHA-256 digests. Historical entries without digests retain that uncertainty. Never edit a previously applied migration to clear an error.

Before approval, render the plan with `bash scripts/db/migration-plan.sh` and inspect it with the immutable checkout. Review every pending file for transaction control, DDL duration and backward compatibility. The script's line check is a guard, not a SQL parser. Rehearse the exact changes with representative writes against a restored copy. Ordinary index builds can block writes for their full duration even when acquisition is fast. Where a safe maintenance window is unavailable, stage an independently reviewed concurrent index build outside the transactional runner, verify definition and validity, then use a separately reviewed forward migration. Never ignore a failed index build or mark it applied by hand.

On lost connection, wait for the previous session to exit and verify the ledger against the release. An uncommitted file and its receipt roll back together. Earlier committed files remain applied. Re-run the identical approved checkout only after checking the cause. Keep traffic on the old compatible revision while resolving any conflict. Stop for review if the old revision cannot serve the intermediate schema. The isolated interruption test uses 10,000 rows, an incompatible reader lock, a disconnected migration session, a failed receipt and a second invocation.
