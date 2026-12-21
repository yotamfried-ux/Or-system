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

- Everything in the first results table ran on **16** with the project's own scripts (`scripts/verify/cluster.sh`, copied with the binary path changed), `OR_EPHEMERAL=1`, database `or_verify` on 127.0.0.1:5439. `migration-runner.mjs` (asserts major 15) failed there with `16 !== 15`, was not modified, and passes on 15 (see the PostgreSQL 15 section).
- `tests/load/persist.mjs` asserts PostgreSQL 15 and refused to run on 16. S0 was run after PostgreSQL 15.20 was installed (below). **S1, S2 and S3 were not run.** Earlier results in this folder are historical and are not claimed here.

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

## PostgreSQL 15 added later in the session

The environment owner approved `apt.postgresql.org`; PostgreSQL **15.20** (PGDG, signing key fingerprint checked) and pgTAP were installed. With the project's own unmodified `scripts/verify/cluster.sh`:

| Check | Result |
|---|---|
| `cluster.sh schema` | passed in full, **including `migration-runner.mjs` (PG15 assertion)**: 1,090 pgTAP tests, runner and operational-signal tests, export purge |
| S0 persist (`SCALE_TIER=S0`, seed 20261214) at clean `e5a8eec` | 500 trainees, **809,593 persisted rows**, 204 MB database, 41,014 workouts, 492,168 sets, 30,834 messages, 6,122 media rows, 3,004 payments |
| S0 mixed soak (`SCALE_USERS=25 SCALE_SECONDS=1800 SCALE_MODE=mixed`) | 1,800.02 s, **43,133 operations, 23.96/s, 0 errors**, peak pool 15 (peak 9 waiting), peak connections 16, 0 lock samples. Per-action p50/p95/p99 ms: message 4.49/7.55/11.00; metrics 3.80/6.55/10.04; inbox 2.91/5.54/8.32; progress 2.76/5.27/7.82; media 2.91/5.06/7.77; calendar 2.88/5.14/7.71; history 2.85/5.08/7.50; access 2.70/5.03/7.30; owner customer page 4.93/9.84/14.16 |
| Independent receipt re-read | `complete: true`, `reconciled: true`; 5,178 acknowledged messages, 5,178 found, 5,178 distinct, 0 unacknowledged, 24 of 24 latest measurements, 0 unexplained |

Counts only are committed ([persist](s0-persist-dec21-pg15.json), [soak](s0-mixed-dec21-pg15.json), [re-read](s0-recheck-dec21-pg15.json)); the receipt journal stays private. Single loopback host (4 vCPU, 15 GB), shared with nothing else during the run. **S0 and S1 are covered below; this is not S2 or S3, not the Cloud Run plus Cloud SQL topology, and not an Israel-origin round trip. The tool's resource sampler reported no cgroup memory or OOM data in this container (`null`).

### S1 and crash recovery (PostgreSQL 15.20, same container)

| Check | Result |
|---|---|
| S1 persist (`SCALE_TIER=S1`) | 2,000 trainees, **6,604,814 persisted rows**, 1.55 GB, 335,762 workouts, 4,029,144 sets, 253,740 messages, 50,830 media rows. Built in 162 s. ([persist](s1-persist-dec21-pg15.json)) |
| S1 mixed soak, 100 users, 300 s | 28,798 operations, **96.0/s, 0 errors**, peak pool 15 with **peak 84 queued**, peak 16 connections. Per-action p50/p95/p99 ms: message 4.56/8.54/13.32; metrics 3.82/7.89/12.78; calendar 3.02/6.89/10.74; history 3.07/6.87/10.44; progress 2.98/6.84/11.09; inbox 2.99/6.70/11.17; media 3.10/6.84/10.72; access 2.66/6.61/11.08; owner customer page 7.72/12.29/15.23 ([soak](s1-mixed-dec21-pg15.json)) |
| Reconciliation, then `pg_ctl stop -m immediate` after a CHECKPOINT, restart, re-read | 3,564 of 3,564 acknowledged messages and 99 of 99 latest measurements present before and after; restart took 0.25 s. **Weak test**: a checkpoint preceded the stop, so almost no WAL was replayed. |
| **SIGKILL of the postmaster 75 s into a 100-user write load** on a freshly persisted S1 database | PostgreSQL ran automatic crash recovery: redo 2.24 s, accepting connections **3.04 s** after the start command. **1,782 of 1,782 acknowledged messages present, 99 of 99 latest measurements, 0 unacknowledged writes, 0 unexplained**; message count 253,740 to 255,522, exactly the 1,782 acknowledged. Run marked `complete: false` (interrupted) and `reconciled: true`, as the oracle requires. ([re-read](s1-sigkill-recheck-dec21-pg15.json)) |

Limits that matter: the S1 numbers are one local loopback host with a 15-connection pool, a component-level soak rather than HTTP through Cloud Run. S1 queued up to 84 requests behind the 15-connection pool (the earlier record also flagged this), so a larger burst needs a pool or capacity decision. The SIGKILL test shows PostgreSQL recovers acknowledged writes from its own WAL after the process dies. It is not a host loss, a disk fault or a Cloud SQL failover, so it does not establish managed RPO or RTO. In this container the killed postmaster remained a zombie, so after all backends exited I removed only the stale `postmaster.pid` before starting. The recorded `dirty: true` in that re-read file is the uncommitted evidence files in the working tree, not source changes.

## Not executed (and why)

| Area | Status |
|---|---|
| S2 (10,000 trainees, four hours) and S3, backup/restore and timed recovery, injection of faults other than SIGKILL (disk full, lock contention under load, network cut) | NOT RUN |
| Managed PITR and Cloud SQL recovery | NOT RUN: needs the real GCP project and approval |
| Deployment, Cloud Scheduler, Resend, live email | Not authorised, not attempted |
| Real GCS, real Cloud Run revision identity | Not run |
| Manual accessibility (screen readers, devices), legal and professional review | Needs people |
| Sections 9 to 19 individually | Found already implemented in this tree (for example `edit_exercise_v1` with revision; refund and payment idempotency keys). Covered by the browser suite above; **not independently re-audited line by line**. |

## Resume point

Branch `claude/vigilant-ramanujan-tlwe0g`, PR draft `yotamfried-ux/Or-system#72`. PostgreSQL 15.20 is installed in this container (not persisted across sessions unless the setup script installs it). Next: S2, migration on populated data (`rehearse-upgrade.mjs`), backup/restore timing, remaining fault injection.
