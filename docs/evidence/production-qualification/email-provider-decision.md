# Email Provider Feasibility, Outbox Review & Architecture Decision (Q04)

- **Date:** 2026-12-13
- **GCP Project:** `or-review-client`
- **Cloud Run Service:** `or-system` (`us-central1`, SA `127461815212-compute@developer.gserviceaccount.com`)

## 1. Environment & Eligibility Findings (Verified Live)
- `gcloud organizations list` → **0 items** (no Google Workspace organization is attached to `or-review-client`).
- Enabled APIs: `firebase.googleapis.com` and `identitytoolkit.googleapis.com` are enabled; `gmail.googleapis.com` is **not** enabled.
- Custom domain: **none** configured (service runs on `or-system-127461815212.us-central1.run.app`).
- Secret Manager: **no** `RESEND_API_KEY`, **no** `EMAIL_FROM`, **no** SMTP credentials, **no** Gmail OAuth tokens provisioned.
- Cross-project check (`gcloud projects list`): other projects (`tori-appointments-d2r`, `d2r-management`, etc.) belong to separate business identities (`turim.d2ryf.com`); reusing Tori's sender identity is explicitly disallowed to prevent mixing business identities.

## 2. Detailed Provider Comparison (Google-First Evaluation)

| Option | Eligibility & Authorization | Quotas & Cost | Production Suitability & Limitations | Verdict |
|---|---|---|---|---|
| **1. Google Workspace SMTP Relay (`smtp-relay.gmail.com`)** | Requires paid Google Workspace seat + verified custom domain + DKIM/SPF/DMARC. | Up to 10,000 recipients/day (500 on trial). Workspace Starter ~$6–$7/user/month + domain cost. | Cloud Run blocks TCP Port 25; requires Port 587 STARTTLS + SMTP AUTH (App Password) or Serverless VPC Access + Cloud NAT static IP (extra cost). | **VIABLE_IF_WORKSPACE_PROVISIONED** |
| **2. Gmail API OAuth (`users.messages.send`, no Workspace Org)** | Technically possible via GCP OAuth Consent Screen (`External`) + `gmail.googleapis.com` + authorized Gmail mailbox. | 500/day (`@gmail.com`) or 2,000/day (Workspace); 6,000 quota units/min. | **Critical blockers for External (non-Workspace) OAuth:** (a) in **Testing** mode, refresh tokens **expire every 7 days** (unattended Cloud Run breaks weekly); (b) publishing **In Production** with restricted scope `gmail.send` requires **Google App Verification + annual CASA Tier 2 security assessment** ($500–$15,000+); (c) `@gmail.com` lacks custom-domain DKIM/DMARC brand alignment and mixes personal mailbox with commercial service. | **UNSUITABLE_WITHOUT_WORKSPACE** |
| **3. Google Identity Platform / Firebase Auth** | API enabled (`identitytoolkit.googleapis.com`). | 50,000 MAU free tier. | Not a generic transactional mail API. Replacing Cloud SQL `auth.*` (`scrypt`, `or_session`, `auth.totp_factors`, RLS `app.user_id`) solely for email delivery breaks Session A/B auth and risks existing credentials. | **REJECTED** |
| **4. Provider-Neutral Transport + Resend (Fallback / Recommended)** | `src/server/email.ts` supports Resend HTTPS (`443`) + TLS SMTP (`587`/`465`). | Resend free tier: 3,000 emails/month, 100/day (requires verified domain for external recipients, or `onboarding@resend.dev` to account owner only). | Zero VPC/Port-25 issues, native `Idempotency-Key` header, no 7-day OAuth expiry, no CASA assessment. Requires `RESEND_API_KEY` + verified `EMAIL_FROM` in Secret Manager. | **QUALIFIED_ARCHITECTURE** |

## 3. Transactional Outbox Review (`auth.email_outbox` + `src/server/email.ts`)
1. **Transactional consistency:** Enqueueing occurs inside `auth.email_outbox` (`on conflict (idempotency_key) do nothing`). Callers should enqueue in the same transaction or immediately after token creation; `deliverPendingAuthEmails` also backfills un-enqueued `password_reset_tokens` idempotently.
2. **Atomic claiming & lease ownership:** `auth.claim_email_outbox(p_limit)` uses `FOR UPDATE SKIP LOCKED`, increments `attempts`, sets `status = 'sending'`, and sets a 5-minute `locked_until` lease.
3. **Worker crashes & stale workers:** If a Cloud Run worker crashes mid-send, `locked_until` expires after 5 minutes and `claim_email_outbox` reclaims the row (`status = 'sending' and locked_until <= now()`) up to `max_attempts = 5`.
4. **Provider-specific idempotency & SMTP duplicate-delivery risk:** Resend receives `Idempotency-Key: <idempotency_key>` (deduplicates retries within Resend's window). **SMTP (`sendSmtp`) has no protocol-level idempotency key:** if a worker crashes *after* SMTP `250 OK` on `DATA` and *before* the DB `sent` commit, the 5-minute lease recovery will re-deliver the email (at-least-once semantics, explicitly documented).
5. **Failure classification & dead-letter recovery:** HTTP 429/408/5xx and network/TLS timeouts → `transient` (exponential backoff `min(3600s, 30s * 2^(attempts-1)) + jitter`); HTTP 401/403 / SMTP 535 → `config`; HTTP 400/422 / SMTP 5xx → `permanent` (immediate `dead_letter`, no wasted retries).
6. **Token expiration & stale cancellation:** Before calling `transport.send`, `isStaleToken` checks if the underlying `password_reset_tokens` or `email_changes` row is already `used_at is not null` or `expires_at <= now()` and marks the outbox row `cancelled` without sending.
7. **Accepted vs Delivered status:** `sent_at` + `provider_message_id` records **provider acceptance** (`HTTP 200`/`SMTP 250`), NOT guaranteed final inbox placement; real inbox verification requires webhook or live mailbox receipt check.
8. **Sensitive token storage & retention:** `body_text` contains the one-time signed link until delivered; logs never print `recipient_email`, `body_text`, or tokens (only `last_error_code` and `last_error_class`). Retention/purge of sent `email_outbox` rows is governed by `O08` retention policy.

## 4. Live Inbox Trial Blocker
Real Cloud Run → inbox delivery (`Q04`) remains `BLOCKED_CREDENTIALS` until Yotam/Or provisions either:
- `RESEND_API_KEY` + verified `EMAIL_FROM` in Secret Manager, OR
- Google Workspace custom domain + SMTP Relay (`EMAIL_SMTP_*`) credentials.
