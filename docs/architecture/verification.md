# Verification Evidence

> **Current Hosting (2026-12-11):** Staging is verified on Google Cloud Run (`https://or-review-staging-dtghxha5oq-uc.a.run.app`, HTTP 200) with Cloud SQL PostgreSQL 15 (`or-review-pg` / `or_review_db`, 48 tables). Historical local Docker Supabase B/E/A-series records below are preserved for audit traceability; do NOT initialize hosted Supabase.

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

## B-series backend — 2026-12-01 (branch `claude/great-johnson-p2etui` @ f03453e, local Docker Supabase)
| Requirement | Implementation | Evidence (executed) | Status |
|---|---|---|---|
| ADR 0001 owner capability | `20261201000000_owner.sql` | `60_owner.sql` 19 assertions; mutation (JWT-only aal) fails suite; integration: real TOTP step-up, revocation immediate | PROVEN (local) |
| B05 plans/prices | `20261201000100_plans_payments.sql` | `70_plans_payments.sql` | PROVEN (local) |
| B09 manual ledger | same | `70_plans_payments.sql` (step-up, idempotency, duplicate receipt, refund ≤ received, reversal-only corrections) | PROVEN (local); provider/tax documents NOT IMPLEMENTED by design (O14) |
| B01–B04 settings, booking policy, restrictions | `20261201000200_business_settings.sql` | `80_business_settings.sql` 60 assertions | PROVEN (local) for implemented rules; see gaps |
| B06–B08 dashboards/reports | `20261201000300_reports_exports.sql` | `90_reports_exports.sql` | PROVEN (local, synthetic fixtures) |
| B11/B12 customers | same | `90_reports_exports.sql` | PROVEN (local) |
| B13–B15 XLSX exports | same + `src/server/{xlsx,exports}.ts`, `/api/v1/exports/**` | vitest 10 (openpyxl readback), integration `owner-exports.mjs` 4 scenarios; third independent review round applied | PROVEN (local) |

Totals at this revision: pgTAP 452/452, vitest 10/10, integration 12/12 (2 suites), `npm audit` 0, Gitleaks history clean. Two independent review rounds (separate agent) on owner/ledger and settings; all important findings fixed and re-tested. Hosted environments: NOT TESTED (owner chose local stage).

### Open gaps and decisions (not invented)
- Existing hard-coded examples remain active: 24h personal reschedule notice (`require_reschedule_notice`) and 10/14 business-day cancellation notice in membership summary. They coexist with owner-published booking policy. O03 decision needed: keep, replace by policy, or remove.
- Not implemented pending definition: operating hours/availability windows for booking (only stored in `membership_policies.operating_hours`), automatic no-show policy, minimum interval between bookings, coach double-booking prevention (calendar rows mix self-guided online workouts and in-person sessions; needs owner definition of which modes occupy the coach).
- Contact columns (email/phone) are not exportable until a purpose-specific selection is approved (B13 "if approved").
- Who receives the owner grant (ADR 0001).
- Hosted Supabase must enable TOTP MFA to match local config.
- Third review (reports/exports) applied: exact tier filter for sessions; tier-change replacements excluded from new/returning/sold (reported as `tier_changes`); ledger reversals are time-aware so closed periods are reproducible; receivables split into active (expected) and ended; balances after a renewal or tier change are reported as **unknown** (no renewal price or payment-transfer policy exists — owner decision needed, O03/O14); export audit carries kind, filter keys, columns, row count and outcome without values; search text scrubbed from finished jobs; DB-side 20 000-row cap; per-owner serialization of export requests. pgTAP 468/468.
- Still open from that review: no test for session tier filter with real calendar rows, DST-boundary report fixtures, concurrent download claims at HTTP level, sort modes other than name, B11 "invited" listed only as a count (invitations hold no name by design).

