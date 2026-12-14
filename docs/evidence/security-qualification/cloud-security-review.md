# Cloud Security Review (WP-S2)

**Status: UNVERIFIED (live).** The assessment environment has no Google Cloud credentials, and acquiring them would require an IAM change that is out of scope. This document is a *repository-based* review of what the code and workflows assume; every live claim below must be confirmed read-only by an authorised operator.

## Repository-derived configuration

| Area | Source | Observation | Live check needed (read-only) |
|---|---|---|---|
| Deploy identity | `deploy.yml` | WIF via `GCP_DEPLOYER_SA`; candidate revision deployed `--no-traffic`, promoted after checks | `gcloud iam service-accounts get-iam-policy`; WIF provider attribute condition restricted to this repository and `main` |
| DB admin URL | `deploy.yml` | `OR_SYSTEM_ADMIN_URL` read on the runner for migrations | confirm it is a GitHub *environment* secret with required reviewers, or move migrations to a Cloud Build/Cloud Run job |
| Runtime DB role | `db/bootstrap.sql` | `or_runtime` NOSUPERUSER, NOBYPASSRLS, NOINHERIT | `\du` on Cloud SQL; confirm the app's secret uses `or_runtime` |
| Cloud SQL | `INFRASTRUCTURE.md`, runbook | PG15, backups 7, PITR 7 days | public IP / authorised networks, `require_ssl`, IAM DB auth, deletion protection |
| GCS | `src/server/gcs.ts` | private objects, V2 signed URLs 60 s, metadata-server token | uniform bucket-level access, public access prevention enforced, no `allUsers` bindings, retention on medical bucket |
| Cloud Run | `deploy.yml` | single service | ingress setting, `--no-allow-unauthenticated` not applicable (public app) — confirm max instances, concurrency, CPU always-allocated off |
| Scheduler | jobs route | bearer `CRON_SECRET` | scheduler job uses HTTPS and secret from Secret Manager |
| Secrets | `docs/security/env-inventory.md` | Secret Manager | secret accessor bindings limited to runtime SA; rotation dates |
| Logging | n/a | | audit logs (Data Access for Cloud SQL/GCS), log-based alerts for 401/403/429 spikes |

## Findings that touch cloud posture

- MOM-SEC-004 (release authorization) and MOM-SEC-005 (action pinning, fixed) are the controls protecting the deploy identity.
- MOM-SEC-011: `clientAddress` assumes Cloud Run's front end is the only proxy; revisit if an external load balancer or Cloud Armor is introduced.

## Production health (non-invasive)

Only `GET /api/v1/health` was considered acceptable for production; no other request was sent to production in WP-S2.
