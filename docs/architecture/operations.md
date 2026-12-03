# Local backend operations

Use Node 24, npm, Docker, and PostgreSQL 17 client tools. In a clean checkout run:

```sh
npm ci
npm test
npm run typecheck
npm run build
npm audit --audit-level=high
npm run db:start
npm run test:db
npm run test:integration
```

The tests create synthetic accounts and data in the disposable stack. `npm run db:reset` destroys local data and replays the migrations. The integration runner refuses hosted URLs and passes local connection values directly to the processes. Run the reset only against a disposable development/test stack after saving any state you intend to keep. Configure a separate development environment for manual testing. The runner uses PostgREST, Auth, Storage and a production build of the Next API. Use Mailpit to inspect sign-up/password-recovery mail locally. Supabase CLI Desktop storage requirements depend on the Docker driver; allow sufficient disk for the PostgreSQL and Storage images.

## Provisioning and observability

Development and test infrastructure remain local per owner decision. The public GitHub repository contains source, fixtures and empty configuration. Use a dedicated Vercel and Supabase project for any approved hosted testing and a separate pair for release. Set Auth's allowed recovery and confirmation URLs, email credentials and secret manager in that environment. Enable secure email change, short access token TTL, and appropriate Auth/provider limits. Provision coaches using an operator SQL session after verified Auth registration. Treat any role/billing/policy changes as operations and record the responsible approver. Vercel automatic Git deployment is disabled by configuration.

For unattended local jobs, run the API with its own `.env.local` and start `npm run jobs:local`. The polling process calls only a localhost API, and `npm run jobs:local -- --once` runs one cycle. In an approved test environment, configure a private scheduler to invoke `/api/internal/jobs` periodically with `CRON_SECRET` and alert on non-2xx status or missed runs. Use a schedule consistent with check-in delivery precision, and verify the hosting plan supports it before activation. Liveness reports process reachability. Inspect `or_private.job_runs` as operator for the last attempt and last success of all three tasks. Inspect `or_private.audit_events` for redacted identifiers and action keys. Use structured status codes and job names in logs. Keep answers, health details, chat, credentials and signed URLs excluded. Schedule browser/client follow-up separately after design approval.

Coach, trainee and background permissions are separated by database grants and RLS. Test storage and Auth independently of the API host. Record the exact deployment SHA, migrations, environment and evidence. Review business calendars, membership terms, medical disclosures, menu content, notification rules and retention with the authorized owner and specialists before enabling them.

## Backup, restore and handover

Use encrypted backups under the target owner, with a policy-approved scope, expiry and restore access. Take a database logical/physical backup through Supabase and export private object binaries with object names and checksums through the Storage API. PostgreSQL object metadata and file bytes have distinct backup lifecycles. Restore the database into an isolated matching PostgreSQL/Supabase version, restore Storage objects using a controlled operator procedure, and validate both authorization and contents before cutover. Reissue tokens, rotate secrets and keep production routing separate during the drill.

For a synthetic local SQL drill, create an isolated target database on PostgreSQL 17, restore a custom archive using `pg_restore --exit-on-error`, then compare the seeded record and rerun pgTAP. Use the platform's documented recovery procedure for hosted Auth and managed schemas. To test full recovery, compare every fixture file checksum and repeat the authorized/unauthorized download tests. Record RPO/RTO measurements after a representative exercise. Use versioned forward migrations for corrective production changes.

The owner needs GitHub, Supabase, Vercel, provider and backup access, the encrypted full-value ENV file, and an operator contact. Verify ownership and operational access before rotating developer credentials. The environment inventory lists names and intended access.

## V4 handoff — 2026-12-01
Source snapshot: `feat/v1-backend` at `01b5291530bf9d1cb3a7d8b5f2346b631a27eedc`. Design prototype is not hosted infrastructure. No production or new provider activated in this review.

## Cloud development container (2026-12-01)
The personal environment "Or-system + Engineering-OS" installs Node 24 (`/opt/node24`), an openpyxl venv (`OR_TEST_PYTHON=/opt/xlsx-venv/bin/python`), pinned RTK/Graphify and `npm ci`. Docker's daemon is not started by setup scripts: run `dockerd >/tmp/dockerd.log 2>&1 &` once per container, then `PATH=/opt/node24/bin:$PATH npm run db:start`, `npm run test:db`, `npm run test:integration`. Local TOTP MFA is enabled in `supabase/config.jsonc`; hosted projects must enable TOTP too.