## E-series and A-series — 2026-12-01 (local)
| Requirement | Implementation | Evidence | Status |
|---|---|---|---|
| E01 data inventory | `docs/legal/data-inventory.md` (Haiku-drafted) | `npm run check:inventory` in CI: every table/RPC mapped | PROVEN (structural); legal classification by counsel pending |
| E02/E03/E10 notices, consent, marketing gate | `20261201000400_legal_consent.sql` | `a0_legal_consent.sql` 26 | PROVEN (local); no approved legal text exists (O01/O07/O12) |
| E04/E05/E06 rights, retention, audited reads | `20261201000500_rights_retention.sql` | `b0_rights_retention.sql` 30 | PROVEN (local); SLA and retention periods pending O07/O08; subject-access file delivery NOT IMPLEMENTED (owner fulfils manually) |
| E07/E08/E09 statutory, medical, minors | `20261201000600_policy_gates.sql` | `c0_policy_gates.sql` 16 | PROVEN (local) with synthetic policies; all real policies inactive (O02–O04) |
| A01–A04, A06, A07, A09, B10 | `20261201000700_product_intelligence.sql`, `src/server/eos-export.ts` | `d0_product_intelligence.sql` 18, `tests/eos-export.test.ts`, integration against verbatim EOS reference receiver (201 accepted, no resend) | PROVEN (synthetic local); live export BLOCKED on O17 and a deployed receiver; A05/A08/A10 need frontend/human studies |

Fourth independent review (E-series) applied: gates on chat, pain, clearance, nutrition, protein; audit evidence excluded from retention; legal-hold release path; owner cannot decide own request; queue needs step-up; conservative minor age; guardian record via relationship coach; DB-computed content hash; consent re-grant lifts only withdrawal suppressions; tamper-proof customer-detail audit. Open: coach-entered data is not gated by subject notices (decision for O07); owner notification when requester has no relationship to an owner; `physician_limit_on` has no writer until the medical policy defines it.
Totals: pgTAP 558/558, vitest 13/13, integration 13/13 (3 suites), inventory gate 72 tables / 112 functions.

Fifth independent review (A-series) applied: scheduled build of the last closed month only while export is enabled and approved (no permanently suppressed windows), owner preview composes without storing, lease-based claim (no double send), attempt cap marks failed, revocation cancels queue and job stays silent (integration-verified: no outbound request after revocation), destination host allowlist with IP-literal refusal and loopback impossible on Vercel, response size cap, task_success as intersection with current opt-in only, withdrawal erases optional events, renewal/churn by original term end, refunds dated in-window, metric ids constrained to registry. Subject-access delivery (E04) implemented. Totals: pgTAP 570/570, vitest 13/13, integration 14/14.
Open from that review: A03 server transactional outbox and A05/A08/A10 (frontend/human-study dependent); credential rotation is an operator procedure (env-inventory), not automated.

## Security and recovery evidence — 2026-12-01 (local)
- SEC04 catalog gate `e0_security_catalog.sql`: RLS on every table; every SECURITY DEFINER function pins `search_path`; anon executes only `published_content_v1`; no client write privilege on any table; no anon table reads; no client reads of `or_private`. PASS.
- SEC05 security headers on every route (CSP `default-src 'none'`, DENY framing, no-referrer, nosniff, HSTS, no `x-powered-by`): integration PASS.
- SEC02: CodeQL (security-extended, JS/TS) workflow added; result pending on the PR. Gitleaks history and `npm audit` PASS.
- SEC08 restore drill: logical dump of the whole local database (auth, storage, public, or_private) → AES-256-CBC/PBKDF2 encrypted archive → decrypted (checksum identical) → `pg_restore --exit-on-error` into an isolated database: success in 3 s; row-count fingerprint identical across all tables in four schemas; on the restored copy `00_identity` 12/12, `60_owner` 19/19, `e0_security_catalog` 6/6. Storage object bytes were covered by the historical drill only; hosted recovery and RPO/RTO targets NOT TESTED.
- `npm run test:db` now resets the local database first so leftover integration data cannot skew pgTAP counts (CI starts fresh).
- [Threat model](../security/threat-model.md) and [backend requirements map](backend-requirements-map.md) added.
- Load smoke (`tests/load/owner-reads.mjs`, local container, 500 synthetic customers with memberships and payments, not CI): `owner_customers_v1` search+page p50 57 ms / p95 168 ms (300 req, conc 20, 288 rps); `membership_dashboard_v1` p50 70 / p95 147 ms; `financial_report_v1` (30 days) p50 128 / p95 282 ms; `business_report_v1` p50 17 / p95 33 ms (conc 10); 0 errors. No performance requirement or usage profile is defined in V1; these numbers are a baseline, not an acceptance claim. Hosted latency NOT TESTED.
