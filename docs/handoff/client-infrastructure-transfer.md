# Client Infrastructure Transfer & Ownership Handover Procedure (`Q23`)

- **Status:** `HANDOVER_INFRASTRUCTURE_READY` (Procedure prepared; **NO** live ownership, billing, or IAM transfer executed yet.)
- **Target State (Future Authorized Handover):** `CLIENT_OWNERSHIP_TRANSFERRED`
- **Scope:** Enables transferring full operational, billing, and credential ownership of Momentus (`Or-system`) from Yotam's developer environment to Or's own Google / GitHub / Secret Manager accounts **without** modifying application code or migrating user accounts (`auth.*`).

---

## 1. Delegated-Access Handover Model (No Premature Action Required)
1. **No action required from Or during current engineering qualification.**
2. When ready for commercial handover, Or creates/uses her own Google account & billing account and grants Yotam's Google account temporary **delegated permissions** (e.g., `Project Owner` / `Billing Account User` on her target GCP project or billing account, plus GitHub repo/org invite).
3. Antigravity then executes the transfer under a separate authorized handover prompt, verifies all checks, and revokes Yotam's temporary delegated access (leaving Or as sole Owner, or retaining only explicitly contracted support access).

---

## 2. Component-by-Component Transfer Matrix

| Component | Current Resource | Transfer / Replacement Procedure | Zero-Code-Change Guarantee |
|---|---|---|---|
| **1. Resend Transactional Email & DNS (`Q04`)** | Secret Manager (`RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`), `EMAIL_PROVIDER=resend`, `EMAIL_FROM` | Or opens her own Resend account, invites Yotam as `Member` (or `Admin`), verifies her dedicated sending domain/subdomain (SPF/DKIM/DMARC), creates a sending-only API key + webhook (`/api/v1/webhooks/resend`), and stores credentials in Secret Manager per [`resend-activation.md`](resend-activation.md). | `src/server/email.ts` and `src/server/resend-webhook.ts` read env/Secret Manager dynamically; zero code/DB changes. |
| **2. GCP Project & Billing** | `or-review-client` (`billingAccounts/011EFA-EE93C0-B3C87D`) | Link Or's billing account (`gcloud billing projects link`), or clone/redeploy via `deploy.yml` to Or's GCP project (`GCP_PROJECT` GitHub variable/secret). | Infrastructure parameterized via GitHub Actions env/secrets. |
| **3. Cloud Run & Artifact Registry** | `or-system` (`us-central1`), `cloud-run-source-deploy/or-system` | Grant Or `roles/owner` on `or-review-client` (or deploy identical immutable digest to her project). | Stateless container; immutable Artifact Registry digest. |
| **4. Cloud SQL PostgreSQL 15** | `or-review-pg` (`or_system_db`) | Preserved in-place on project ownership transfer, or `gcloud sql export sql` / backup restore into Or's target Cloud SQL instance. | All `auth.users`, `auth.totp_factors`, `profiles`, workouts, and legal records preserved intact. |
| **5. Google Cloud Storage (5 Buckets)** | `GCS_PROGRESS_BUCKET`, `GCS_TECHNIQUE_BUCKET`, `GCS_MEDICAL_BUCKET`, `GCS_SITE_BUCKET`, `GCS_PROFESSIONAL_BUCKET` | Preserved in-place on project transfer, or `gcloud storage rsync` to Or's buckets + update bucket env vars. | Bucket names are env-configured in Cloud Run. |
| **6. Secret Manager & Rotation** | `SESSION_SECRET`, `CRON_SECRET`, `LEAD_HASH_SECRET`, `OR_SYSTEM_DATABASE_URL`, `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET` | Rotate `CRON_SECRET`, `RESEND_API_KEY`, and `RESEND_WEBHOOK_SECRET` post-transfer (`gcloud secrets versions add` + Cloud Run revision rollout). Keep `SESSION_SECRET` / `LEAD_HASH_SECRET` or schedule planned session re-login. | Secrets injected by Cloud Run; never hardcoded. |
| **7. GitHub & CI/CD (WIF)** | `yotamfried-ux/Or-system`, `or-cd-deployer` SA | Transfer repo ownership or mirror to Or's GitHub org; update WIF provider (`workload_identity_provider` / `service_account`) to Or's GCP project. | `.github/workflows/ci.yml` + `deploy.yml` use WIF OIDC (no long-lived JSON keys). |
| **8. IAM & Access Revocation** | `yotam.fried@gmail.com` / `or-cd-deployer` | After verifying Or's Owner login, TOTP, `/api/v1/health`, Cloud Scheduler, and email delivery, remove Yotam's `roles/owner` IAM binding and audit `gcloud projects get-iam-policy`. | Zero orphaned developer access; full audit trail in Cloud Audit Logs. |

---

## 3. Post-Transfer Verification Checklist
1. Or signs in as Owner with her own password + TOTP authenticator.
2. `/api/v1/health` returns `200 OK` with exact `releaseSha`.
3. Test auth email (`EMAIL_PROVIDER=resend`) delivers from Or's verified Resend sender to a controlled test mailbox.
4. Cloud Scheduler job fires `/api/internal/jobs` with rotated `CRON_SECRET`.
5. `gcloud projects get-iam-policy` confirms only Or's authorized principals hold `roles/owner`.
