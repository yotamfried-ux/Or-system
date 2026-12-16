# Final Security Qualification — WP-S2 status

**Overall: NOT COMPLETE.** The fixes are merged (PR #57, merge `53a3a71`), green in CI on PostgreSQL 15 and deployed. The live cloud review, the final integrated reassessment and the owner decisions are still outstanding. Nothing here is a compliance claim.

- **Tested SHA:** baseline `af8ab8880e8ac7a09d6e200fb0bf03ba9a686dd2`; branch `claude/ecstatic-fermi-0f7d1w`
- **Confirmed findings:** Critical 0 · High 0 · Medium 5 · Low 4 · Info 3 (`findings-register-s2.json`)
- **Remediated and deployed:** MOM-SEC-001, 002, 003, 005 and 012 (digest pin); 006 is mitigated by the Semgrep gate, with the CodeQL licence still an owner decision
- **After-merge verification:** CI run 49273596794 on head `3e030a9` passed every job (secret-scan with Semgrep, fast-and-build, postgres-and-integration with the HTTP authz suite and the fuzzer, ci-summary). Deploy run 49274248416 for `53a3a71` passed every job, including verify-container-security (the job that previously failed at set-up). Its candidate revision `or-system-00027-toh` (`cand-53a3a71`) passed the health, readiness and releaseSha smoke checks before taking 100% of traffic. WP-S2 sent no request of its own to production (the session's egress policy also blocks that host).

## Milestones

| Milestone | Status | Evidence / reason |
|---|---|---|
| SECURITY_BASELINE_ESTABLISHED | PASS | baseline suites on `af8ab88`: vitest 68/68, pgTAP 793/793, gitleaks 0, npm audit 0 |
| THREAT_MODEL_COMPLETE | PASS | `threat-model.md` (assessed STRIDE + abuse cases) |
| ATTACK_SURFACE_INVENTORY_COMPLETE | PASS | `attack-surface-inventory.md` |
| ISOLATED_TEST_ENVIRONMENT_READY | PASS | loopback PG + app, synthetic data, guard checks; no production contact |
| STATIC_SECURITY_ASSESSMENT_COMPLETE | PARTIAL | manual review + Semgrep (project rules) + gitleaks + Checkov + npm audit; OSV BLOCKED, Trivy/Syft not run, Semgrep registry rules unavailable |
| DYNAMIC_SECURITY_ASSESSMENT_COMPLETE | PARTIAL | fuzzer, HTTP suite, ZAP anon + authenticated trainee; coach/owner-authenticated ZAP not run; no cloud-hosted isolated deployment |
| CRITICAL_HIGH_FINDINGS_RESOLVED | PASS (none found) | no Critical/High confirmed in covered scope; untested surfaces listed |
| SECURITY_REMEDIATION_COMPLETE | PARTIAL | 001/002/003/005/012 merged and deployed; MOM-SEC-004/007 open |
| SECURITY_REGRESSION_SUITE_VERIFIED | PASS | local, and CI on PostgreSQL 15 (run 49273596794), and the deploy pipeline for `53a3a71` |
| CLOUD_SECURITY_REVIEW_COMPLETE | UNVERIFIED | no GCP credentials; repo-based review only |
| CONTINUOUS_SECURITY_GATES_READY | PASS | Semgrep, authz suite and fuzzer active on every PR since `53a3a71`; release approval (MOM-SEC-004) is tracked separately |
| INCIDENT_RESPONSE_VERIFIED | PARTIAL | playbooks documented; not exercised |
| FINAL_INTEGRATED_SECURITY_VERIFIED | DEFERRED | after merge, on final `main` SHA (Q22) |
| SECURITY_QUALIFICATION_COMPLETE | DEFERRED | depends on all of the above |

## Gate contributions (additive to the production-qualification ledger)

| Gate | WP-S2 contribution | Proposed status |
|---|---|---|
| Q05 Authentication & session | session tampering/revocation tests, throttle key fix, rehash, credential limiter | PARTIAL (lockout residual RR-03, inactivity RR-04) |
| Q08 Authorization / isolation | fuzzer 0 candidates; media/upload matrix; role matrix | PASS for covered scope (fuzzer limits stated) |
| Q09 Abuse resistance | MOM-SEC-001/002 fixed | PARTIAL (volumetric not tested) |
| Q11 Data protection | private media matrix, export ownership, error hygiene | PARTIAL (cloud bucket policy UNVERIFIED) |
| Q18 CI/CD & supply chain | SHA pinning (incl. the broken Trivy reference on main), Semgrep gate, gitleaks | PARTIAL (MOM-SEC-004, 006 licence, 007, 012) |
| Q19 Monitoring & IR | signals + playbooks | PARTIAL (not exercised; alerting UNVERIFIED) |

## Owner decisions requested

1. MOM-SEC-004: how releases are approved (branch protection plan vs. owner-approval step in `auto-merge.yml`).
2. MOM-SEC-006: CodeQL now runs without upload (PR #56). Confirm whether CodeQL's licence terms allow it on this private proprietary repository without GHAS. Semgrep CE is an independent gate either way.
4. MOM-SEC-012: the Trivy image is now pinned by digest. Moving the scan to a job without deployer credentials is still recommended (Antigravity).
3. Read-only cloud review by an authorised operator (checklist in `cloud-security-review.md`).

## WP-S2 evidence set

`threat-model.md` · `attack-surface-inventory.md` · `role-permission-matrix.md` · `security-tooling-register.md` · `findings-register-s2.json` · `remediation-register.md` · `penetration-testing-report.md` · `security-regression-report.md` · `cloud-security-review.md` · `residual-risk-register.md` · `incident-response-runbook.md`. The WP-S1 files from PR #47 (`security-assessment-master.md`, `security-coverage-matrix.md`, `findings-register.json`) are intentionally not duplicated; the two findings registers use disjoint ID ranges and should be merged once both PRs land.
