# Attack Surface Inventory (WP-S2)

- **Tested SHA:** `af8ab8880e8ac7a09d6e200fb0bf03ba9a686dd2` (`main`), changes on `claude/ecstatic-fermi-0f7d1w`
- **Totals:** 18 route handlers · 21 server-action modules / 51 exported actions · 41 pages · 253 callable database functions (public RPC wrappers + directly executable `or_private`) · 1 private GCS bucket · 1 scheduled jobs endpoint · 4 GitHub workflows with cloud or repository write identity.
- **Coverage legend:** `F` = authz fuzzer (`tests/security/authz-fuzz.mjs`), `H` = HTTP suite (`tests/security/http-authz.mjs`), `I` = existing isolation suite (`tests/security/isolation-suite.mjs`), `P` = pgTAP (22 files, 793 assertions), `Z` = OWASP ZAP baseline/active scan (isolated loopback), `R` = manual code review, `S` = Semgrep project rules.

## 1. Route handlers

| Route | Method | Exposure | Guard(s) | Coverage |
|---|---|---|---|---|
| `/api/v1/health` | GET | public | none (release SHA only) | Z, R |
| `/api/v1/leads` | POST | public, `LEADS_ENABLED` only | zod, throttles keyed on `clientAddress` (MOM-SEC-001), service-only RPC | unit (MOM-SEC-001), live replay, R |
| `/api/v1/landing/media/[name]` | GET | public | strict name regex, must be referenced by published landing content | Z, R |
| `/api/v1/demos/[name]` | GET | authenticated | name regex, reviewed + not withdrawn exercise video | R, Z (auth) |
| `/api/v1/media` | POST | authenticated | `sameOrigin`, session, kind/role/consent checks, magic bytes | H, R |
| `/api/v1/media/[mediaId]/download` | GET | authenticated | DB `media_download_v1` predicate (owner / shared active coach) | H (10-case matrix), F |
| `/api/v1/exports` | POST | authenticated | `sameOrigin`, user-context `request_*export_v1` ownership before service generation | H (CSRF), R |
| `/api/v1/exports/[jobId]` | GET | authenticated | session + owner check | R |
| `/api/v1/exports/[jobId]/download` | POST | authenticated | `sameOrigin`, owner check | H (CSRF), R |
| `/api/v1/privacy-requests/[requestId]/export` | POST | authenticated | `sameOrigin`, request ownership | H (CSRF), R |
| `/api/internal/jobs` | GET | scheduler | `cronAuthorized` bearer (`CRON_SECRET`) | H (bad bearer 401), R |
| `/auth/exchange` | POST | public | `sameOrigin`, single-use token | H (CSRF), CI integration |
| `/auth/email/confirm` | POST | public | `sameOrigin`, single-use token | H (CSRF), CI integration |
| `/auth/verify/confirm` | POST | public | `sameOrigin`, single-use token | H (CSRF), CI integration |
| `/auth/signout` | POST | public | `sameOrigin` | H (CSRF) |
| `/api/review/switch` | GET | review deployments only | `reviewTools()` else 404 | R |
| `/review/shot/[name]` | GET | review deployments only | `reviewTools()`, name regex, fixed directory | R |
| `/llms.txt` | GET | public | `REVIEW_DEPLOYMENT` gating | R |

## 2. Server actions (Next.js `"use server"`)

All actions run through `requestDb()` / `asUser()`, which binds the caller's identity into transaction-local claims; an absent session yields the `anon` role, which can execute only the landing/published-content functions. Authorization is therefore enforced in PostgreSQL for every action, independent of page-level guards; Next.js additionally checks the `Origin` of server-action POSTs.

