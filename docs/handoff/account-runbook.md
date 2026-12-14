# Account runbook (operator / Antigravity)

Or's own account (owner link, temporary password, authenticator): see `owner-account.md`. This page covers trainee self-registration and day-to-day account support.

## Opening public registration

Registration is **closed by default**. `/register` explains that it is not open yet and points to WhatsApp. It opens only when every item below is true. The check runs on the server on every request.

| # | Requirement | How | Owner |
|---|---|---|---|
| 1 | Owner and legal approval for customer self-signup (`cicd-release-workflow.md`) | Recorded decision | Or + legal |
| 2 | Approved privacy notice published | Content approval flow (`content_versions`, `privacy_notice`, `approved_at`) | Or / legal |
| 3 | Native Google sender authorized (`gmail.send` OAuth via `scripts/ops/gmail-oauth-setup.mjs` or Workspace SMTP Relay) | Google Cloud OAuth Consent + authorized sender mailbox | Or / Antigravity |
| 4 | `GMAIL_OAUTH_CLIENT_ID`, `GMAIL_OAUTH_CLIENT_SECRET`, `GMAIL_OAUTH_REFRESH_TOKEN`, and `EMAIL_FROM` on Cloud Run `or-system` (Resend remains inactive fallback only) | Secret Manager + `gcloud run services update --update-secrets / --update-env-vars` | Antigravity |
| 5 | Exactly one active owner grant | `select count(*) from or_private.owner_grants where revoked_at is null` = 1 | Antigravity |
| 6 | `PUBLIC_REGISTRATION=on` on Cloud Run `or-system` | `gcloud run services update or-system --project=or-review-client --region=us-central1 --update-env-vars=PUBLIC_REGISTRATION=on` | Antigravity, after 1–5 |

To close registration again: `--remove-env-vars=PUBLIC_REGISTRATION`. Pending links stop working while it is closed. Accounts that were already created are not affected.

Smoke test after opening: register a synthetic address you control. Check that the email arrives, the link leads to `/onboarding`, and `/app` shows "השירות עוד לא הופעל". Then delete the synthetic account through the normal account-deletion process. Never use Or's address or a real trainee's address.

## Support cases

| Case | What to do |
|---|---|
| "I didn't get the email" | The user requests a new link on `/register/check`. The earlier link stops working. Check spam. Limit: 5 requests per address per 24 h |
| "The link expired" | Same as above. Links last 24 h and work once |
| Trainee registered but has no service | Expected. Or picks a package in the trainee's profile (membership tab). Access opens immediately |
| Trainee lost their authenticator | The trainee can disconnect it from "החשבון שלי" if still signed in. Otherwise: password reset, then Or/operator support. The operator never sees or sets trainee passwords |
| Forgotten password | `/reset` (neutral answer, 20-minute single-use link) |
| Email change | "החשבון שלי" → change address → confirm from the new mailbox |

## What never happens

- No account is created before the email is verified.
- No self-registered account is a coach or owner.
- Registration grants no package or paid service.
- The operator never generates, resets or reads trainee or owner passwords as part of testing. Tests use synthetic accounts in isolated databases only.
