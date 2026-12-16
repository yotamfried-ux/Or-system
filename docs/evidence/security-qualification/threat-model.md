# Momentus (OR-system) — Threat Model (WP-S2)

- **Work package:** WP-S2 Independent Security Engineering & Red Team (Claude session, branch `claude/ecstatic-fermi-0f7d1w`)
- **Tested baseline:** `main` @ `af8ab8880e8ac7a09d6e200fb0bf03ba9a686dd2`
- **Relationship to existing documents:** extends `docs/security/threat-model.md` (design-level) and the WP-S1 assessment in PR #47. This file records the *assessed* model: which threats were exercised, with which evidence, and what remains.
- **Method:** STRIDE per trust boundary, plus an abuse-case list per role. Every row names the control that was verified and how.

## 1. System and trust boundaries

```
 Internet ──(GFE / Cloud Run ingress, TLS)──► Next.js 16 container (or-system)
   │                                          ├─ proxy.ts (nonce CSP, auth redirect)
   │                                          ├─ 18 route handlers (src/app/**/route.ts)
   │                                          ├─ 51 server actions in 21 modules
   │                                          └─ server-only libs (auth, gcs, email, exports)
   │                                                 │  or_runtime (NOBYPASSRLS, NOINHERIT)
   │                                                 ▼  SET LOCAL ROLE + tx-local claims
   │                                    Cloud SQL PostgreSQL 15 (RLS + 201 SECURITY DEFINER in or_private)
   │                                                 │
   │                                    GCS private bucket (V2 signed URLs, 60 s) via metadata token
   │
 GitHub Actions ──(WIF: GCP_DEPLOYER_SA)──► Artifact Registry / Cloud Run / migrations (OR_SYSTEM_ADMIN_URL)
 Cloud Scheduler / caller ──(bearer CRON_SECRET)──► /api/internal/jobs
```

| ID | Boundary | Crossing principals |
|---|---|---|
| TB1 | Browser ↔ app | anonymous, pending-registration, trainee, coach, owner (aal1/aal2) |
| TB2 | App ↔ PostgreSQL | `or_runtime` switching to `anon` / `authenticated` / `service_role` / `or_identity` |
| TB3 | App ↔ GCS | runtime service account (metadata server) |
| TB4 | Scheduler ↔ jobs route | bearer secret holder |
| TB5 | CI/CD ↔ GCP | GitHub Actions via Workload Identity Federation; repository writers |
| TB6 | App ↔ email transport | outbound only (Resend **not** activated) |

## 2. Assets

Health/medical declarations and documents (special-category data); progress photos and technique videos; training programs and coach IP; chat; consent records; auth secrets (password hashes, TOTP seeds, sessions); owner account (Or); exports/privacy-request bundles; deployment credentials and DB admin URL.

## 3. STRIDE register (assessed)

| # | Threat | Boundary | Control(s) | Verification (WP-S2) | Result |
|---|---|---|---|---|---|
| S1 | Session forgery / tampering | TB1 | HMAC-SHA256 cookie, server-side session row, revocation | `tests/security/http-authz.mjs` forged-signature, extended-expiry, revoked → 401 | PASS |
| S2 | Credential stuffing / brute force | TB1 | per-value (12) and per-source (100) throttles, uniform errors, dummy scrypt | code review + flood test (uniform message for 60 parallel attempts) | PASS (residual MOM-SEC-010) |
| S3 | Rate-limit evasion via spoofed `X-Forwarded-For` | TB1 | **was** first hop → **now** GFE-appended last hop (`clientAddress`) | MOM-SEC-001 red→green unit + live 8 rotated spoofs → 429 after 5 | FIXED |
| S4 | MFA bypass / TOTP replay | TB1 | aal2 gating, monotonic owner counters | code review, pgTAP | PASS |
| T1 | SQL injection | TB2 | parameterised `pg-data.mjs` builder, identifier allow-list | Semgrep rule `or-sql-template-interpolation`, ZAP active scan (0 SQLi) | PASS |
| T2 | Malicious upload (HTML/SVG polyglot) | TB1/TB3 | magic-byte validation, kind/role checks | http-authz HTML-as-JPEG 400, SVG 400 | PASS |
| R1 | Repudiation of privileged action | TB2 | audit tables via SECURITY DEFINER | pgTAP (existing) | PASS (monitoring review PARTIAL) |
| I1 | BOLA / IDOR across trainees, coaches | TB2 | RLS + `or_private` ownership predicates | `tests/security/authz-fuzz.mjs`: 253 functions × 6 actors, 0 candidates | PASS |
| I2 | Private media disclosure | TB1/TB3 | sharing + active relationship predicate, 60 s signed URLs | http-authz media matrix incl. withdrawal/closure | PASS |
| I3 | Internal error leakage | TB1 | generic error bodies, `no-store` | http-authz error-body checks | PASS |
| I4 | Secrets in repository history | TB5 | gitleaks in CI | gitleaks 8.30.1 over 110 commits: 0 | PASS |
| D1 | CPU/threadpool starvation via unauthenticated scrypt | TB1 | **new** bounded credential limiter (2 active / 32 queued) | MOM-SEC-002 unit (peak ≤ limit, overflow rejected) + microbenchmark | FIXED |
| D2 | Volumetric DoS | TB1 | Cloud Run max instances, GFE | not tested (prohibited by rules of engagement) | NOT TESTED |
| E1 | Function-level escalation (trainee→coach→owner) | TB2 | role checks in `or_private`, step-up | fuzzer BFLA differential; http-authz professional-upload 403 | PASS |
| E2 | Direct `or_private` execution by `authenticated` | TB2 | functions self-check `auth.uid()` | catalog audit; fuzzer includes them | PASS (Info MOM-SEC-008) |
| E3 | Supply-chain compromise of CI action | TB5 | **new** SHA-pinned actions | workflow diff, `git ls-remote` resolution | FIXED (MOM-SEC-005) |
| E4 | Unreviewed code reaching production | TB5 | auto-merge requires green checks only | workflow review | OPEN — owner decision (MOM-SEC-004) |
| E5 | CSRF on state-changing routes | TB1 | Origin check + `SameSite=Lax`, server-action origin check | http-authz cross-site POST to 8 routes → 403, session intact | PASS |
| E6 | Cloud IAM over-privilege | TB3/TB5 | least-privilege SAs (documented) | **no gcloud credentials in this environment** | UNVERIFIED |

## 4. Abuse cases per role

| Role | Abuse case | Covered by |
|---|---|---|
| Anonymous | enumerate accounts via login/reset | uniform responses (code review, flood test) |
| Anonymous | spam leads with rotated XFF | MOM-SEC-001 test |
| Anonymous | exhaust CPU with login attempts | MOM-SEC-002 test |
| Pending registration | use unverified account to reach app | registration integration test (CI) |
| Trainee | read another trainee's health/media/messages | fuzzer + media matrix |
| Trainee | upload as coach / landing media | http-authz upload checks |
| Coach | read a non-client trainee, or a former client after closure | fuzzer (coach2 ad-hoc) + closure matrix |
| Coach | escalate to owner functions | fuzzer BFLA |
| Owner (aal1) | perform aal2-only action without step-up | pgTAP + code review |
| Service/jobs caller | invoke jobs without secret | http-authz bad bearer → 401 |
| Repository writer | merge to `main` and deploy without review | MOM-SEC-004 (open) |

## 5. Out of scope / not exercised

Live production (non-invasive health checks only), volumetric DoS, email provider (Resend inactive), GCP IAM/Cloud SQL/GCS configuration (no credentials), Or's real account.
