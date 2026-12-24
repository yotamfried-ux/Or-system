# OR backend threat model and control map (SEC01)

Status: engineering draft for the backend at branch `claude/great-johnson-p2etui`. It is not an independent assessment (SEC09) or a release decision (SEC10). Hosted environments: none (owner decision); every result below is local and synthetic.

## Trust boundaries
1. Browser / future client → Supabase Data API (PostgREST) with a user JWT. Only `public.*_v1` RPCs and RLS-scoped reads are reachable; no table write grants (catalog gate `e0_security_catalog.sql`).
2. Browser → Vercel API routes (`/api/v1/**`) with the same JWT. Routes call RPCs as the user; the service key is used only for export generation, media signing and scheduled jobs.
3. Vercel cron → `/api/internal/jobs` with `CRON_SECRET` (constant-time compare).
4. Vercel server → EOS receiver (outbound only, HMAC-signed aggregate reports, host allowlist, off until O17).
5. Operator (service role) → owner grants, content/policy approvals. No client or owner path reaches these.

## Principals
anon · trainee A/B · coach (relationship-scoped) · owner (ADR 0001, database-held grant; step-up `aal2` + MFA ≤15 min for money, exports, rights decisions, product-intelligence switches) · revoked owner · expired/revoked session · banned user · service role (jobs) · operator.

## Assets and controls
| Asset | Main threats | Controls | Evidence |
|---|---|---|---|
| Health declarations, clearances, pain, body photos | cross-user read, coach/owner overreach, leakage in exports/telemetry | trainee-only RLS; the trainee's own coach reads a signed declaration only after the trainee signed a form saying so or shared it, and a certificate the trainee attached after being told that Or reads it (type checked by content, PDF served only as a sandboxed download); owner capability never grants health; exports exclude health; telemetry enums only; subject-access file only to requester | `10_membership`, `20_progress`, `90_reports_exports`, `owner-exports.mjs`, `d0_product_intelligence` |
| Relationship data (training, check-ins, chat) | IDOR/BOLA, closed relationship access, session reuse | `can_access` requires live session + active relationship; opaque errors | `00_identity`, `30_training`, `40_engagement`, `backend.mjs` |
| Money (plans, ledger, reports) | forged/duplicate receipts, refund > paid, retroactive price change, report tampering | owner + step-up; append-only ledger with one-way reversal; immutable published plan versions; time-aware reports | `70_plans_payments`, `90_reports_exports` |
| Business settings / booking rules / restrictions | bypass via alternate command path, races, retroactive rules | triggers on `calendar_workouts`/`group_session_participants`; reservation policy snapshot; row lock vs restriction | `80_business_settings` |
| Exports (XLSX) | data exfiltration, token reuse, formula injection, caching | allowlisted columns, owner+step-up, one-use digest token in POST body, file deleted on claim, no-store, inert strings | `90_reports_exports`, `xlsx.test.ts`, `owner-exports.mjs` |
| Consent / notices / rights | forged consent, collection without notice, rights unreachable | server-derived actor/time, notice in force required, triggers per collection point, intake needs only a live session | `a0_legal_consent`, `b0_rights_retention` |
| Product intelligence | re-identification, export without approval, SSRF | k≥20 + complement suppression, fixed windows, no overlap, approval + owner switch + opt-in, host allowlist, lease claim | `d0_product_intelligence`, `eos-export.test.ts`, `eos-export.mjs` |
| Secrets / config | secret in Git, client bundle, logs | Gitleaks (history) in CI, env inventory, server-only keys, error codes only | CI `backend` job, `env-inventory.md` |
| Availability / recovery | data loss, failed restore | encrypted logical backup + isolated restore drill, forward-only migrations | verification.md (restore drill) |

## Status per SEC item
| ID | Status | Note |
|---|---|---|
| SEC01 | PARTIAL | this document; ASVS/WSTG mapping per route still to add |
| SEC02 | PARTIAL | Gitleaks history, `npm audit`, CodeQL workflow (CI result pending on PR); OSV/Trivy/Scorecard not yet run |
| SEC03 | PARTIAL (local) | MFA step-up, revocation, session checks tested; browser/cookie/CSRF checks need the frontend |
| SEC04 | PROVEN (local) | catalog gate + per-domain pgTAP + REST integration |
| SEC05 | PARTIAL | security headers (integration-tested), validation and SSRF allowlist; ZAP scans need a deployed staging target |
| SEC06 | PARTIAL (local) | adversarial/idempotency/race tests across ledger, booking, exports; no load-level concurrency campaign |
| SEC07 | PROVEN (local, synthetic) | schema/enum rejection, suppression, revocation, loopback receiver |
| SEC08 | PARTIAL | local restore drill PROVEN; hosted account separation and monitoring NOT TESTED (no hosted env) |
| SEC09 | BLOCKED | requires deployed staging and an independent tester |
| SEC10 | BLOCKED | depends on SEC09, L24 and design approval |
