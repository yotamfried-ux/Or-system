# Runbook: Mail & Transactional Auth Emails (`Q04`)

## Architecture
- **Transport (`src/server/email.ts`):** Provider-neutral `EmailTransport`:
  - `resend`: active when `RESEND_API_KEY`, `EMAIL_FROM`, and `NEXT_PUBLIC_APP_URL` are set.
  - `smtp`: active when `EMAIL_SMTP_HOST`, `EMAIL_SMTP_PORT` (587 STARTTLS or 465 TLS), `EMAIL_SMTP_USER`, `EMAIL_SMTP_PASS`, `EMAIL_FROM`, and `NEXT_PUBLIC_APP_URL` are set.
  - Fails closed (`emailConfigured() === false`) if no provider is configured.
- **Outbox (`auth.email_outbox`):** PostgreSQL 15 transactional outbox claimed via `auth.claim_email_outbox(p_limit)` (`FOR UPDATE SKIP LOCKED`, 5-minute lease).

## Diagnostics (No PII/Tokens in Logs)
Check queue status without exposing recipient addresses or tokens:
```sql
select kind, status, last_error_class, last_error_code, count(*)
from auth.email_outbox
where created_at > now() - interval '24 hours'
group by 1, 2, 3, 4
order by 5 desc;
```

## Dead-Letter Recovery
1. Verify Secret Manager credentials (`RESEND_API_KEY` or `EMAIL_SMTP_*`) and sender domain SPF/DKIM/DMARC.
2. Requeue transient/config dead-letters after fixing the underlying cause:
```sql
update auth.email_outbox
set status = 'queued', attempts = 0, dead_lettered_at = null, next_attempt_at = now()
where status = 'dead_letter' and last_error_class in ('transient', 'config');
```
3. Trigger `/api/internal/jobs` (`job=email_delivery`) with `Authorization: Bearer $CRON_SECRET`.
