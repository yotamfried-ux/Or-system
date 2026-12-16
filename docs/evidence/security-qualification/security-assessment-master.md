# Momentus · Independent security qualification

**14 December 2026 · PARTIAL · No release approval**

[WP-S1 coordination](https://github.com/yotamfried-ux/Or-system/issues/31#issuecomment-7692512312) · [Draft PR #47](https://github.com/yotamfried-ux/Or-system/pull/47) · [Coverage and roles](security-coverage-matrix.md) · [Finding and remediation record](findings-register.json)

The first main observation was `20e513d584d395ac253468f2801a69f2e11463eb`. Tests started after #45 merged at `9a606a32067fd6bee199daa0c7b0668da47bc364`. The tested change is `de1f88972bbd95e534471e99d6d9f2eafc0198b9` on `security/daybreak-qualification`. Main subsequently reached `50d6b89e638a65f1d090d423452af7de80f10f93` via #46. Its only intervening difference was deployment job concurrency. Recheck the eventual merge tree.

A read-only production health response reported **ok**, API v1 and release `3bdd234eb814a11053d3e536105e8feb3fb5f925`. This does not establish the live image digest, revision, database state or control settings. All other application checks were isolated and synthetic. No deployment, account, registration, cloud permissions, live email or production data changes.

## Daybreak and review status

Daybreak bootstrap denied access and reported an ineligible workspace. GitHub access was separately confirmed. Daybreak connection state, environments, model choices, remaining allowance, credits and monitoring eligibility are unknown. No paid selection, scan, finding ID, run ID or monitoring change. Recheck setup from an eligible workspace. Do not treat this as a clean report.

One medium-priority preventive change is locally verified. No confirmed production disclosure. No other items are recorded in this limited pass. Overall severity totals, including the absence of critical or high findings, remain unverified. Independent security review and release reassessment remain required.

## Regression evidence

Cloud workspace, Node 24.22.3, npm 11.19.1, Next.js 16.4.6, Vitest 5.1.2, Playwright 1.63.0, PostgreSQL 15.18, pgTAP 1.2.0 and pg_prove 3.36. Fresh loopback-only clusters with generated secrets and synthetic users, runtime login with no inheritance, superuser or RLS bypass privileges. The database administrator bootstraps fixtures. The new SQL test switches session authorization to or_runtime and role to authenticated before checking active RLS. Application integration uses the runtime connection. No real recipients or provider credentials.

| Check | Evidence |
|---|---|
| Baseline | 68 unit, 11 review, 793 pgTAP, 14 integration, 3 registration and 24 selected browser checks passed. Five of seven newly introduced storage tests then failed as expected. |
| Patched build | npm ci, typecheck, build and check:inventory passed. The lockfile was unchanged. npm audit reported zero known advisories across all severities on this lockfile. |
| Unit and review | 75/75 Vitest, 11/11 review. Includes seven private storage tests. |
| Database | 805/805 across 23 files. Typed projection check covered 434 columns and 128 public procedures. Twelve new assertions cover media access and revocation. |
| Application | 14/14 first-password, isolation and export checks. 3/3 registration tests with a disposable local mail receiver, including concurrent verification. |
| Supplemental integration | 24/24 in the existing local integration runner with synthetic Google metadata, signing and Storage responses and a loopback EOS receiver. Includes overlapping tests. No provider result inferred. |
| Browser | 24/24 access-control, account-lifecycle and activation checks across mobile and desktop Chromium. |
| CI | [Run 49246446600](https://github.com/yotamfried-ux/Or-system/actions/runs/49246446600) passed secret-scan, fast-and-build, postgres-and-integration and ci-summary on the code PR before the evidence-only update. |

### Follow-up on the unchanged application tree

At `2a696f70d7bf7b286250917b4dc677eba69866b4`, [CI run 49247109888](https://github.com/yotamfried-ux/Or-system/actions/runs/49247109888) passed all four jobs. The complete browser suite passed 78/80. The two failures were the mobile and desktop versions of the real-storage case in `tests/e2e/review.spec.ts`. No disposable bucket was configured here. Both passed separately with simulated storage. Real Google Cloud Storage remains unverified. See the [coordination handoff](https://github.com/yotamfried-ux/Or-system/issues/31#issuecomment-7692875388).

**Q05.** On a freshly initialized disposable cluster, run `node --conditions=react-server --test tests/integration/runtime-pool.mjs` after the cluster helper has set the runtime password and both database URLs. The new standalone test uses the actual application pool with one connection. The parent test and all three subtests passed. They check that the same PostgreSQL backend serves both synthetic trainees, that each sees only its own profile, that transaction-local claims and roles clear after commit and rollback, and that queued service, anonymous and trainee contexts stay separate. No CI workflow changes.

**Q11.** `npm sbom --sbom-format=cyclonedx --package-lock-only` produced a CycloneDX 1.5 inventory covering 191 unique dependency versions including dev and optional packages. All component SHA-512 values matched the lockfile, and all 192 graph nodes including the root were reachable. The lockfile SHA-256 is `dbf2ff984c95d76618b8e561838a297297f7fe209dfbf4e828a25cdc58b503e3`. An initial npm 11.19.1 filtered export omitted 11 entries from the 117 non-development versions compared. Use the full export here. This checks metadata consistency only. The candidate image needs a separate inventory.

### Reproduction and patch risk

1. Use a disposable verification environment matching [CI](../../../.github/workflows/ci.yml). Run `npm ci`, `npm test`, `npm run test:review`, `npm run check:inventory`, `npm run typecheck` and `npm run build`. For a focused check run `npx vitest run tests/private-storage.test.ts`. Compare against the baseline with just this test added.
2. Use the existing PostgreSQL 15 verification container and `bash scripts/verify/cluster.sh schema`. Follow the isolated CI integration job for first-password, exports and isolation. Use only the separate loopback mail instance for registration. For browser checks use the built local review app with `npx playwright test --reporter=list --workers=2 access-control account-lifecycle activation`.
3. The supplemental provider simulation was a temporary local fixture. The committed, reproducible unit tests stub provider calls. The authoritative storage gate remains the existing Cloud Build integration stage with a dedicated disposable verification bucket. Confirm upload, object headers, binary equality, link expiry, withdrawal of access, deletion and orphan reconciliation there. Never point this test at a production bucket.
4. Multipart encoding and strict receipt validation may reject uploads if the service returns unexpected metadata. Test real supported sizes and formats before promotion. The patch preserves generation preconditions, the public upload path and the existing failure cleanup. Reverting the application patch would remove the new creation guarantee. Existing object metadata needs a separate operator review.

## Qualification delta for the shared ledger

This is an additive handoff to the [gate matrix](../production-qualification/gate-matrix.md) owner. No shared status is overwritten.

| Gate | Status | Evidence still needed |
|---|---|---|
| Q05 | PARTIAL | Runtime media and single-connection reuse tests passed. Complete the role and worker matrix across pool sizes. |
| Q08 | PARTIAL | Concurrent registration, workout revision and outbox checks passed. Booking, freeze and quota races remain. |
| Q09 | PARTIAL | Real isolated object service and elapsed expiry verification remain. |
| Q11 | PARTIAL | Full JavaScript lockfile inventory verified. Obtain independent findings, artifact SCA, CodeQL results, image SBOM, provenance and release-specific verification. |
| Q18 | PARTIAL | Inventory and personal export tests passed. Verify end-to-end deletion, re-deletion, retention, legal holds and restored-data handling. |
| Q19 | UNVERIFIED | Operator evidence for current live resources and effective access is absent. |

The infrastructure manifest still calls production undeployed. The master contract and health response indicate an active release. Treat project `or-review-client`, region `us-central1`, service `or-system`, instance `or-review-pg` and database `or_system_db` as documented identifiers pending a current read-only control-plane inventory. Verify effective IAM, WIF restrictions, operator and runtime separation, secret rotation, private bucket access, network exposure, backup restore and encryption, logging, alerting and registry permissions. No authenticated GCP tooling was available. Issue #35 records Gmail as the current operator path. Resend activation and live delivery are deferred.

## Release decision

| Status | Criteria |
|---|---|
| BLOCKED | DAYBREAK_BASELINE_SCAN_COMPLETE, FINAL_INTEGRATED_SECURITY_VERIFIED, SECURITY_QUALIFICATION_COMPLETE |
| PARTIAL | THREAT_MODEL_COMPLETE, ATTACK_SURFACE_INVENTORY_COMPLETE, ISOLATED_SECURITY_ENVIRONMENT_READY, SECURITY_REMEDIATION_COMPLETE, SECURITY_REGRESSION_SUITE_VERIFIED, CONTINUOUS_SECURITY_GATES_READY |
| UNVERIFIED | ADVERSARIAL_VERIFICATION_COMPLETE, CRITICAL_HIGH_FINDINGS_RESOLVED, CLOUD_SECURITY_REVIEW_COMPLETE |

For Antigravity, retain the existing history secret check, dependency audit, unit, pgTAP and integration gates. The new tests run through existing discovery. Reuse the candidate digest for the isolated GCS round trip, browser checks, image scan, SBOM and provenance verification. Require review of sensitive diffs, security results and unresolved severity decisions before promotion. Repeat against the merged SHA, digest, revision and migration ledger. No additional blocking threshold, CI change or monitoring was activated.

Reusable Engineering-OS pattern for review after provider verification — bind private response metadata to create-only writes, verify the service receipt before recording availability, and test the final object response separately from the link response. Pair access revocation checks with a positive same-user control. Keep client-specific evidence in this repository.
