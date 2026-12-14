# Role–Permission Matrix (WP-S2, verified)

- **Tested SHA:** `af8ab88` + branch changes. Results come from isolated synthetic environments only (PostgreSQL 16 local cluster with pgTAP; CI uses PostgreSQL 15). No production data, no real accounts.
- **Legend:** ✅ allowed and verified · ❌ denied and verified · ◐ allowed only under condition (stated) · — not applicable.
- **Evidence keys:** F = `tests/security/authz-fuzz.mjs` (differential BOLA/BFLA fuzzer), H = `tests/security/http-authz.mjs`, I = `tests/security/isolation-suite.mjs`, P = pgTAP, CI = existing integration suites.

| Capability | Anonymous | Pending registration | Trainee | Coach (own clients) | Coach (other's / former client) | Owner aal1 | Owner aal2 | Service (`service_role`, server only) | Jobs caller |
|---|---|---|---|---|---|---|---|---|---|
| View landing / published content | ✅ (P) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | — | — |
| Submit lead | ◐ `LEADS_ENABLED`, throttled (unit + live) | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ | ✅ intake RPC | — |
| Sign in / register / reset | ✅ throttled, uniform (CI, flood) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | — | — |
| Reach `/app` or `/coach` | ❌ redirect (Z) | ❌ until verified (CI) | ✅ `/app` | ✅ `/coach` | — | ✅ | ✅ | — | — |
| Read own health / check-ins / workouts | ❌ (F anon) | ❌ | ✅ | — | — | — | — | — | — |
| Read a trainee's health / workouts | ❌ (F) | ❌ | ❌ other trainee (F, I) | ◐ active relationship + consent (F, I, P) | ❌ (F, H closure) | ◐ as coach of own clients | ◐ | ✅ exports only after user-context ownership | — |
| Upload progress photo | ❌ 401 (H) | ❌ | ✅ own | ❌ as trainee 403 (H) | ❌ | — | — | — | — |
| Upload landing media | ❌ 401 (H) | ❌ | ❌ 403 (H) | ❌ ungranted 403 (H) | ❌ | ◐ grant | ✅ | — | — |
| Upload medical document via media API | ❌ | ❌ | ❌ 403 (H) | ❌ | ❌ | ❌ | ❌ | — | — |
| Download private media | ❌ 401 (H) | ❌ | ✅ own (H) | ◐ shared + active (H) | ❌ 404 unshared / withdrawn / closed (H) | ◐ | ◐ | — | — |
| Chat with a trainee | ❌ | ❌ | ✅ own thread | ✅ own clients | ❌ (F, I) | ✅ own clients | ✅ | — | — |
| Manage programs / exercises | ❌ | ❌ | ❌ (F BFLA) | ✅ own | ❌ edit others (F) | ✅ | ✅ | — | — |
| Owner-only administration (grants, landing content, coach management) | ❌ | ❌ | ❌ (F) | ❌ (F) | ❌ | ❌ step-up required (P) | ✅ (P, CI owner-exports) | — | — |
| Request own data export | ❌ | ❌ | ✅ (CI) | ✅ | — | ✅ | ✅ | generation only | — |
| Download another user's export job | ❌ | ❌ | ❌ (R, CI) | ❌ | ❌ | ❌ | ❌ | — | — |
| Run scheduled jobs | ❌ 401 (H) | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | — | ✅ bearer |
| Read `auth.*` tables directly | ❌ no grant (catalog audit) | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ (`or_identity` only) | — |
| Execute `or_private` helpers directly | ❌ | ❌ | ◐ self-checking (Info MOM-SEC-008, F) | ◐ | ◐ | ◐ | ◐ | ✅ | — |

## Fuzzer result summary (isolated, synthetic)

253 functions; ~225 victim objects (two-level closure from the victim trainee, its relationship and the owner); 6 actors (victim, owner aal2, peer trainee, outsider, ad-hoc unrelated coach, anonymous); legitimate call first, then each attacker. 113 reachable, 91 denied/empty, 105 inconclusive (argument not resolvable or rejected by validation before authorization), 35 with unresolved argument types, 75 allow-listed with written justification in the script. **0 cross-account leak candidates**, both locally and in a CI-equivalent replay after the integration suites ran.

“Inconclusive” is not PASS: those functions are covered by pgTAP and the isolation suite instead; the fuzzer's coverage limits are recorded in `security-regression-report.md`.
