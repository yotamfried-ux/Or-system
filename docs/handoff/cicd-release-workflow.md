# OR-system Automated CI/CD & Agent Release Workflow

**Canonical Release Branch:** `main`  
**Production Cloud Run Service:** `or-system` (`us-central1`, GCP project `or-review-client`)  
**Production Database:** `or_system_db` on `or-review-pg` (PostgreSQL 15)  
**Public URL:** `https://or-system-127461815212.us-central1.run.app`

---

## 1. Required Checks (`.github/workflows/ci.yml`)

Every Pull Request targeting `main` and every push to `main` runs:
1. **`secret-scan`:** `gitleaks` full git history secret scan.
2. **`fast-and-build`:** `npm ci`, `npm audit --audit-level=high`, `npm run test:review`, `npm run check:inventory`, `npm run typecheck`, `npm test`, `npm run build`, and production `reviewTools()` fail-closed check.
3. **`postgres-and-integration`:** Isolated PostgreSQL 15 + pgTAP (`scripts/verify/cluster.sh schema` + `integration`).
4. **Browser E2E, axe and real GCS** do not run in PR CI. They run in the Cloud Build FULL tier (`cloudbuild.p1-verify.yaml`, `_TIER=full`, real verification bucket), which is the first step of `deploy.yml`. A failure there stops the release before any image is deployed. Run the browser suite locally (`scripts/verify/cluster.sh browser`) before marking a PR ready.
5. **CodeQL** (`.github/workflows/codeql.yml`) on PRs/pushes to `main`.

Skipped or failed stages fail the gate.

---

## 2. Automated Integration & Auto-Merge (`.github/workflows/auto-merge.yml`)

- Coding agents (Claude, Codex, Antigravity) work on isolated branches (`claude/*`, `codex/*`, `antigravity/*`) and open a Pull Request targeting `main`.
- `ci.yml` triggers on `pull_request` (`opened`, `synchronize`, `reopened`, `ready_for_review`), `workflow_call`, and `workflow_dispatch`. Marking a draft PR ready for review always triggers fresh CI verification.
- `auto-merge.yml` triggers on `workflow_run` (`CI` completed) and `pull_request_review` (`submitted` with `approved`), verifies that `headRefOid` matches the verified `HEAD_SHA`, checks `isDraft == false`, labels, `reviewDecision`, and all required checks, merges atomically with `--match-head-commit`, and dispatches `deploy.yml` on `main` with `expected_sha` (since `GITHUB_TOKEN` merges do not trigger `on: push`).
- Direct pushes to arbitrary branches never deploy.

---

## 3. Automated Deployment & Rollback (`.github/workflows/deploy.yml`)

Triggered on `push` to `main` (excluding docs-only changes) or `workflow_dispatch` (authorized manual retry / `auto-merge.yml` dispatch):
1. `preflight` verifies `github.sha` matches `expected_sha` (if provided) and is still `HEAD` of `main` (preventing out-of-order releases).
2. Re-runs `ci.yml` (`verify` job).
3. Authenticates to GCP via **Workload Identity Federation** (`GCP_WIF_PROVIDER` + `GCP_DEPLOYER_SA`, `or-cd-deployer@or-review-client.iam.gserviceaccount.com`, IAM-restricted to `refs/heads/main`).
4. Skips if the active Cloud Run revision already has `commit-sha == github.sha` (unless `force: true`).
5. Runs FULL Cloud Build verification (`cloudbuild.p1-verify.yaml`, `_TIER=full`).
6. Builds an immutable Docker image via [Dockerfile](../../Dockerfile), resolves its `@sha256:...` digest from Artifact Registry, and records it in `$GITHUB_STEP_SUMMARY`.
4. Runs **non-destructive** migrations, then publishes the approved landing CMS file through `scripts/ops/release-landing.sh` (idempotent: a new version only when the live content differs) via [scripts/db/migrate-live.sh](../../scripts/db/migrate-live.sh) (`or_private.schema_migrations` tracks applied files; never resets, reseeds, or alters existing accounts/data/landing state).
5. Deploys the immutable image to `or-system` with `--no-traffic --tag=cand-${GITHUB_SHA::7} --labels=commit-sha=$GITHUB_SHA`.
6. Runs live smoke checks against the candidate revision URL: `/api/v1/health` (`200`), `/api/v1/health?ready=1` (`200`), `/` (`200`), `/login` (`200`), `/coach` (`307`), `/review` (`404`), `/api/internal/jobs` (`401`).
7. **Automatic Rollback:** If any smoke check fails, traffic remains 100% on the previous healthy revision (`PREV_REV`) and the workflow fails. Only on full pass is 100% traffic promoted to the new revision.

Manual emergency rollback:
```bash
gcloud run services update-traffic or-system \
  --project=or-review-client --region=us-central1 \
  --to-revisions=<PREVIOUS_REVISION>=100
```

---

## 4. Data Preservation & Approval Exceptions

Every routine deployment preserves Or's owner account, `OWNER_TOTP_*` secrets, customer accounts, `or_system_db` data, private GCS buckets, Secret Manager secrets, and published landing content.

Explicit owner approval is required before merging any PR that introduces:
- Destructive SQL migrations (`DROP TABLE`, `DROP COLUMN`, `TRUNCATE`, or data deletion).
- Sensitive IAM/permission changes or new paid GCP resources.
- Enabling unapproved personal-data collection, customer self-signup, or real payment processing.

Label any work-in-progress or approval-pending PR with `do-not-merge` or `wip` (or open as Draft) to block auto-merge.

---

## 5. Operational Cost Controls

- GitHub Actions `ubuntu-24.04` runners + Cloud Build (`120 free build-min/day` tier) + Cloud Run (`min-instances=0`, `max-instances=5`, `512Mi`) + Cloud SQL `db-f1-micro` + GCS buckets with `public-access-prevention=enforced`.
- Zero idle Cloud Run instances when traffic is zero.

---

## 6. Standard Agent Delivery Workflow

1. Pull latest `main` (`git fetch origin main && git rebase origin/main` or merge `origin/main`).
2. Implement changes on your branch (`claude/*`, `codex/*`, `antigravity/*`) without installing dependencies on local Windows.
3. Add/update tests and non-destructive migrations (`supabase/migrations/`) if needed.
4. Open a PR targeting `main`. Use `wip` / `do-not-merge` label if incomplete.
5. Once CI passes, `auto-merge.yml` merges to `main` and `deploy.yml` builds, migrates, smoke-tests, and promotes to `https://or-system-127461815212.us-central1.run.app`.
