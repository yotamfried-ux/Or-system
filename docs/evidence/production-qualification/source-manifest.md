# Independent source intake, 2026-12-14

Reviewed from `57771e346965fb9ec5750fd57c19d80c8ebc0755`. The historical table below remains a discovery aid only. The infrastructure manifest's undeployed label conflicts with a successful health response. The current release baseline is recorded in [independent results](independent-results.md).

| Authorized input | Retrieved text SHA-256 |
|---|---|
| Client feedback, Dec 5 | `3bbcc0993249b06b8dec510d126ea1cd97e93e742dfe582653432c38d746c4d2` |
| Landing requirements, Dec 12 | `7d6b84ead362535f540927abd283f8d9424e56b8aa9ac362d439116697da41cc` |
| Measurement guide, Dec 10 | `8f4f9e472aeac1a85920b8f02480ef5ce2f7092ae456421787b54ba2f154f731` |
| Updated terms, Nov 30 | `78455b37b02bb69104f44394a041f4e1070136375d0c678182c2f375c77308b6` |

The authenticated connector returned all four documents. Digests describe extracted text, excluding images and formatting. The December 12 DOCX has 108 paragraphs, no tables and 11 embedded images. The seven supplied original photographs are present. Visual and paragraph-level reconciliation remains open. The December 11 professional DOCX remains unresolved following the Drive name search. Do not infer approval or replace missing material.

Assignment text SHA-256 `c7de097062a61d4cfa74f677373a063f2c488c5562b03b2d76eefb7e0b66c5b1`. [Indexed local files](source-index.json) capture the initial file inventory. Indexing alone provides no acceptance evidence.

## Historical inventory

# Authoritative Source Manifest & Precedence Rules

