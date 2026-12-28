# Runbook: Incident Response & Disaster Recovery (`Q15, Q16`)

## Backup Configuration (Verified Live 2026-12-13)
- **Instance:** `or-review-pg` (`POSTGRES_15`, `us-central1-c`, `db-f1-micro`)
- **Automated Backups:** `enabled: true`, `retainedBackups: 7`, `startTime: 02:00` UTC
- **PITR:** enabled, seven days of logs (read live 2026-12-22, confirmed 2026-12-27 run 52132788387). Deletion protection is on.
- **Last restore drill (2026-12-27, run 52133130653):** Cloned `or-review-pg` to `or-drill-52133130653-1` at restore point `2026-12-27T15:52:17Z`. The clone became ready after **1,095 seconds** (~18m 15s). Comparison result: `113 tables matched exactly, 0 changed during the reading`. Cleanup failed in the script because the clone kept `deletionProtectionEnabled=true` / HTTP 409 busy; the clone was manually patched and deleted, leaving only `or-review-pg`. Temporary `roles/cloudsql.admin` on `or-cd-deployer` was removed. `scripts/ops/restore-drill.sh` was updated to retry disabling deletion protection and deleting. See [open cloud gaps](open-cloud-gaps.md).
- **GCS Buckets:** `GCS_PROGRESS_BUCKET`, `GCS_TECHNIQUE_BUCKET`, `GCS_MEDICAL_BUCKET`, `GCS_SITE_BUCKET`, `GCS_PROFESSIONAL_BUCKET`

## Golden Rule: NEVER Restore Over Production
1. Always restore Cloud SQL backups/PITR to a **new isolated instance** (`or-review-pg-restore-YYYYMMDD`) using `gcloud sql backups restore` or `gcloud sql instances clone`.
2. Verify row counts, migration state, ACL/RLS, and GCS object checksums on the isolated instance.
3. Measure actual RPO and RTO and record in `docs/evidence/production-qualification/`.

## Security / Privacy Incident Escalation (`L20`)
1. **Contain:** Revoke compromised sessions (`auth.sessions.revoked_at = now()`), rotate compromised secrets in Secret Manager, void open tokens (`owner-account.yml` action `void`).
2. **Assess:** Determine if sensitive health data (`health_declarations`, `pain_reports`, `checkins`) or private media (`GCS_*_BUCKET`) was exposed.
3. **Notify:** Follow Israeli Privacy Protection Regulations (Data Security), 5777-2017 escalation with counsel.
