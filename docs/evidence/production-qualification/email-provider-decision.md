# Transactional Email Infrastructure Decision & Outbox Review (`Q04`)

- **Date:** 2026-12-14
- **GCP Project:** `or-review-client`
- **Cloud Run Service:** `or-system` (`us-central1`)
- **Final Provider Decision:** **Resend** (`EMAIL_PROVIDER=resend`), owned by Or's future Resend account.
- **Explicit Constraints:**
  - Do **not** use Gemini API, LLMs, or AI credits for email delivery.
  - Do **not** develop or depend on Gmail API, Google Application Integration, or Firebase email.
  - Do **not** purchase a domain, open a paid Resend account, or reuse another project's API key/sender identity.

## 1. Acceptance Status Breakdown

| Sub-Gate | Status | Evidence |
|---|---|---|
| `EMAIL_INTEGRATION_READY` | **PASS** | `src/server/email.ts` (`EMAIL_PROVIDER=resend` fail-closed), `src/server/resend-webhook.ts` + `/api/v1/webhooks/resend`, migration `20261214020000_email_outbox_delivery_and_webhooks.sql`, Hebrew RTL HTML + plain-text templates, `tests/email.test.ts` (6/6 PASS). |
| `EMAIL_TEST_TRANSPORT_VERIFIED` | **PASS** | Controlled loopback transport (`EMAIL_API_URL_LOOPBACK` restricted strictly to `127.0.0.1`), `tests/integration/self-registration.mjs` + `tests/integration/resend-webhook.mjs` verified end-to-end in CI. |
| `RESEND_ACCOUNT_CONNECTED` | **DEFERRED_CLIENT_ACCOUNT** | Waiting for Or to open her Resend account and grant Member/Admin access per [`docs/handoff/resend-activation.md`](../../handoff/resend-activation.md). |
| `LIVE_EMAIL_DELIVERY_VERIFIED` | **BLOCKED_CLIENT_ACCOUNT** | Live inbox delivery, DNS verification, and live webhook receipt require Or's Resend account (`Q04` remains partial until executed). |

## 2. Architecture & Outbox Hardening

1. **Provider Selection & Fail-Closed (`src/server/email.ts`):**
   - `EMAIL_PROVIDER=resend` (default) requires `RESEND_API_KEY`, `EMAIL_FROM`, and `NEXT_PUBLIC_APP_URL`. If any is missing, `resolveEmailTransport()` returns `null` (never falls back silently).
   - `EMAIL_PROVIDER=disabled` forces mail off in production until activated.
   - `EMAIL_PROVIDER=test_loopback` works only when `EMAIL_API_URL_LOOPBACK` points to `127.0.0.1` (cannot redirect real mail).
2. **Outbox & Delivery Lifecycle (`auth.email_outbox`):**
   - Atomic claims via `auth.claim_email_outbox` (`FOR UPDATE SKIP LOCKED`, 5-minute lease).
   - Fencing updates (`where id = $1 and locked_until is not null`).
   - Distinct states: `queued` → `accepted` (on Resend 2xx) → `delivered` / `bounced` / `failed` / `complained` (via signed webhook) or `cancelled` (expired/used auth token).
   - Resend `Idempotency-Key` header (<= 256 chars) + `429 Retry-After` + bounded exponential backoff + dead-letter recovery.
3. **Webhook Verification (`/api/v1/webhooks/resend`):**
   - Fail-closed `503` when `RESEND_WEBHOOK_SECRET` is unset.
   - Svix HMAC-SHA256 signature verification (`svix-id`, `svix-timestamp`, `svix-signature`, ±300s window, `timingSafeEqual`).
   - Replay protection (`auth.email_webhook_events` primary key on `svix_id`) and out-of-order timestamp/terminal-state protection.
