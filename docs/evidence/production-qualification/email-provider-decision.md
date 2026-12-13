# Email Provider Feasibility & Architecture Decision (Q04)

- **Date:** 2026-12-13
- **GCP Project:** `or-review-client`
- **Cloud Run Service:** `or-system` (`us-central1`, SA `127461815212-compute@developer.gserviceaccount.com`)

## 1. Environment & Eligibility Findings (Verified Live)
- `gcloud organizations list` → **0 items** (no Google Workspace organization is attached to the GCP project).
- Enabled APIs: `firebase.googleapis.com` and `identitytoolkit.googleapis.com` are enabled; `gmail.googleapis.com` is **not** enabled.
- Custom domain: **none** configured (service runs on `or-system-127461815212.us-central1.run.app`).
- Secret Manager: **no** `RESEND_API_KEY`, **no** `EMAIL_FROM`, **no** SMTP credentials, **no** Gmail OAuth tokens currently provisioned.

## 2. Provider Comparison

| Option | Eligibility in `or-review-client` | Quotas & Pricing | Cloud Run / Security Constraints | Verdict |
|---|---|---|---|---|
| **Google Workspace SMTP Relay (`smtp-relay.gmail.com`)** | **BLOCKED** — requires paid Google Workspace account + verified custom domain + DKIM/SPF/DMARC. | Up to 10,000 recipients/day (500 on trial); Workspace seat cost. | Cloud Run blocks outbound TCP Port 25; requires Port 587 (TLS) + SMTP AUTH (App Password) or Serverless VPC Access + Cloud NAT static IP (extra cost). | **NOT_ELIGIBLE_WITHOUT_WORKSPACE** |
| **Gmail API (`users.messages.send`)** | **BLOCKED_PENDING_AUTH** — Domain-Wide Delegation requires Workspace org; unverified OAuth app refresh tokens expire after 7 days; personal Gmail discouraged for prod transactional auth. | 2,000 msgs/day per impersonated Workspace user; 6,000 quota units/min; HTTP 429 on concurrent single-mailbox bursts. | Requires `gmail.googleapis.com`, OAuth/DWD setup, secret rotation, and sender pool if bursting. | **NOT_ELIGIBLE_WITHOUT_WORKSPACE_OR_OAUTH** |
| **Google Identity Platform / Firebase Auth** | API enabled (`identitytoolkit.googleapis.com`). | 50,000 MAU free tier; limited built-in email customization (`noreply@<project>.firebaseapp.com`). | Not a generic transactional mail API. Replacing Cloud SQL `auth.*` (`scrypt`, `or_session`, TOTP, RLS `app.user_id`) solely for email delivery breaks Session A/B auth and risks existing credentials. | **REJECTED** (keep Cloud SQL auth) |
| **Provider-Neutral Transport + Resend / SMTP Adapter** | `src/server/email.ts` already targets Resend API (`https://api.resend.com/emails`) over HTTPS 443. | Resend free tier: 3,000 emails/month, 100/day (requires verified domain for external recipients, or `onboarding@resend.dev` to account owner only). | Works over HTTPS from Cloud Run with zero VPC/port issues; supports webhook/idempotency headers. Requires `RESEND_API_KEY` + `EMAIL_FROM` in Secret Manager. | **RECOMMENDED ARCHITECTURE** |

## 3. Architectural Decision
1. **Preserve Cloud SQL PostgreSQL 15 authentication** (`auth.users`, `auth.sessions`, `auth.totp_factors`, `auth.password_reset_tokens`).
2. **Implement a provider-neutral `EmailTransport` abstraction** in `src/server/email.ts` supporting:
   - `resend` (HTTPS API, active when `RESEND_API_KEY` + `EMAIL_FROM` are set)
   - `smtp` (TLS Port 587/465 for Google Workspace SMTP Relay if/when Or provisions a Workspace domain, or any authorized SMTP relay)
   - `noop`/fail-closed when unconfigured (`emailConfigured() === false`).
3. **Replace ad-hoc token polling with a PostgreSQL transactional outbox (`auth.email_outbox`)** adapted from Tori's `20261016000000_notifications.sql`:
   - `FOR UPDATE SKIP LOCKED` atomic claim with 5-minute lease (`locked_until`).
   - Stable `idempotency_key` per event/recipient/token.
   - Bounded retries with exponential backoff + jitter; permanent 4xx vs transient 429/5xx classification; dead-letter (`dead_lettered_at`) + operator visibility.
   - Stale-token cancellation when a token is already used/expired/superseded.
   - Zero PII/tokens in application logs (store only redacted status/error code).
4. **Live Inbox Trial Blocker:** Real Cloud Run → inbox delivery (Q04) requires Yotam/Or to provision either:
   - `RESEND_API_KEY` + verified `EMAIL_FROM` in Secret Manager, OR
   - Google Workspace domain + SMTP Relay / Gmail API authorized sender credentials.
