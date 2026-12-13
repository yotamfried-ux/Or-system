# Runbook: Release & Rollback (`Q17`)

## Automated Pipeline
1. Every PR to `main` runs `.github/workflows/ci.yml`: `secret-scan` (Gitleaks), `fast-and-build` (`npm ci`, `npm audit --audit-level=high`, `test:review`, `check:inventory`, `typecheck`, `test`, `build`), and `postgres-and-integration` (isolated PostgreSQL 15 + pgTAP + integration).
2. Merge to `main` triggers `.github/workflows/deploy.yml`:
   - Builds immutable container image → Artifact Registry (`us-central1-docker.pkg.dev/or-review-client/cloud-run-source-deploy/or-system`).
   - Runs non-destructive forward-only migrations (`scripts/db/migrate-live.sh`).
   - Deploys a **no-traffic candidate revision** (`--no-traffic --tag=cand-<sha7>`).
   - Runs smoke checks against the candidate URL (`/api/v1/health` verifying `releaseSha`).
   - Promotes candidate to 100% traffic only if smoke passes.

## Rollback Procedure
If post-promotion regression occurs:
1. List revisions: `gcloud run revisions list --service=or-system --project=or-review-client --region=us-central1`
2. Route 100% traffic to the previous known-good revision:
   `gcloud run services update-traffic or-system --project=or-review-client --region=us-central1 --to-revisions=<PREV_REVISION>=100`
3. Verify `/api/v1/health` returns the expected `releaseSha`.
4. Note: Database migrations are expand/contract forward-only; never run destructive down-migrations against production.
