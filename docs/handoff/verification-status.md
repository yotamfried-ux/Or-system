# Verification Status (Honest Baseline)

| Tier / Run | Build / Commit | Status | Notes |
| :--- | :--- | :--- | :--- |
| **FAST** (`verify-fast3.log`) | Cloud Build `ff06b0ec-d73f-4d63-9f10-79170d218fad` (2026-12-11T18:42:33Z) | **PASS** (historical) | Ran on earlier baseline before `bd1c95e..e268617` and `44183b1`. |
| **FULL** (`verify-full1.log`) | Cloud Build `6e05ba18-de13-45ce-801e-834d2de21b00` | **FAIL** | Failed at build step 7 (`gcr.io/cloud-builders/docker`, exit 1). FULL tier remains unproven. |
| **Current `handoff/or-p1-recovered`** (`e268617` + docs) | `e268617` | **NOT RUN** | 19 Cloud SQL/auth commits + handoff docs have not yet been verified via `cloudbuild.p1-verify.yaml`. |
| **Current `codex/or-p1-review`** (`44183b1`) | `44183b1` | **NOT RUN** | Needs integration with `e268617`, remaining Cloud SQL cutover, and full FAST + FULL verification. |

## Verification Rules
- Heavy verification (`typecheck`, unit tests, `postgres:15` migration/DB/RLS tests, integration tests, Playwright E2E, axe accessibility, responsive viewport sweep `320..1920`, visual comparison vs `design/references/or-momentus-2026-12-11.html`, content-completeness checks) executes in GCP via `scripts/gcp/verify-cloud.ps1` / `cloudbuild.p1-verify.yaml`.
- Never run destructive tests against `or_review_db`.
- Missing, skipped, or timed-out stages count as **FAIL**.
