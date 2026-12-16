# Security Incident Playbooks (WP-S2)

Extends — does not replace — [`docs/runbooks/incident-and-restore.md`](../../runbooks/incident-and-restore.md) (backups, restore-to-isolated-instance rule, privacy escalation). Every step is read-only or reversible unless marked **(change)**; changes go through the owner.

**Status: DOCUMENTED, NOT EXERCISED.** No tabletop or live drill was run in WP-S2 (no cloud credentials). `INCIDENT_RESPONSE_VERIFIED` remains PARTIAL.

## Signals to watch

| Signal | Where | Suggests |
|---|---|---|
| Spike of 401/403 on `/api/v1/media/*/download` | Cloud Run request logs | object-ID enumeration |
| Spike of 429 / `rate_limited` on sign-in or leads | app logs, `auth.or_throttle` | credential stuffing / spam |
| Many `credential_busy` sign-in failures | app logs | CPU exhaustion attempt (MOM-SEC-002 limiter engaged) |
| 401 on `/api/internal/jobs` | request logs | scheduler secret probing |
| Unexpected `deploy.yml` run or new Cloud Run revision | GitHub Actions, Cloud Run revisions | release-path abuse (MOM-SEC-004) |
| New owner grant / step-up from unusual source | audit tables | account takeover |

## Playbooks

1. **Suspected account takeover (any user).** Revoke sessions **(change)**: `update auth.sessions set revoked_at=now() where user_id=$1 and revoked_at is null`; force password reset; review audit rows for the user since last good login; for the owner, also rotate TOTP via the owner workflow and never reset Or's password without Or.
2. **Leaked secret (`SESSION_SECRET`, `CRON_SECRET`, DB URL, signing key).** Rotate in Secret Manager **(change)** and deploy a new revision; `SESSION_SECRET` rotation invalidates all sessions (expected). Then check gitleaks history and Actions logs for the exposure path.
3. **Malicious merge / deploy.** Shift traffic back to the previous Cloud Run revision **(change)** (`gcloud run services update-traffic --to-revisions <prev>=100`); disable `auto-merge.yml` **(change)**; review the merged diff and the WIF audit log.
4. **Private media exposure.** Signed URLs expire after 60 s; identify affected object IDs from logs, withdraw sharing, and follow privacy escalation in the base runbook.
5. **Data exposure through the database.** Snapshot first (restore to an isolated instance per the golden rule), never edit production rows for forensics.

## Evidence to keep (restricted, not in GitHub)

Request logs, Actions run IDs, revision IDs, affected user IDs (pseudonymous), timeline. Do not commit reproduction payloads or personal data to the repository.
