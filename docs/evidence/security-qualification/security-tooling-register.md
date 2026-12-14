# Security Tooling Register (WP-S2)

All tools are open source and free; no subscriptions, no telemetry (`--metrics=off` where applicable), no hosted rule registries. Downloads went into the session scratch area, not the repository.

| Tool | Version | Licence | Integrity | Where it runs | Result on this assessment |
|---|---|---|---|---|---|
| Gitleaks | 8.30.1 | MIT | release SHA-256 verified in CI (existing) | CI `secret-scan` + local history scan | history 110 commits: 0 leaks; worktree 8 hits = gitignored synthetic file (FP) |
| Semgrep CE | 1.189.0 | LGPL-2.1 (engine) | PyPI pinned version | CI `secret-scan` (new step) + local | project rules only (registry blocked): 5 → 0 |
| OWASP ZAP | 2.16.1 | Apache-2.0 | upstream checksum not obtainable; SHA-256 `5b2eb831…a2ac1` recorded | local, against isolated loopback app only | anonymous spider+active: no exploitable alerts; authenticated (trainee) scan see penetration report |
| Checkov | 3.4.15 | Apache-2.0 | PyPI pinned | local | 444 passed / 5 failed (all triaged: FP or accepted) |
| npm audit | npm 10 | Artistic-2.0 | n/a | local | 0 vulnerabilities (all severities) |
| OSV-Scanner | 2.7.1 | Apache-2.0 | release binary | local | **BLOCKED** — `api.osv.dev` denied by egress policy; not counted as clean |
| Trivy | — | Apache-2.0 | — | — | **NOT RUN** — release lookup blocked; Checkov used for IaC instead |
| Syft | — | Apache-2.0 | — | — | **NOT RUN** — SBOM deferred to CI work package (no new builds added) |
| CodeQL | 2.x action | GitHub terms | — | CI (existing) | **NOT USABLE** — private repo without GHAS (MOM-SEC-006) |
| pgTAP | 1.3 | PostgreSQL | distro package | local PG16 + CI PG15 | 22 files, 793/793 PASS |
| Playwright | 1.63 (repo) | Apache-2.0 | lockfile | local | legacy-hash login flow PASS |
| Custom authz fuzzer | `tests/security/authz-fuzz.mjs` | repo | in repo | CI (new step) + local | 0 candidates |
| Custom HTTP authz suite | `tests/security/http-authz.mjs` | repo | in repo | CI (new) + local | 5/5 subtests PASS |
| Schemathesis | — | MIT | — | — | **NOT APPLICABLE** — no OpenAPI specification; route handlers covered by the HTTP suite |

## CI placement (fast vs deep)

- **Fast PR gates (every PR):** gitleaks + Semgrep in the existing `secret-scan` job (~1 min with cache); hardening unit tests in `fast-and-build`; HTTP authz suite and fuzzer in the existing `postgres-and-integration` job (fuzzer ≈ 3.4 s). No extra build or container.
- **Deep (manual/periodic, not in CI):** ZAP active scans, Checkov, OSV (when egress allows), dependency/licence review.
