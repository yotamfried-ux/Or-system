# Backend V1 verification

| Requirements | Implementation | Checks |
|---|---|---|
| N03 | Reviewed Engineering OS and prior-project patterns, verified pinned tools locally | [Reuse and tooling evidence](reuse-and-tooling.md) |
| N04 and identity | Auth profile, scoped invitation, role and relationship RLS, private API roles and live sessions | `00_identity.sql` and authenticated REST integration |
| R02–R09, R30 | Onboarding revisions, versioned consent, declaration and clearance, plan policies, renewals and ledger | `10_membership.sql` |
| R10–R17, R27, N05 | Exercise catalog, published programs, workout calendar and group rosters, prior performance, versioned offline receipts | `30_training.sql`, `50_group_sessions.sql` |
| R18–R21 | Progress observations, monthly media, protein and reviewed optional menu configuration | `20_progress.sql` and Storage integration |
| R22–R29 | Check-in scheduling and submissions, pain/recovery alerts, chat mentions, coach summary and in-app events | `40_engagement.sql` and scheduler integration |
| N06, N07 | Empty environment template, secret scan, redacted operational heartbeat, recovery guidance | Dependency and secret scans, synthetic restore exercise |
| R01, R14, R16, N01, N02, N08 | API returns the underlying workout structure, rest durations, real states and timestamps | UI, device/accessibility and client behavior verification are subject to the design gate |

The owner chose local infrastructure for this stage. Hosted projects and release are pending. Medical content and professional disclosure/restriction rules, legal terms and calendars, nutrition content, provider delivery, and retention policies require approved inputs. The backend models their configuration and disables unapproved behavior. Follow [local operations](operations.md) for setup and [API contracts](api-contracts.md) for integration.

## Executed evidence

- Applied all six PostgreSQL migrations on PostgreSQL 17.12 with the vendor Auth and Storage schemas. All 265 pgTAP assertions passed across identity (12), memberships (57), progress/media (70), training (62), engagement (36), and group sessions (28). The fixture-only media deletion in pgTAP rolls back. The HTTP suite exercises physical deletion through the vendor API.
- The HTTP suite passed its six scenarios against Supabase Auth v2.198.0, PostgREST 16.6, Storage v1.98.8 and a production-mode Next.js server. The scenarios cover registration and recovery tokens, unauthorized reads and operations, concurrent workout sync, private upload and a signed fetch, approved deletion and scheduled jobs, and session revocation.
- The default Supabase Docker images exceeded the development host's storage quota. The vendor services were run separately on loopback for the evidence above. The repository CI is configured for a standard Docker-backed Supabase stack.
- Created an AES-256-encrypted local archive for the synthetic database and file store, restored into a new PostgreSQL database and directory, matched table row counts and a Storage object checksum, then reran all 12 identity assertions on the restored database. No production restore or recovery timing target has been established.
- Type checking, the production build, four Vitest assertions, and the npm dependency audit passed locally. Gitleaks uses a pinned, checksum-verified release in GitHub Actions.

## V4 handoff — 2026-12-01
Source snapshot: `feat/v1-backend` at `01b5291530bf9d1cb3a7d8b5f2346b631a27eedc`. Historical executed evidence above remains unchanged. No new backend tests were run for this design handoff.

## Baseline re-run — 2026-12-01 (cloud development container)
Source: `feat/v1-backend` at `517cc0cb90cd7532147ad8d67acba4138af3799b`, Node 24.23.0, Docker 29.9.3, Supabase CLI 3.4.0 (Docker-backed stack, PostgreSQL 17.12).
- PROVEN: `npm ci`, `npm audit --audit-level=high` (0 vulnerabilities), `npm test` (4/4), `npm run typecheck`, `npm run build`.
- PROVEN: `npm run test:db` — 6 files, 265/265 pgTAP assertions PASS.
- PROVEN: `npm run test:integration` — 6 scenarios in 1 suite PASS (the node runner reports 7 including the suite wrapper; Auth, relationship isolation, concurrent sync, Storage signing, cron token, session revocation).
- FAILED then FIXED: CI `backend` job failed at the Gitleaks step (3 findings, all `generic-api-key` on public Figma `fileKey` values in `docs/design/*.json`). Added `.gitleaks.toml` that extends the default rules and allowlists only a `"fileKey"` line inside `docs/design/*.json`. Local Gitleaks 8.30.1 over all history: no leaks; negative control (an API-key-shaped value in the same kind of file) is still detected.
- Note: `scripts/local-db.mjs` hid the CLI output; on a cold host the first run failed while images were still pulling. A direct `supabase start` succeeded.
