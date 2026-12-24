# OR-system Infrastructure Contract (Canonical)

**Last Verified:** 2026-12-16
**Status:** `MIGRATED` (Staging verified on Google Cloud; production handover pending)
**GCP Project:** `or-review-client` (100% isolated client-handover project)

> [!IMPORTANT]
> **Supabase and Vercel are RETIRED for OR-system.**
> Do NOT initialize Supabase, run `supabase start` against hosted Supabase, create Supabase projects, or deploy to Vercel.
> All hosted infrastructure runs on **Google Cloud** (`or-review-client`).

---

## 1. Verified Current Architecture

| Layer | Provider / Service | Resource / Details | Status |
| :--- | :--- | :--- | :--- |
| **Production** | Google Cloud Run | `or-system` (`us-central1`) — `https://or-system-127461815212.us-central1.run.app`, custom address `https://app.orzandbank.com` (mapped 2026-12-23; the bare `orzandbank.com` and `www` are redirected to it by `src/proxy.ts` once their DNS records point to Cloud Run), database `or_system_db` on `or-review-pg`. Deployed only by `.github/workflows/deploy.yml` from `main` | `ACTIVE` |
| **Staging** | Google Cloud Run | `or-review-staging` (`us-central1`, maxScale 3) — `https://or-review-staging-dtghxha5oq-uc.a.run.app` | `ACTIVE` |
| **Database** | Google Cloud SQL (PostgreSQL 15) | Instance `or-review-pg` (`us-central1-c`, `db-f1-micro`), DB `or_review_db` (48 tables restored) | `ACTIVE` |
| **Auth & Session** | First-party Cloud SQL session + Postgres RLS shim | `or_session` HMAC-signed HTTP-only cookie + `auth.uid()`/`auth.role()`/`auth.jwt()` SQL shim (`src/lib/cloudsql-client.ts` on active review branch); transitional Supabase env vars remain during cutover | `MIGRATING` |
| **Object Storage** | Google Cloud Storage (planned for user uploads) | Only `run-sources-or-review-client-us-central1` exists for Cloud Run source deploys; no app upload bucket provisioned yet | `ACTIVE` (deploy) / `NOT_DEPLOYED` (app uploads) |
| **Secrets** | Google Secret Manager | `CLOUD_SQL_DATABASE_URL`, `LEAD_HASH_SECRET`, `REVIEW_DEMO_PASSWORD`, `RESEND_API_KEY`, operator handover secrets `OR_OWNER_ACTIVATION_LINK` / `OR_OWNER_TEMP_PASSWORD` (written only by `.github/workflows/owner-account.yml`; see `docs/handoff/owner-account.md`) (+ transitional `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `VERCEL_OIDC_TOKEN`) | `ACTIVE` |
| **Email** | Resend | `RESEND_API_KEY` in Secret Manager + attached to `or-system` & `or-review-staging`; sending domain `app.orzandbank.com` verified 2026-12-23 in the owner's account; production sending is on since 2026-12-23 | `ACTIVE` |
| **CI/CD** | Google Cloud Build + GitHub Actions | `cloudbuild.yaml` (Node 24: `npm ci`, `npm audit`, `npm test`, `check:inventory`, `typecheck`, `build`); Artifact Registry `cloud-run-source-deploy` (`us-central1`); `.github/workflows/codeql.yml` | `ACTIVE` |
| **Legacy CI** | GitHub Actions (`backend.yml`) | Still references Docker Supabase for `test:db` / `test:integration`; queued for migration to PostgreSQL 15 service container | `LEGACY` |

---

## 2. Retired / Superseded Providers

- **Supabase** (`or-review` / `efmzcvjrhrfuttqjtwro`, `eu-central-1`): **RETIRED**. Database schema (`48` tables) was migrated via `pg_dump`/`pg_restore` to Cloud SQL `or_review_db`. Historical SQL migrations in `supabase/migrations/*.sql` and pgTAP tests in `supabase/tests/database/*.sql` remain the canonical PostgreSQL schema/RLS test suite.
- **Vercel** (`or-review.vercel.app`, `vercel.json`): **RETIRED**. Replaced by Google Cloud Run (`or-review-staging`).

---

## 3. Environment Topology

- **Staging (`or-review-staging`)**: Deployed on Cloud Run in `or-review-client` (`us-central1`), connected via Cloud SQL Auth Proxy annotation `or-review-client:us-central1:or-review-pg`. Synthetic demo data only (`REVIEW_DEPLOYMENT=on`).
- **Production (`or-system`)**: Deployed on Cloud Run in `or-review-client` (`us-central1`) at `https://or-system-127461815212.us-central1.run.app`, connected to `or_system_db` via least-privilege `or_runtime` (`OR_SYSTEM_DATABASE_URL`). Automated CI/CD via GitHub Actions + WIF + Artifact Registry (`docs/handoff/cicd-release-workflow.md`).
- **Local / CI Verification**: Node 24 + PostgreSQL 15+ (`npm test`, `npm run typecheck`, `npm run build`, `npm run check:inventory`). Do not point local runs at production or other projects' databases.

---

## 4. Required Environment Variable Names (No Values)

- `CLOUD_SQL_DATABASE_URL` / `DATABASE_URL` (Cloud SQL PostgreSQL 15 connection string)
- `NEXT_PUBLIC_APP_URL`
- `APP_ORIGIN` (the application's own address, overrides `NEXT_PUBLIC_APP_URL`) and `APP_ORIGIN_PREVIOUS` (the address it replaced, still accepted): set by `production-ops` → `address`
- `LANDING_INDEXING` (`on` lets search engines list the published landing page; every other page stays hidden): set by `production-ops` → `indexing`
- `LEAD_HASH_SECRET`
- `REVIEW_DEMO_PASSWORD`
- `REVIEW_VARIANTS`
- `REVIEW_DEPLOYMENT`
- Account email and self-registration (optional; see `docs/handoff/account-runbook.md`): `RESEND_API_KEY` (Secret Manager), `EMAIL_FROM`, `PUBLIC_REGISTRATION` (`on` opens trainee self-registration; unset = closed). Currently not set in production.
- Transitional (to be removed once `cloudsql-client.ts` cutover completes): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`

---

## 5. Verification & Deployment Procedures

- **CI Build & Unit/Type/Inventory Checks:** `npm ci && npm audit --audit-level=high && npm test && npm run check:inventory && npm run typecheck && npm run build` (see `cloudbuild.yaml`).
- **Staging Smoke Check:** `curl -I https://or-review-staging-dtghxha5oq-uc.a.run.app` (HTTP 200 verified).
- **Cloud Run Deploy (staging):** `gcloud run deploy or-review-staging --project=or-review-client --region=us-central1 --source=.` (only when authorized).

---

## 6. Migration History & Evidence

- **2026-12-11:** Verified `or-review-client` GCP resources via `gcloud`: Cloud Run `or-review-staging` (HTTP 200), Cloud SQL `or-review-pg` (`POSTGRES_15`, `RUNNABLE`, `or_review_db` with 48 tables), Artifact Registry `cloud-run-source-deploy`, Secret Manager secrets.
- **Active Development:** `claude/frontend-review-candidate` implements `src/lib/cloudsql-client.ts`, `/api/auth/token`, and `/api/cloudsql/query` to remove remaining Supabase runtime client calls.

---

- **2026-12-21:** Production facts above confirmed from the Deploy Production run log, not from a separate console inspection. Release controls: [release-qualification](docs/runbooks/release-qualification.md). Backups, point-in-time recovery, restore drills and scheduled jobs are operated through `.github/workflows/production-ops.yml` (`status` prints the live configuration). The owner approved these on 2026-12-21 and decided to keep the current database tier, because the expected scale is small.

---

## 7. Unresolved Questions

- **Cloud operations (read live 2026-12-22 19:31 UTC):** five Cloud Scheduler jobs run and succeed, point-in-time recovery (7 days) and deletion protection are on, deployments create an on-demand backup. Mail is sent through Resend from `app.orzandbank.com` since 2026-12-23; `production-ops` → `resume-mail` resumes `or-email-delivery` (retries and invitation reminders). **Still open:** restore comparison (the deployment account lacks three Cloud SQL permissions), old `cand-*` addresses until the next deployment closes them, alert delivery test, runtime account permissions. See [open cloud gaps](docs/runbooks/open-cloud-gaps.md).
- Client billing handover for `or-review-client` (`db-f1-micro` cost).
- Provisioning dedicated GCS bucket for private user/coach file uploads before production launch.
- Updating `.github/workflows/backend.yml` from Docker Supabase CLI to plain PostgreSQL 15 + `pgTAP`.
