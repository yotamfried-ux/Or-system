# Production Readiness Pack — December 2026

- **Date:** 2026-12-19
- **Branch:** `agy/orsys-release` (integration base `dd132ff`)
- **Overall Status:** **PARTIAL — Engineering Qualification Strong; Staging Load Pending; 74 Legal/Business Ledger Items Remain `BLOCKED`**
- **Scope:** Consolidation of the 5 production-qualification axes (backend, security, scale/data, accessibility, release/governance). Production deploy, real client data, live payments, and live email sends remain **BLOCKED** pending owner/counsel approvals (`L24`, `O01–O17`).

## 1. Five-Axis Qualification Matrix

| Axis | Status | Evidence Doc | CI Build ID / Automated Runs | Key Result Summary |
| :--- | :--- | :--- | :--- | :--- |
| **Backend & API Contracts** | **PASS (unit & contract)** | [`backend-tests-2026-12.md`](backend-tests-2026-12.md) | Local `vitest` (`tests/backend`: 3/3 files, **73/73 PASS**, 1.72s test / 6.6s wall); `npx tsc --noEmit` exit `0` (61.2s) | Shared `/api/health` readiness probe (`SELECT 1`, 2s timeout, no leaks); 19/19 route handlers covered; auth shim (`session.ts`, `cloudsql-client.ts`, `password.ts` scrypt, `revokeSession`) verified. |
| **Security & Tenant Isolation** | **PASS (app + ephemeral DB)** | [`security-audit-2026-12.md`](security-audit-2026-12.md) | Cloud Build `_TIER=database`: **`ce342528-c83e-4ac5-9f25-44120639e406`** (commit `441a032`) **SUCCESS** | `npm audit --omit=dev`: 0 vulns (86 prod deps). Fixed 2 High, 4 Medium, 1 Low (`SEC-A-01..06, 08`). Ephemeral PG15: unit 11/11, pgTAP 23 files / **805 tests PASS**, HTTP authz 6/6, Q05/Q11 isolation 7/7 (15/15 node security tests, 0 fail). 46 RLS policies verified. |
| **Scale & Data Qualification** | **PASS (ephemeral EXPLAIN) / PENDING (staging load)** | [`scale-data-2026-12.md`](scale-data-2026-12.md) | Cloud Build `_TIER=database`: **`e97d375a-f840-4df0-91f8-2688920335bc`** (commit `72a364b`) **SUCCESS** (234s) | Query inventory, pagination/N+1 fixes, composite indexes (`20261219000000_scale_indexes.sql`). Seeded 200 coaches / 5,000 trainees (5,200 users) / 270,600 hot rows. `EXPLAIN (ANALYZE, BUFFERS)`: **11/11 PASS** (`maxExecMs=200`, `seqScanRowLimit=10,000`). **Staging load results: pending.** |
| **Accessibility (IS 5568 / WCAG 2.1 AA)** | **PARTIAL (automated no-DB PASS)** | [`a11y-is5568-2026-12.md`](a11y-is5568-2026-12.md) | `tests/e2e/a11y-keyboard.spec.ts` (no-DB): **26 passed, 6 skipped, 0 failed** (59.0s); `vitest`: 19/19 files, **82/82 PASS** (24.86s); `tsc --noEmit` PASS | 13 fixes (`712263e`, `e8655c8`): labels, live `role="alert"` errors, heading order (`h1`->`h2`), footer landmarks + `/accessibility` links, statement DB fallback & `2026-12-19` date. DB-backed tests skipped without `OR_E2E_DB`. |
| **Release Readiness & Governance** | **PARTIAL (staging load & owner approvals pending)** | [`gate-matrix.md`](gate-matrix.md), [`requirements-ledger.md`](requirements-ledger.md), [`requirements-ledger.json`](requirements-ledger.json) | Consolidated local unit runs across tracks: **183+ tests** (see note below) | Gate matrix and ledger updated for newly evidenced engineering items only. All **74** legal/business `BLOCKED` ledger items remain unchanged. No deploy executed in this pack. |

