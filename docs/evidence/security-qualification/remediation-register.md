# Remediation Register (WP-S2)

Each fix followed: failing (red) regression test on the baseline → minimal fix → green → full regression run → second-pass review → focused PR. "Verified after merge" is recorded only once CI on `main` and the deployed revision confirm it.

| Finding | Severity | Red evidence (baseline `af8ab88`) | Fix (files) | Green evidence | Regression run | Second-pass review | After-merge verification |
|---|---|---|---|---|---|---|---|
| MOM-SEC-001 XFF first-hop throttle key | Medium | `tests/security-hardening.test.ts`: two spoofed first hops → different `p_source_hash` (FAIL) | `src/server/http.ts` (`clientAddress`), `src/app/api/v1/leads/route.ts`, `src/server/auth.ts` (`allowed`) | unit PASS; isolated replay 201×5 → 429×3 with 8 rotated spoofs | vitest 74/74, tsc clean, `next build` OK, pgTAP 793/793, http-authz + isolation + owner-exports 20/20 | Semgrep rule `or-xff-first-hop` added; checked every `x-forwarded-for` read in `src` (none left) | VERIFIED: merged `53a3a71`, CI 49273596794 green, deploy 49274248416 green |
| MOM-SEC-002 unbounded scrypt | Medium | peak concurrency exceeded limit; no rejection (FAIL) | `src/server/credentials.mjs` (limiter), `src/server/auth.ts` (map `credential_busy` → existing uniform responses) | unit PASS; flood 60 concurrent → uniform message, no 5xx | as above | second pass found legacy-format verification (`src/lib/auth/password.ts`) still ran scrypt outside the bound → now wrapped with `boundedCredentialWork` (extra red→green test); every hash/verify call site maps the rejection to an existing uniform response (sign-in, register, updateUser, checkPassword, changePassword) | VERIFIED: merged `53a3a71`, CI 49273596794 green, deploy 49274248416 green |
| MOM-SEC-003 no rehash on login | Low | `needsRehash` absent; legacy hash unchanged after login (FAIL) | `src/server/credentials.mjs` (`needsRehash`), `src/server/auth.ts` (compare-and-swap update in session transaction) | unit PASS; Playwright legacy login → `/app`, hash now `s1.`, second login OK, wrong password rejected | as above | update is conditional on the old hash (no lost update); failure to rehash never blocks login | VERIFIED: merged `53a3a71`, CI 49273596794 green, deploy 49274248416 green |
| MOM-SEC-005 mutable action tags | Medium | tags in 4 workflows; after merging main, 4 more in the new container-scan job, including `trivy-action@0.28.0`, a tag that does not exist (the live deploy job failed at set-up) | `.github/workflows/{ci,codeql,deploy,owner-account}.yml` | SHAs resolved from upstream with `git ls-remote`; YAML parses | CI on PR | version comments kept for Dependabot-style updates | VERIFIED: merged `53a3a71`, CI 49273596794 green, deploy 49274248416 green |
| MOM-SEC-006 no working SAST | Low | CodeQL fails every run | `ci.yml` secret-scan job: Semgrep CE 1.189.0 (pip-pinned, cached), `tests/security/semgrep/or-rules.yml` | 5 locations on baseline (1 ERROR: XFF first hop in leads; 4 WARNING) → 0 unsuppressed on branch (1 fixed, 4 reviewed `nosemgrep` with reasons below) | CI on PR | no new job, no new build: piggybacks the existing fast job | VERIFIED: merged `53a3a71`, CI 49273596794 green, deploy 49274248416 green |

## Reviewed suppressions (not findings, recorded for audit)

| Location | Rule | Justification |
|---|---|---|
| `src/app/api/v1/leads/route.ts` | or-privileged-db-role-in-route | lead intake RPC is service-only by design; input validated and throttled before the call |
| `src/app/api/v1/exports/route.ts` | or-privileged-db-role-in-route | service role used only to generate the bundle after user-context `request_*export_v1` ownership check |
| `src/app/api/v1/privacy-requests/[requestId]/export/route.ts` | or-privileged-db-role-in-route | same pattern as exports |
| `src/components/account/forms.tsx` | or-dangerous-html | QR SVG generated locally from server data, no user-controlled markup |

## Open (not remediated in this PR)

MOM-SEC-004 (owner decision), MOM-SEC-007 (build pipeline owner), MOM-SEC-009 (WP-C3), MOM-SEC-008/010/011 (accepted).
