# Security Regression Report (WP-S2)

- **Baseline:** `main` @ `af8ab8880e8ac7a09d6e200fb0bf03ba9a686dd2`
- **Environment:** isolated container; PostgreSQL 16 + pgTAP local cluster on loopback (CI uses PostgreSQL 15, which is authoritative); app built with `next build` and served on `127.0.0.1`; synthetic accounts from `npm run review:seed` and test fixtures only. Guard checks (`scripts/verify/guard.mjs`) confirmed loopback DB and no production hosts before every run.

## Results (actual outcomes)

| Suite | Baseline | Branch | Notes |
|---|---|---|---|
| `npm test` (vitest) | 68/68 (16 files) | **74/74** (17 files) | +6 security tests in `tests/security-hardening.test.ts`; 5 of them failed on baseline (red) |
| `npx tsc --noEmit` | clean | clean | |
| `next build` | success | success | |
| pgTAP (`supabase/tests/database`, 22 files) | 793/793 | 793/793 | PG16 locally; CI PG15 PASS (run 49273596794) |
| `tests/security/isolation-suite.mjs` | PASS | PASS | |
| `tests/security/http-authz.mjs` (new) | n/a | 5/5 subtests PASS | CSRF, media matrix, uploads, session tampering, jobs auth, error hygiene |
| `tests/security/authz-fuzz.mjs` (new) | n/a | 0 candidates | 253 functions × 6 actors; also 0 after the full replay (224 victim objects) |
| CI replay (owner-exports, first-password, isolation, http-authz) | n/a | 20/20 PASS | second isolated cluster, final branch code, app on the CI port 3100 |
| CI replay: self-registration | n/a | 3/3 PASS | first attempt on port 3200 failed 1/3 as a replay artefact (build-time `NEXT_PUBLIC_APP_URL` pointed at 3100); re-run on 3100 with the final code passed |
| Semgrep project rules | 5 locations | 0 unsuppressed | |
| gitleaks (history) | 0 | 0 | |
| npm audit | 0 | 0 | |

## Fuzzer coverage limits (stated, not hidden)

- *Inconclusive* (105): the attacker's call failed validation before reaching authorization (e.g. argument shape), so authorization was not exercised by the fuzzer; these functions rely on pgTAP/isolation coverage.
- *Unresolved arguments* (35): composite/JSON arguments the generator cannot synthesise.
- *Allow-listed* (75): functions returning only caller-scoped or public data, each with a written justification in the script.
- Victim pool is a two-level closure; deeper object graphs are not enumerated.

## CI integration

The new suites run inside existing jobs (no extra build, no new runner): Semgrep in `secret-scan`, unit tests in `fast-and-build`, HTTP suite and fuzzer in `postgres-and-integration`. CI result on the PR is the authoritative regression evidence for PostgreSQL 15.
