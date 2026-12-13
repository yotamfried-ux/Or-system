# Google-Native Email Infrastructure Decision & Outbox Review (Q04)

- **Date:** 2026-12-13
- **GCP Project:** `or-review-client`
- **Cloud Run Service:** `or-system` (`us-central1`, SA `127461815212-compute@developer.gserviceaccount.com`)
- **Explicit Constraint:** Do **not** use Gemini API, LLMs, or AI credits for authentication or transactional email delivery. Prefer Google-native infrastructure; retain Resend only as a last-resort fallback if Google-native options are unsuitable and owner approves.

## 1. Environment & Eligibility Findings (Verified Live)
- `gcloud organizations list` → **0 items** (no Google Workspace organization attached to `or-review-client`).
- Enabled APIs: `firebase.googleapis.com` and `identitytoolkit.googleapis.com` are enabled; `gmail.googleapis.com` is currently **not** enabled (can be enabled at **$0.00** cost).
- Custom domain: **none** configured (runs on `or-system-127461815212.us-central1.run.app`).
- Secret Manager: **no** Gmail OAuth tokens, **no** SMTP credentials, **no** `RESEND_API_KEY`, and **no** `EMAIL_FROM` currently provisioned.
- Cross-project check (`gcloud projects list`): `tori-appointments-d2r` / `d2r-management` belong to separate business identities (`turim.d2ryf.com`); not mixed with Momentus.

## 2. Native Google Services Evaluation

| Service | Capabilities & Hebrew Support | Eligibility in `or-review-client` | Cost & Quotas | Suitability & Architectural Fit |
|---|---|---|---|---|
| **1. Gmail API (`gmail.send` minimum scope)** | Sends arbitrary RFC 2822 UTF-8 MIME (full Hebrew subject/body) for all 7 auth flows (verification, resend, invite, activation, reset, email change, security notices). | `gmail.googleapis.com` activation is **$0.00**. Requires an authorized Google sender account + OAuth 2.0 client (`client_id`, `client_secret`, `refresh_token`) in Secret Manager. | **$0.00/mo** on dedicated Google account (500 msgs/day) or ~$6–$7/user/mo on Workspace (2,000/day, 6,000 quota units/min). | **RECOMMENDED GOOGLE-NATIVE OPTION.** Per `developers.google.com/workspace/gmail/api/auth/scopes`, `gmail.send` is **Sensitive** (NOT Restricted), so annual CASA assessment is **not** mandatory. In `External` OAuth Testing mode, refresh tokens expire every 7 days; moving OAuth to `In Production` (standard Google OAuth verification) removes the 7-day expiry. Preserves Cloud SQL `auth.*` completely. |
| **2. Google Workspace SMTP Relay (`smtp-relay.gmail.com`)** | Sends arbitrary Hebrew transactional emails via TLS Port 587 STARTTLS / Port 465 SSL. | **Blocked without Workspace:** requires paid Workspace seat + verified custom domain + DKIM/SPF/DMARC. | ~$6–$7/user/mo Workspace Starter; up to 10,000 recipients/day (500 on trial). | **VIABLE_IF_WORKSPACE_PROVISIONED.** Cloud Run blocks Port 25; Port 587 STARTTLS + SMTP AUTH works without VPC/NAT. Supported natively by `sendSmtp()` in `src/server/email.ts`. |
| **3. Google Cloud Identity Platform** | Managed auth, email verification, password reset (Hebrew templates supported). | `identitytoolkit.googleapis.com` enabled. | 50,000 MAU free tier. Default sender `noreply@<project>.firebaseapp.com` unless custom SMTP configured. | **NOT RECOMMENDED FOR DROP-IN MAIL.** Replacing Cloud SQL `auth.*` (`scrypt`, `or_session`, `auth.totp_factors`, RLS `app.user_id`) solely for email breaks Session A/B auth, cannot send custom trainee invites/email-change notices without Trigger Email + external SMTP, and requires migrating `scrypt` users via `importUsers`. |
| **4. Firebase Authentication** | Same underlying Identity Platform engine (`firebase.googleapis.com` enabled). | Same as Identity Platform. | 50,000 MAU free tier. | **NOT RECOMMENDED.** Same migration risk and inability to send general app transactional emails without external SMTP. |
| **5. Resend (Fallback Only)** | HTTPS API (`443`), `Idempotency-Key` header, custom Hebrew templates. | Requires `RESEND_API_KEY` + verified domain. | Free tier: 3,000/mo, 100/day. | **FALLBACK ONLY** if owner declines Google-native Gmail API / Workspace SMTP and approves external vendor (`O10`). |

## 3. Implemented Google-First Architecture (`src/server/email.ts` + `auth.email_outbox`)
`resolveEmailTransport()` prioritizes transports in strict Google-first order:
1. **`gmail_api`** (`GMAIL_OAUTH_CLIENT_ID`, `GMAIL_OAUTH_CLIENT_SECRET`, `GMAIL_OAUTH_REFRESH_TOKEN`, `EMAIL_FROM`) — exchanges refresh token via `oauth2.googleapis.com/token` and sends UTF-8 base64url MIME via `gmail.googleapis.com/gmail/v1/users/me/messages/send` (`gmail.send` scope).
2. **`smtp`** (`EMAIL_SMTP_HOST`, `EMAIL_SMTP_PORT`, `EMAIL_SMTP_USER`, `EMAIL_SMTP_PASS`, `EMAIL_FROM`) — Port 587 STARTTLS / Port 465 TLS for Workspace SMTP Relay.
3. **`resend`** (`RESEND_API_KEY`, `EMAIL_FROM`) — fallback only.
4. **Fail-closed (`null`)** when unconfigured.

## 4. Transactional Outbox Review (`auth.email_outbox`)
- **Transactional consistency & idempotency:** `on conflict (idempotency_key) do nothing`.
- **Atomic claim & crash recovery:** `auth.claim_email_outbox(p_limit)` uses `FOR UPDATE SKIP LOCKED` with a 5-minute `locked_until` lease. Crashed workers' rows are automatically reclaimed after 5 minutes up to `max_attempts = 5`.
- **SMTP/Gmail duplicate-delivery risk:** Neither Gmail API `messages.send` nor SMTP has a server-side `Idempotency-Key` header; if a worker crashes *after* provider `200/250 OK` and *before* DB commit, lease recovery will re-send (at-least-once semantics).
- **Failure classification:** `401/403` / `OAUTH_*` → `config` (alerts operator); `429/408/5xx`/timeout → `transient` (bounded exponential backoff + jitter); `400/422` → `permanent` (immediate `dead_letter`).
- **Stale-token cancellation & retention:** `isStaleToken` cancels outbox items whose `password_reset_tokens` or `email_changes` row is already `used_at is not null` or expired. Logs redact all recipient emails and tokens.
- **Accepted vs Delivered:** `sent_at` + `provider_message_id` reflects **provider acceptance**, not guaranteed inbox placement.

## 5. Remaining Blocker for Live Cloud Run → Inbox Trial (`Q04`)
Enable `gmail.googleapis.com` ($0.00) and provision an authorized Google sender OAuth refresh token (`GMAIL_OAUTH_CLIENT_ID`, `GMAIL_OAUTH_CLIENT_SECRET`, `GMAIL_OAUTH_REFRESH_TOKEN`, `EMAIL_FROM`) — OR Workspace SMTP credentials — in Secret Manager to run the live Cloud Run → test mailbox verification.