> **Local unit test tally note:** Across the qualification tracks, 183+ unit/automated tests executed green (`tests/backend`: 73; `a11y` track `vitest`: 82; `security` unit: 11; `security` node HTTP/isolation: 15; plus `a11y-keyboard.spec.ts`: 26 Playwright passes). Pre-existing note: 5 failures in `tests/xlsx.test.ts` occurred on environments lacking Python `openpyxl`; `tests/xlsx.test.ts` remains verified in CI/Python-enabled runners.

## 2. Staging Load & Runtime Qualification

- **Staging load results:** **pending** (not executed in this documentation/evidence pack; live `or-review-staging` runs on `or-review-pg` `db-f1-micro` — never run destructive or high-volume load tests against production `or-system` / `or_system_db`).

### Staging Deploy & Live Smoke (`2026-12-19`, commit `58a598c`)

- **Service:** `or-review-staging` (`or-review-client`, `us-central1`, `https://or-review-staging-dtghxha5oq-uc.a.run.app`)
- **Revision before:** `or-review-staging-00009-24d` (buildpack `build-base-image` annotation)
- **Revision deployed:** `or-review-staging-00010-hbv` (`gcloud run deploy --source=. --clear-base-image --quiet`, Dockerfile build, 3m35s, exit 0)
- **Rollback executed:** **YES** — `update-traffic --to-revisions=or-review-staging-00009-24d=100` (12s, exit 0; verified 100% traffic on `or-review-staging-00009-24d`)
- **Migrations:** `pending: supabase/migrations/20261219000000_scale_indexes.sql (additive indexes)` — not applied (no documented staging migration path).

| Check | Result on `00010-hbv` | Notes |
| :--- | :--- | :--- |
| `GET /api/health` | **PASS (200)** | `{"status":"ok","db":"ok"}`; CSP, HSTS, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin` present. |
| `HEAD /api/health` | **PASS (200)** | Same security headers present. |
| `GET /` | **FAIL (500)** | `Error: landing_unavailable` (digest `4210816786`). No stack/DB leak in HTML body. |
| `GET /accessibility` (`/privacy`, `/terms`) | **PASS (200)** | All 3 public legal pages returned 200. |
| `GET /coach` (unauth) | **FAIL (500)** | `Error: SESSION_SECRET is not set` (digest `2220058124`, `src/lib/session.ts`). |
| `GET /api/v1/health` (`live-smoke.mjs`) | **FAIL** | Returned 200, but `releaseSha` is `""` (expected 40-char hex SHA). |
| `GET /api/internal/jobs` (no auth / bad bearer) | **PASS (401)** | Both rejected with 401. |
| `GET /api/v1/owner/customers`, cross-site `POST /auth/signout`, login rate-limit | **NOT RUN** | Stopped for immediate rollback after `/` and `/coach` 500s; curl redirect command also hit local deny rule. |

## 3. Open Items for Owner & Pre-Launch Action

1. **PITR disabled on `or-review-pg` (`db-f1-micro`):** Automated daily backups are enabled (02:00 UTC, 7 retained), but Point-in-Time Recovery (`pointInTimeRecoveryEnabled`) is **DISABLED**. Enable PITR and approve instance sizing (`> db-f1-micro`) before production launch.
2. **Per-instance rate limiting:** `src/lib/security/rate-limit.ts` (`SEC-A-01`) uses an in-memory per-instance token bucket (`<route>:<ip>`). Provision shared distributed rate limiting (e.g., Redis / Cloud Armor) before multi-replica production scaling.
3. **Accessibility coordinator details (`O11` / `TODO(owner)`):** `/accessibility` renders explicit owner placeholders (`[להשלמה על ידי בעלת העסק]`) for coordinator name, phone, email, and address. Owner must supply approved details and approve statement text.
4. **Manual screen-reader pass:** Complete manual NVDA (Windows) and VoiceOver (iOS/macOS) qualification passes and DB-backed `a11y.spec.ts` / `a11y-keyboard.spec.ts` (`OR_E2E_DB=1`), plus `V1.md` §29 physical device & 320–1920px visual regression checks.
5. **74 legal/business `BLOCKED` ledger items unchanged:** All 74 `BLOCKED` rows in [`requirements-ledger.md`](requirements-ledger.md) / [`requirements-ledger.json`](requirements-ledger.json) remain unchanged pending counsel review and owner decisions (`L24`, `O01–O17`).
