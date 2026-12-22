# Parallel Coordination Register (Sessions A, B, C)

> Historical record only. Refer to the [independent execution record](independent-results.md) and [current gates](gate-matrix.md) for this candidate. Earlier completion labels and configuration snapshots are unverified.

- **Tracking Issue:** https://github.com/yotamfried-ux/Or-system/issues/31
- **Master Contract:** [`docs/specification/production-qualification-master.md`](../../specification/production-qualification-master.md)
- **Baseline `main` at Start:** `fcedd1530524debbb4b6f14f9bacf844a60fbf8b` (PR #29 merged; PR #30 merged to `main`)
- **Live Production at Start:** `https://or-system-127461815212.us-central1.run.app/api/v1/health` → `{"status":"ok","apiVersion":1,"releaseSha":"fcedd1530524debbb4b6f14f9bacf844a60fbf8b"}`

## Work Packages & Ownership

| Work Package | Responsible Session | Branch / PR | Affected Modules | Dependencies | Target Gates / Requirements | Status |
|---|---|---|---|---|---|---|
| **WP-A1: Owner Handover & Temp Password** | Antigravity Session A | `main` (PR #29 merged), PR #27 (`claude/gallant-mccarthy-x84096`) | `scripts/ops/owner-account.mjs`, `.github/workflows/owner-account.yml` | None (never reset Or's password or create duplicate owner) | Q03, Q20, P02 | IN_PROGRESS (PR #27 open) |
| **WP-B1: Unified Auth, Self-Registration & Lifecycle** | Claude Session B | `main` (`20261213010000_account_lifecycle.sql`, `20261213020000_initial_password.sql`) | `src/app/(auth)/*`, `src/server/auth.ts`, `src/lib/auth/*`, `src/app/(coach)/coach/account/*`, `src/app/(trainee)/app/account/*` | Email transport interface in `src/server/email.ts` | P02, Q03, Q04 | IN_PROGRESS |
| **WP-C1: Source Audit & Atomic Traceability Ledger** | Qualification Session C | `qual/production-qualification-c` | `docs/specification/requirements-traceability.md`, `docs/evidence/production-qualification/*` | PR #30 merged | Q01 | IN_PROGRESS |
| **WP-C2: Tori & Engineering-OS Crosswalk** | Qualification Session C | `qual/production-qualification-c` | `docs/evidence/production-qualification/tori-eos-crosswalk.md` | None | Q01–Q22 | IN_PROGRESS |
| **WP-C3: Google-First Email Investigation & Outbox** | Qualification Session C | `qual/production-qualification-c` | `src/server/email.ts`, `src/app/api/internal/jobs/route.ts`, `supabase/migrations/*`, `tests/email*.test.ts` | Coordinate interface with WP-B1; authorized sender/credentials for live inbox test | Q04, P02 | IN_PROGRESS |
| **WP-C4: Legal Review Package & Terms Retrieval Fix** | Qualification Session C | `qual/production-qualification-c` | `docs/legal/*`, `src/app/(public)/legal-doc.tsx`, `supabase/migrations/*`, `tests/*` | None | Q21, L01–L24, `READY_FOR_COUNSEL` | IN_PROGRESS |
| **WP-C5: Security, Performance, DR, Scheduler, Obs & CI/CD** | Qualification Session C | `qual/production-qualification-c` | `tests/security/*`, `tests/load/*`, `src/lib/coach.ts`, `docs/runbooks/*`, `docs/evidence/production-qualification/*` | Isolated GCP test env / Cloud Scheduler API / monitoring | Q02, Q05–Q20, Q22 | IN_PROGRESS |
| **WP-S2: Independent Security Engineering & Red Team** | Claude Security Session | `claude/ecstatic-fermi-0f7d1w` (draft PR) | `tests/security/{authz-fuzz,http-authz}.mjs`, `tests/security/semgrep/*`, `tests/security-hardening.test.ts`, `src/server/{http.ts,credentials.mjs}`, minimal edits in `src/server/auth.ts` (throttle key, bounded hashing, rehash — reconciled with WP-B1 on latest `main`), action SHA pins + security steps inside existing CI jobs (flagged to Antigravity), `docs/evidence/security-qualification/*` (distinct names from WP-S1 PR #47) | Owner decisions: release approval (MOM-SEC-004), CodeQL (MOM-SEC-006); read-only GCP access for cloud review | Q05, Q08, Q09, Q11, Q18, Q19 | IN_PROGRESS (fixes verified locally; CI + after-merge pending) |

## Non-Interference & Integration Rules
1. Never reset Or's password, reissue credentials, or create duplicate owner accounts.
2. Never overwrite ongoing auth changes in `src/server/auth.ts` or `src/app/(auth)/*` without reconciling against latest `main`.
3. Every code/schema change lands via PR + full GitHub CI/CD pipeline (no force pushes, no duplicate migrations, no CI bypasses).
4. Final integrated qualification (Q22) re-runs all applicable gates against the final merged `main` SHA.

## 2026-12-14 independent verification

Codex owns the integrated verification branch `codex/momentus-qualification` from
`57771e346965fb9ec5750fd57c19d80c8ebc0755`. Q05/Q06/Q08/Q09/Q12 first slice.
No owner credential, auth provisioning, billing, deployment or other branch changes.
Inspected #31 and #35 (open), #47 (draft), #57 (merged 53a3a71), #59 (open)
and Engineering-OS #347 (open). Reconciled the storage changes and tests from
#47 at a983df4 only, leaving historical security reports separate. Real GCS remains unverified.

Independent reproduction at baseline: 793 pgTAP assertions passed while two
null-revision v3 saves returned revisions 1 then 2. The two-browser regression
failed on that code. The working tree correction rejected the second edit on
desktop and mobile. The first late-page run exposed repeated scans of all
alternative targets and was cancelled. With set-based eligibility and the
owner policy change, the authenticated 1,001-row catalog query took 23.691 ms
in one EXPLAIN ANALYZE. The desktop workflow persisted assignment of exercise
1,001 to customer 501. These observations precede final integrated verification.