- **Generated:** 2026-12-13
- **Baseline Commit:** `main` (`7906fb7` / post-PR #33 & #36)
- **Master Contract:** [`docs/specification/production-qualification-master.md`](../../specification/production-qualification-master.md)

## 1. Precedence & Conflict-Resolution Rules
1. **Latest explicit owner decision supersedes earlier conflicting text** (e.g., 13 Dec 2026 unified login / trainee self-registration / personal settings supersedes earlier invite-only-with-no-self-registration; 12 Dec 2026 landing-page DOCX & palette `#F5F5F5` / `#222222` / `#DCE8F8` / `#D8E95E` supersedes obsolete carousel/palette).
2. **Silence is not cancellation:** an original requirement not mentioned again remains **ACTIVE** unless explicitly superseded or deferred (e.g., payments/subscriptions are explicitly `DEFERRED`).
3. **Code/UI presence is not proof:** every active requirement must have an acceptance test and observed runtime evidence.
4. **Allowed outcomes:** `PASS`, `FAIL`, `PARTIAL`, `BLOCKED`, `NOT_TESTED`, `NOT_APPLICABLE` (with justification), `DEFERRED` (explicit scope decision).

## 2. Authoritative Source Files (49 files across `docs/specification`, `docs/legal`, `docs/security`, `docs/handoff`)

| Path | Bytes | Lines | SHA256 (12) | Category |
|---|---:|---:|---|---|
| `docs/specification/production-qualification-master.md` | 31816 | 96 | `422385e8dd90` | Master Qualification Contract |
| `docs/specification/original.md` | 10051 | 83 | `dd99551fb153` | Original Training App Spec (R01–R30) |
| `docs/specification/V1.md` | 92109 | 433 | `b7da1e9815b2` | Canonical V1 Spec |
| `docs/specification/requirements-traceability.md` | 27394 | 189 | `c8f047369c62` | Canonical Traceability Matrix |
| `docs/specification/business-owner-controls-and-reports.md` | 13031 | 31 | `82a5ca58bc24` | Owner Controls & Reports (B01–B10) |
| `docs/specification/customer-management-and-excel-export.md` | 8420 | 18 | `bdf80b048bdc` | Customer Mgmt & Excel Export (B11–B15) |
| `docs/specification/frontend-benchmark-qualification.md` | 21017 | 63 | `357d1d981fe6` | Frontend Benchmark & UX |
| `docs/specification/content-coverage-audit.md` | 3375 | 27 | `3f1f0672d513` | DOCX Content Coverage Audit |
| `docs/specification/client-source/check-in-specification.md` | 1740 | 24 | `96cad803aed1` | Client Check-in Spec |
| `docs/specification/client-source/feature-specification-part-3.md` | 3051 | 27 | `819347238a55` | Client Feature Spec Part 3 |
| `docs/specification/client-source/measurement-guide.md` | 4933 | 36 | `1dbb3e3bea2f` | Measurement Guide |
| `docs/specification/client-source/onboarding-questionnaire.md` | 15770 | 107 | `996240802f17` | Onboarding A–F Questionnaire |
| `docs/specification/client-source/plans-and-packages-v2.md` | 4801 | 43 | `259dcafa16ab` | Packages V2 (BASIC/PREMIUM/PRIVATE/SHARED) |
| `docs/specification/client-source/updated-terms.md` | 5232 | 16 | `4104c1daec81` | Updated Business Terms V2 |
| `docs/specification/client-source/welcome-messages-v2.md` | 3219 | 19 | `4e45d5160011` | Welcome Messages V2 |
| `docs/specification/client-source/landing-2026-12-12/README.md` | 6372 | 49 | `db598af20d5c` | Dec 12 Landing Update |
| `docs/specification/client-source/landing-2026-12-12/landing-update-source-text.md` | 10125 | 166 | `8d8cc985796b` | Dec 12 Landing Source Text |
| `docs/specification/client-source/landing-2026-12-12/originals/landing-update-original.docx` | 1807440 | binary (11 media, 1697 runs) | `9e88a3b70f67` | Original 7-page DOCX + embedded screenshots |
| `docs/specification/client-source/landing-2026-12-12/originals/01-dumbbell-mirror.jpeg` | 769858 | binary | `71f0759d88af` | Original Photo 01 |
| `docs/specification/client-source/landing-2026-12-12/originals/02-mirror-portrait.jpeg` | 438188 | binary | `a4331a67ed10` | Original Photo 02 |
| `docs/specification/client-source/landing-2026-12-12/originals/03-black-white-barbell.jpeg` | 508710 | binary | `993a4da89d9d` | Original Photo 03 |
| `docs/specification/client-source/landing-2026-12-12/originals/04-seated-portrait.jpeg` | 397524 | binary | `641a9f5ca36b` | Original Photo 04 |
| `docs/specification/client-source/landing-2026-12-12/originals/05-side-portrait.jpeg` | 279155 | binary | `a03d903d7a0e` | Original Photo 05 |
| `docs/specification/client-source/landing-2026-12-12/originals/06-barbell-squat.webp` | 272516 | binary | `6fd58dd410ea` | Original Photo 06 |
| `docs/specification/client-source/landing-2026-12-12/originals/07-dumbbell-portrait.webp` | 129118 | binary | `4e7e7c48dbe1` | Original Photo 07 |
| `docs/specification/client-source/landing-2026-12-12/originals/SHA256SUMS.txt` | 735 | 9 | `dc6a0574db66` | Photo & DOCX Checksums |
| `docs/legal/backend-handoff.md` | 4246 | 18 | `a2d21b859894` | Legal Backend Handoff |
| `docs/legal/data-inventory.md` | 30502 | 251 | `834bc6143799` | Per-field Data Inventory (79 tables, 127 fns) |
| `docs/legal/draft-package.md` | 9295 | 43 | `0a7993e8b020` | Legal Drafts |
| `docs/legal/engineering-completion.md` | 12680 | 61 | `2b115122227b` | Legal Engineering (E-series) |
| `docs/legal/master-spec.md` | 20317 | 56 | `62d9fe312071` | Legal Spec (L01–L24) |
| `docs/legal/or-owner-actions.md` | 11669 | 32 | `5d8f57d92581` | Owner Legal Actions (O01–O16) |
| `docs/legal/research-and-reuse.md` | 8653 | 32 | `a75bcf4b11c8` | Legal Research & Reuse |
| `docs/security/env-inventory.md` | 5554 | 34 | `19d716e259a6` | Environment & Secrets Inventory |
| `docs/security/security-qualification-plan.md` | 8337 | 25 | `053bda5049c4` | Security Plan (SEC01–SEC10) |
| `docs/security/threat-model.md` | 4817 | 41 | `435526e58ac9` | Threat Model |
| `docs/handoff/cicd-release-workflow.md` | 6035 | 82 | `d8baf94c70f9` | CI/CD Release Workflow |
| `docs/handoff/CODEX_HANDOFF.md` | 9326 | 116 | `4308e651333b` | Codex Handoff |
| `docs/handoff/illustrative-imagery.md` | 1059 | 17 | `18812f198323` | Illustrative Imagery |
| `docs/handoff/instagram-ready-report.md` | 12543 | 108 | `8f9a7f8dcd00` | Instagram-Ready Report |
| `docs/handoff/owner-account.md` | 7339 | 89 | `ccebd7848a86` | Owner Account Runbook |
| `docs/handoff/parallel-integration-contract.md` | 8729 | 130 | `0ef4ef3253ff` | Parallel Integration Contract |
| `docs/handoff/patches/004-T004-coach-today.patch` | 4184 | patch | `8d9d536351bc` | Patch 004 |
| `docs/handoff/patches/035-T032-cloudsql-remaining-32files.patch` | 102264 | patch | `fa2d96d321dc` | Patch 035 |
| `docs/handoff/patches/uncommitted-trainee-cloudsql-wip.patch` | 45236 | patch | `8077d22e8384` | Patch WIP |
| `docs/handoff/remaining-roadmap.md` | 4010 | 26 | `0ea610d06d1f` | Remaining Roadmap |
| `docs/handoff/security-review.md` | 2357 | 23 | `ee00066c5294` | Security Review |
| `docs/handoff/source-inventory.md` | 2549 | 33 | `030d82140d7b` | Source Inventory |
| `docs/handoff/verification-status.md` | 1387 | 14 | `c3c78d257e32` | Verification Status |
