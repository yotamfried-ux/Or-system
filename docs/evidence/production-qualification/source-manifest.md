# Authoritative Source Manifest & Precedence Rules

- **Generated:** 2026-12-13
- **Baseline Commit:** `main` after PR #30 merge
- **Master Contract:** [`docs/specification/production-qualification-master.md`](../../specification/production-qualification-master.md)

## 1. Precedence & Conflict-Resolution Rules
1. **Latest explicit owner decision supersedes earlier conflicting text** (e.g., 13 Dec 2026 unified login / trainee self-registration / personal settings supersedes earlier invite-only-with-no-self-registration; 12 Dec 2026 landing-page DOCX & palette `#F5F5F5` / `#222222` / `#DCE8F8` / `#D8E95E` supersedes obsolete carousel/palette).
2. **Silence is not cancellation:** an original requirement not mentioned again remains **ACTIVE** unless explicitly superseded or deferred (e.g., payments/subscriptions are explicitly `DEFERRED`).
3. **Code/UI presence is not proof:** every active requirement must have an acceptance test and observed runtime evidence.
4. **Allowed outcomes:** `PASS`, `FAIL`, `PARTIAL`, `BLOCKED`, `NOT_TESTED`, `NOT_APPLICABLE` (with justification), `DEFERRED` (explicit scope decision).

## 2. Authoritative Source Files (49 files in `docs/specification`, `docs/legal`, `docs/security`, `docs/handoff`)

| Path | Bytes | Lines | SHA256 (12) | Category |
|---|---:|---:|---|---|
| `docs/specification/production-qualification-master.md` | — | 801 | PR #30 | Master Qualification Contract |
| `docs/specification/original.md` | — | — | `see repo` | Original Training App Spec (R01–R30) |
| `docs/specification/V1.md` | — | — | `see repo` | Canonical V1 Spec |
| `docs/specification/requirements-traceability.md` | — | — | `see repo` | Canonical Traceability Matrix |
| `docs/specification/business-owner-controls-and-reports.md` | 13031 | 31 | `82a5ca58bc24` | Owner Controls & Reports (B01–B10) |
| `docs/specification/customer-management-and-excel-export.md` | — | — | `see repo` | Customer Mgmt & Excel Export (B11–B15) |
| `docs/specification/frontend-benchmark-qualification.md` | — | — | `see repo` | Frontend Benchmark & UX |
| `docs/specification/content-coverage-audit.md` | — | 26 | `see repo` | DOCX Content Coverage Audit |
| `docs/specification/client-source/check-in-specification.md` | 1740 | 24 | `96cad803aed1` | Client Check-in Spec |
| `docs/specification/client-source/feature-specification-part-3.md` | 3051 | 27 | `819347238a55` | Client Feature Spec Part 3 |
| `docs/specification/client-source/measurement-guide.md` | 4933 | — | `see repo` | Measurement Guide |
| `docs/specification/client-source/onboarding-questionnaire.md` | 15770 | — | `see repo` | Onboarding A–F Questionnaire |
| `docs/specification/client-source/plans-and-packages-v2.md` | 4801 | — | `see repo` | Packages V2 (BASIC/PREMIUM/PRIVATE/SHARED) |
| `docs/specification/client-source/updated-terms.md` | 5232 | — | `see repo` | Updated Business Terms V2 |
| `docs/specification/client-source/welcome-messages-v2.md` | 3219 | — | `see repo` | Welcome Messages V2 |
| `docs/specification/client-source/landing-2026-12-12/README.md` | 6372 | — | `see repo` | Dec 12 Landing Update |
| `docs/specification/client-source/landing-2026-12-12/landing-update-source-text.md` | 10125 | 166 | `8d8cc985796b` | Dec 12 Landing Source Text |
| `docs/specification/client-source/landing-2026-12-12/originals/landing-update-original.docx` | 1807440 | - | `SHA256SUMS.txt` | Original 7-page DOCX |
| `docs/specification/client-source/landing-2026-12-12/originals/01..07` | 7 photos | - | `SHA256SUMS.txt` | Original Client Photos |
| `docs/legal/master-spec.md` | — | 55 | `see repo` | Legal Spec (L01–L24) |
| `docs/legal/draft-package.md` | — | 42 | `see repo` | Legal Drafts |
| `docs/legal/or-owner-actions.md` | — | 31 | `see repo` | Owner Legal Actions (O01–O17) |
| `docs/legal/engineering-completion.md` | — | 60 | `see repo` | Legal Engineering (E-series) |
| `docs/legal/data-inventory.md` | — | 249 | `see repo` | Per-field Data Inventory (79 tables, 127 fns) |
| `docs/security/security-qualification-plan.md` | — | 24 | `see repo` | Security Plan (SEC01–SEC10) |
| `docs/security/threat-model.md` | — | — | `see repo` | Threat Model |
| `docs/security/env-inventory.md` | — | — | `see repo` | Environment & Secrets Inventory |