| Module | Actions | Extra in-code guard | Coverage |
|---|---|---|---|
| `(auth)/actions.ts` | signOutAction, signIn, signInCode, register, resendVerification, requestReset, updatePassword | throttles, uniform errors, credential limiter | CI integration, flood test, MOM-SEC-002/003 tests |
| `(coach)/coach/account/actions.ts` | verifyFactor | aal2 step-up | P, R |
| `(coach)/coach/actions.ts` | markHandled | DB only (≤50 ids) | F |
| `(coach)/coach/calendar/actions.ts` | 3 | DB only | F |
| `(coach)/coach/clients/[id]/actions.ts` | 3 | DB only | F, I |
| `(coach)/coach/clients/actions.ts` | invite | DB only | F |
| `(coach)/coach/programs/actions.ts` | 2 | coach guard | F |
| `(coach)/coach/programs/exercises/actions.ts` | 3 | DB only | F |
| `(coach)/coach/settings/actions.ts` | 2 | DB only | F |
| `(trainee)/app/account/actions.ts` | 2 | DB only | F |
| `(trainee)/app/actions.ts` | startWorkout | DB only | F |
| `(trainee)/app/calendar/actions.ts` | 2 | DB only | F |
| `(trainee)/app/checkin/[id]/actions.ts` | 1 | DB only | F |
| `(trainee)/app/progress/actions.ts` | 1 | trainee guard | F |
| `(trainee)/app/workout/[id]/actions.ts` | 3 | trainee guard | F |
| `(trainee)/onboarding/actions.ts` | 2 | session guard | F |
| `review/actions.ts` | viewAsVisitor, demoLogin | `reviewTools()` (review deployments only) | R |
| `components/chat/actions.ts` | sendMessage | DB only | F, I |
| `components/guide-actions.ts` | 3 | session guard | F |
| `components/health/actions.ts` | submitHealth | session guard | F, I |
| `server/account-actions.ts` | 9 (profile, password, factors, privacy, deletion) | session + step-up where required | F, P, CI owner-exports |

“DB only” is a deliberate design, not a gap: the fuzzer exercises the underlying functions directly with every actor.

## 3. Pages

41 `page.tsx` files across `(public)`, `(auth)`, `(coach)`, `(trainee)`, `review`. `src/proxy.ts` sets a per-request nonce CSP and redirects unauthenticated users; data access on pages goes through the same `requestDb()` path. Covered by ZAP spider (anonymous and trainee-authenticated) and the existing Playwright suites.

## 4. Database

- 253 functions reachable by `authenticated` (public SECURITY INVOKER wrappers over 201 `or_private` SECURITY DEFINER functions, 144 of which are also directly executable). All SECURITY DEFINER functions set `search_path=''` (catalog audit: 0 exceptions). No `USING (true)` policies. `auth.*` tables have no `anon`/`authenticated` grants.
- Coverage: F (all 253 × 6 actors), P (793 assertions), I.

## 5. Storage, jobs, outbound

- GCS private bucket: objects only reachable via 60-second V2 signed URLs issued after the DB predicate (H).
- Jobs endpoint: bearer-gated (H). Scheduler configuration itself: UNVERIFIED (no cloud credentials).
- Email: transport interface only; Resend not activated (by instruction). Recipient validation reviewed (R, Info MOM-SEC-009).

## 6. CI/CD identities

| Workflow | Identity | Sensitive material | Status |
|---|---|---|---|
| `ci.yml` | `GITHUB_TOKEN` (read) | none | actions SHA-pinned |
| `auto-merge.yml` | `GITHUB_TOKEN` (write: contents, PRs, actions) | merges to `main` | MOM-SEC-004 open |
| `deploy.yml` | WIF → `GCP_DEPLOYER_SA` | `OR_SYSTEM_ADMIN_URL` | actions SHA-pinned (MOM-SEC-005) |
| `owner-account.yml` | WIF | owner bootstrap | actions SHA-pinned |
| `codeql.yml` | `GITHUB_TOKEN` | none | non-functional (MOM-SEC-006) |

## 7. Untested surfaces

Live production behaviour beyond health checks; Cloud Run/Cloud SQL/GCS/IAM configuration; Cloud Scheduler wiring; email provider; volumetric DoS; mobile/PWA install surfaces beyond the web app.
