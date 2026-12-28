# OR-system Infrastructure Contract (Canonical)

**Last Verified:** 2026-12-28
**Status:** `LIVE` (Production live at `https://app.orzandbank.com`; demo at `or-review-staging`. Runtime SA `or-system-runtime`, `maxScale=3`, `PG_POOL_MAX=2`.)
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
| **Staging** | Google Cloud Run | `or-review-staging` (`us-central1`, maxScale 3) — `https://or-review-staging-dtghxha5oq-uc.a.run.app`. The demo site for usability review, database `or_demo_db`. Prepared only by `.github/workflows/demo-site.yml` | `ACTIVE` |
| **Database** | Google Cloud SQL (PostgreSQL 15) | Instance `or-review-pg` (`us-central1-c`, `db-f1-micro`), DB `or_review_db` (48 tables restored) | `ACTIVE` |
| **Auth & Session** | First-party Cloud SQL session + Postgres RLS shim | `or_session` HMAC-signed HTTP-only cookie + `auth.uid()`/`auth.role()`/`auth.jwt()` SQL shim (`src/lib/cloudsql-client.ts` on active review branch); transitional Supabase env vars remain during cutover | `MIGRATING` |
| **Object Storage** | Google Cloud Storage | Five private application buckets with public access prevention and uniform access (read 2026-12-22, `docs/evidence/cloud-gaps-findings.md`), plus `run-sources-or-review-client-us-central1` for source deploys | `ACTIVE` (deploy) / `NOT_DEPLOYED` (app uploads) |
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

- **Staging (`or-review-staging`)**: the demo site. It runs the live image with its own database (`or_demo_db` on `or-review-pg`), its own login (`or_demo_runtime`, which cannot connect to `or_system_db`) and invented people only. `REVIEW_DEPLOYMENT` is unset, so it looks and behaves like production. Mail uses the live sender when the service may read the mail secrets. Photo storage, public registration and scheduled jobs are off. See [demo site](docs/runbooks/demo-site.md). The older `or_review_db` is kept unused.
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
- **Demo site (staging):** `Demo Site (operator)` workflow, `update` or `reset`.

---

## 6. Migration History & Evidence

- **2026-12-11:** Verified `or-review-client` GCP resources via `gcloud`: Cloud Run `or-review-staging` (HTTP 200), Cloud SQL `or-review-pg` (`POSTGRES_15`, `RUNNABLE`, `or_review_db` with 48 tables), Artifact Registry `cloud-run-source-deploy`, Secret Manager secrets.
- **Active Development:** `claude/frontend-review-candidate` implements `src/lib/cloudsql-client.ts`, `/api/auth/token`, and `/api/cloudsql/query` to remove remaining Supabase runtime client calls.

---

- **2026-12-21:** Production facts above confirmed from the Deploy Production run log, not from a separate console inspection. Release controls: [release-qualification](docs/runbooks/release-qualification.md). Backups, point-in-time recovery, restore drills and scheduled jobs are operated through `.github/workflows/production-ops.yml` (`status` prints the live configuration). The owner approved these on 2026-12-21 and decided to keep the current database tier, because the expected scale is small.

---

## 7. Unresolved Questions

- **Cloud operations (read live 2026-12-22 19:31 UTC):** five Cloud Scheduler jobs run and succeed, point-in-time recovery (7 days) and deletion protection are on, deployments create an on-demand backup. Mail is sent through Resend from `app.orzandbank.com` since 2026-12-23. **Still open on 2026-12-24:** `or-email-delivery` (retries and invitation reminders) is paused until a project owner resumes it, restore comparison, alert delivery test, runtime account permissions, and a real invitation followed to an inbox. The full list, with who does what, is in [open gaps](docs/runbooks/open-cloud-gaps.md).
- Client billing handover for `or-review-client` (`db-f1-micro` cost).
