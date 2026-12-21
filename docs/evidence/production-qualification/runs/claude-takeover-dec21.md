# Claude takeover run, 21 December 2026

Private engineering record for branch `claude/vigilant-ramanujan-tlwe0g`. No raw receipts, credentials or customer data. Everything below was executed in one disposable container, against synthetic data on loopback.

## Restoration

| Item | Value |
|---|---|
| Base (main at handoff) | `dbda277dde2c2e9999a056370441aecc4b9582f6` |
| Patch | `candidate.patch`, 462 files, SHA-256 verified against the handoff `SHA256SUMS` |
| Tree after applying | `a9ad3c8ed0bc86814da99cbf2f04633010347cce`, identical to the handoff tree id |
| First local commit | `1257400dd5552a7bf2f59c3935bac1780c9af3e5` |

## Environment and its deviations

Node 24.24.0 (official tarball, checksum verified). PostgreSQL **16.15** from Ubuntu, because PostgreSQL 15 could not be installed here (PGDG and the PostgreSQL source mirror are not reachable, and installing a prebuilt npm package that needs its install script was declined). Consequences, stated plainly:

- `tests/integration/migration-runner.mjs` asserts the server is major version 15 and fails on 16 (`16 !== 15`). Not modified.
- `tests/load/persist.mjs` asserts PostgreSQL 15 and refuses to run. **S0, S1, S2, S3 and the mixed-workload soak were not run in this session.** Earlier results in this folder are historical and are not claimed here.
- Everything else ran on 16 with the project's own scripts (`scripts/verify/cluster.sh`, copied with the binary path changed), `OR_EPHEMERAL=1`, database `or_verify` on 127.0.0.1:5439.

## Results

| Check | Command | Result |
|---|---|---|
| Install | `npm ci` | 134 packages |
| Static | `npm run typecheck`, `npm run lint` | pass, pass |
| Unit | `npm test` | 28 files, 156 tests passed |
| Review tooling | `npm run test:review` | 36 passed |
| Data inventory | `npm run check:inventory` | **failed first** (6 unmapped migration objects), fixed, now 86 tables and 137 public functions |
| Dependencies | `npm audit --audit-level=high` | 0 vulnerabilities |
| Build | `npm run build` | pass |
| SQL | pgTAP, `npm run test:db` | 30 files, 1,090 tests passed |
| Schema types, export purge | `types:db`, `export-purge.mjs` | pass |
| Migration runner | `migration-runner.mjs` | **FAIL on PostgreSQL 16 only** (asserts major 15). Not claimed. |
| Integration | `npm run test:integration` | 35 of 35 passed, no skips |
| axe-wide | `scripts/verify/axe-wide.mjs` | **first run: 1 violation** (target-size, 390 px, `/coach/account`, password error state). After fix: 79 audits, 0 violations, 0 state errors. The handoff's single failure reproduced exactly. |
| Visual set | width sweep, axe audit, colour audit | 32 screenshots; 0 violations; 36 screens, 0 violations |
| Indicator scan | `npm run check:indicators` (build without REVIEW_DEPLOYMENT) | 98 route/viewport combinations, pass |
| Landing publication | `scripts/verify/landing-publication-compare.mjs` | 7 states agree between `landing-expectation.sql`/`landing-smoke.py --expected` and the served HTML; stale, forged and withdrawn mismatches refused |
| Landing publication, browser | `tests/isolated/landing-publication.spec.ts`, desktop and mobile, synthetic storage double | passed on both |
| Full browser suite | `playwright test`, desktop + mobile, 208 tests | **202 passed, 6 failed** (see below) |

## Defects found and fixed

1. **CI `fast-and-build` / `check:inventory`.** First real CI run after the repository became public. Six objects (`or_private.package_renewals`, `or_private.personal_reservations`, `or_private.late_changes`, `pi_confirm_claim_v1`, `pi_record_delivery_v2`, `set_trainee_bonus_v2`) were missing from `docs/legal/data-inventory.md`. Added. CI is now green at `2e9bfa3` (`fast-and-build`, `postgres-and-integration`, `secret-scan`, `ci-summary`). The earlier red state was only the Actions budget block, while the repository was private.
2. **Target-size violation at 390 px** (root cause, not an exclusion). `.acct-toc`, the wrapped account section nav, was `position: sticky; top: 8px` beneath the 79 px sticky top bar, so an 86 px block hid most of the nav and covered the first password toggle (9.9 px clickable). The nav now stays in flow wherever a sticky bar exists or it wraps, and is sticky only in the coach desktop shell; anchors and focus clear the bar (`scroll-margin-top: 96px`, `scroll-padding-top` on shell pages). Regression: `tests/e2e/account-sticky-targets.spec.ts` (coach and trainee, 8 widths). It failed first (trainee 320/390/900, coach 320), then passed.
3. **Stale browser specs.** `signed-accessibility` looked for `.lp` (the V5 landing uses `.v5-lp`); `journeys` U07 created no active membership, which the engagement worker now requires. Both corrected. These were test defects, not product defects.

## Remaining browser failures (2 specs, both projects)

`review.spec.ts` "E/F … use real GCS" needs a real bucket. CI excludes it with `--grep-invert "use real GCS"`; it belongs to `scripts/verify/cloud.sh`. Not run here.

## Not executed (and why)

| Area | Status |
|---|---|
| S0 to S3 sizing, soak, p50/p95/p99, RPO/RTO, fault injection at scale, backup/restore | NOT RUN: PostgreSQL 15 unavailable here |
| Managed PITR and Cloud SQL recovery | NOT RUN: needs the real GCP project and approval |
| Deployment, Cloud Scheduler, Resend, live email | Not authorised, not attempted |
| Real GCS, real Cloud Run revision identity | Not run |
| Manual accessibility (screen readers, devices), legal and professional review | Needs people |
| Sections 9 to 19 individually | Found already implemented in this tree (for example `edit_exercise_v1` with revision; refund and payment idempotency keys). Covered by the browser suite above; **not independently re-audited line by line**. |

## Resume point

Branch `claude/vigilant-ramanujan-tlwe0g`, PR draft `yotamfried-ux/Or-system#72`. First step in a PostgreSQL 15 environment: `bash scripts/verify/cluster.sh schema`, then the S0 persist and mixed runs in `tests/load`.
