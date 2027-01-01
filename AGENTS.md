# OR agent instructions
> **2026-12-01 owner decision ([V1 §24](docs/specification/V1.md#frontend-review-candidate)):** a full frontend *review candidate* may be developed and tested on an isolated branch/local stack before Or's final visual approval. This supersedes the "no frontend before approval" rule below for the review candidate only; production release, real data, payments and live sends remain blocked.

Read [V1](docs/specification/V1.md), [traceability](docs/specification/requirements-traceability.md), [PRODUCT](PRODUCT.md), [DESIGN](DESIGN.md), [research index](docs/research/INDEX.md), [anti-slop](docs/design/anti-slop-workflow.md) and [delivery plan](docs/plans/v1-delivery.md) before changes.
- Owner-approved backend-first: after backend design/security review, infrastructure and UI-independent backend implementation/testing in isolated development/staging are authorized. No product frontend implementation until full UI/UX and client/owner approval are recorded; no public production release or real client data before full release approval. Unresolved business/medical policies must not be invented. All original V1 requirements mandatory; no partial release.
- Reuse First: source/revision/license/ownership, compare existing Engineering OS/Tori/Portfolio resources and tests, adapt and verify; no secrets or customer data. Tool manifest is selection, not runtime qualification.
- Design: operate mode, premium craft, responsive both roles, no yellow medical report backgrounds, text+icon, real human copy, accessible states, safe adherence and original optional sound. No dark patterns or unsafe incentives. Apply anti-slop workflow, evidence and physical device checks.
- Keep private full-value ENV outside Git, only empty example and non-secret inventory committed. Public repo currently; no sensitive additions. Separate client ownership and least privilege.
- Every change records requirement IDs, rationale, sources, tests and actual evidence; no claimed pass without execution. Research hypotheses are not validated product impact. Preserve original.md; reconcile current decisions in V1 first, update related docs in same change.

- Mandatory legal workstream: read [L01–L24](docs/legal/master-spec.md), [research/reuse](docs/legal/research-and-reuse.md), [backend handoff](docs/legal/backend-handoff.md). No reuse of Tori legal identity/retention/policies; no live activation before applicable legal, medical, consumer and privacy policy approvals. L24 blocks production; design approval still blocks frontend. Correct medical certificate recency vs annual renewal only after scope review, never infer approval from docs.

- Legal responsibility split: [O01–O16](docs/legal/or-owner-actions.md) client decisions/evidence; [E01–E14](docs/legal/engineering-completion.md) team implementation/tests, Tori reuse-first; [draft package](docs/legal/draft-package.md) not public legal text. Do not wait on client for independent backend work. Unapproved policy is disabled; no real data, no frontend before design approval, no release until L24.

- Product Intelligence: read [A01–A10](docs/design/product-intelligence-implementation.md), [telemetry](docs/design/product-telemetry-proposal.md), [EOS shared contract](https://github.com/yotamfried-ux/Engineering-OS/tree/main/templates/analytics-platform/product-intelligence). Local authoritative paid conversion and consented marketing; no cross-project user-level data or OR client contacts, no collection/export until review. O17/E15 separate owner approval and implementation. Backend-first synthetic only; no frontend yet. Use [Figma handoff](docs/design/figma-to-frontend-handoff.md), [manifest](docs/design/figma-handoff-manifest.json) and [UX measurements](docs/design/ux-task-paths.json); no fabricated time data or full UX pass.

- Business V1 [B01–B10](docs/specification/business-owner-controls-and-reports.md): owner-controlled versioned settings, scoped booking restrictions, packages/expiry, independent reports and payment preparation. Adapt Tori code AND tests, preserve rights and price history; no expenses/profit or actual payment activation. 
- [SEC01–SEC10](docs/security/security-qualification-plan.md) mandatory staged security and independent adversarial verification before launch, only authorized isolated synthetic targets. Don't run mockup scans or claim security from unrun tests. 
- [UI/UX learning](docs/design/ui-ux-learning.md), [133-screen manifest](docs/design/figma-handoff-manifest.json) and [handoff](docs/design/figma-to-frontend-handoff.md) guide design completion and reuse. Semantic native components, actual controls/states and responsive rules before UI approval; implementation via Figma MCP after approval.
- Direct server-to-server EOS aggregate API is mandatory capability (A07/B10); qualify synthetic integration before release, actual collection/export only after separate owner/privacy approval. No raw records/identifiers, no fallback to direct DB access.

- B11–B15: [customer management and private Excel exports](docs/specification/customer-management-and-excel-export.md). Reuse Tori code and tests where suitable, never infer payments from visits. Authorize and audit owner-only export, no health/media/chat or customer files sent to EOS. Read exact UX evidence; no simulated success as actual download.

- V4 owner-approved information architecture: read [workspace V4](docs/design/workspace-v4.md) and [legacy-to-context map](docs/design/workspace-v4-manifest.json). Do not equate Figma frame count with production routes; one identity/list/profile, six coach destinations + secondary settings, local tabs/filters/states, all R/N/B/A/L/SEC requirements preserved. Every new route needs a user-job justification and SUX acceptance evidence. No frontend approval implied; no duplicate backend domain.

Mandatory legal workstream: read [L01–L24](docs/legal/master-spec.md), [research/reuse](docs/legal/research-and-reuse.md), [backend handoff](docs/legal/backend-handoff.md). No reuse of Tori legal identity/retention/policies; no live activation before applicable legal, medical, consumer and privacy policy approvals. L24 blocks production; design approval still blocks frontend. Correct medical certificate recency vs annual renewal only after scope review, never infer approval from docs.

- Legal responsibility split: [O01–O16](docs/legal/or-owner-actions.md) client decisions/evidence; [E01–E14](docs/legal/engineering-completion.md) team implementation/tests, Tori reuse-first; [draft package](docs/legal/draft-package.md) not public legal text. Do not wait on client for independent backend work. Unapproved policy is disabled; no real data, no frontend before design approval, no release until L24.

- Product Intelligence: read [A01–A10](docs/design/product-intelligence-implementation.md), [telemetry](docs/design/product-telemetry-proposal.md), [EOS shared contract](https://github.com/yotamfried-ux/Engineering-OS/tree/main/templates/analytics-platform/product-intelligence). Local authoritative paid conversion and consented marketing; no cross-project user-level data or OR client contacts, no collection/export until review. O17/E15 separate owner approval and implementation. Backend-first synthetic only; no frontend yet. Use [Figma handoff](docs/design/figma-to-frontend-handoff.md), [manifest](docs/design/figma-handoff-manifest.json) and [UX measurements](docs/design/ux-task-paths.json); no fabricated time data or full UX pass.

- Business V1 [B01–B10](docs/specification/business-owner-controls-and-reports.md): owner-controlled versioned settings, scoped booking restrictions, packages/expiry, independent reports and payment preparation. Adapt Tori code AND tests, preserve rights and price history; no expenses/profit or actual payment activation. 
- [SEC01–SEC10](docs/security/security-qualification-plan.md) mandatory staged security and independent adversarial verification before launch, only authorized isolated synthetic targets. Don't run mockup scans or claim security from unrun tests. 
- [UI/UX learning](docs/design/ui-ux-learning.md), [133-screen manifest](docs/design/figma-handoff-manifest.json) and [handoff](docs/design/figma-to-frontend-handoff.md) guide design completion and reuse. Semantic native components, actual controls/states and responsive rules before UI approval; implementation via Figma MCP after approval.
- Direct server-to-server EOS aggregate API is mandatory capability (A07/B10); qualify synthetic integration before release, actual collection/export only after separate owner/privacy approval. No raw records/identifiers, no fallback to direct DB access.

- B11–B15: [customer management and private Excel exports](docs/specification/customer-management-and-excel-export.md). Reuse Tori code and tests where suitable, never infer payments from visits. Authorize and audit owner-only export, no health/media/chat or customer files sent to EOS. Read exact UX evidence; no simulated success as actual download.

- Mandatory legal workstream (2026-12-01): read [L01–L24](docs/legal/master-spec.md), [research/reuse](docs/legal/research-and-reuse.md), [backend handoff](docs/legal/backend-handoff.md). These supplement V1. No reuse of Tori legal identity/retention/policies; no live activation before applicable legal, medical, consumer and privacy approvals. L24 blocks production; design approval still blocks frontend. Address medical certificate recency vs annual renewal only after scope review.

- Use the [active V4 inventory](docs/design/workspace-v4-review-inventory.json) and [client review](docs/design/client-review-v4.md), not old pending counts. Structural review is not runtime or client approval. Read the [Engineering OS lesson](https://github.com/yotamfried-ux/Engineering-OS/blob/main/lessons-learned/product-experience/simple-front-smart-backstage.md). Public source and synthetic fixtures permitted by owner; never commit actual secrets or customer data.

## UI/UX quality non-regression (mandatory, 12.12.2026)

Client-requested changes must not unintentionally reduce previously achieved UI/UX quality, animation quality, usability, accessibility, performance or functionality. Every substantial frontend change must preserve or improve the established quality baseline, except where a documented explicit requirement necessitates a trade-off. Future design changes must include appropriate visual and interaction regression verification. Do not treat matching a color palette as sufficient design fidelity.

- Baseline and recovered principles: `docs/specification/V1.md` §29. Before shipping a frontend change, capture before/after at 320/375/390/430/768/1024/1440/1920, rerun the landing E2E, axe-wide and Lighthouse, and record any trade-off with the explicit requirement that forced it.

## Forms never fail silently (owner requirement, 24.12.2026)

A press on any button either works or goes back to the first thing that is missing, with a small note beside it; the next press leads to the next one. Required fields carry a small star. Keep it quiet: no bars, counters or bold warnings. `src/components/required-guide.tsx` does this for the whole application:

- Mark required fields with `required` (also in a `noValidate` form), and a group of tick boxes with `<fieldset data-require-one>`.
- Do not disable a button because something is not filled in yet. Give it `data-needs="<id of the field, form or button that comes first>"`, and keep the handler and the server refusing as before. `disabled` is for work in progress or a choice that does not exist.
- Cover a new form in `tests/e2e/required-fields.spec.ts`.

A value the server refuses is named at its own field (`guideTo`), not in a general message. Every reason the database raises has a Hebrew text in `src/lib/rpc.ts`; `tests/error-messages.test.ts` fails when one is missing.

## Mandatory Infrastructure Rules (All AI Agents)

1. **Read `INFRASTRUCTURE.md` and `docs/infrastructure/manifest.json` first** before planning or implementing any task.
2. **Determine the target environment** (local, CI, staging `or-review-staging`, or production) before running commands.
3. **Verify infrastructure facts** against live GCP (`or-review-client`) when docs appear contradictory.
4. **Use only verified GCP infrastructure** (`Cloud Run`, `Cloud SQL PostgreSQL 15`, `Secret Manager`, `Cloud Build`).
5. **NEVER initialize Supabase or Vercel.** Both are retired for OR-system. Historical `supabase/migrations/*.sql` files are retained as PostgreSQL schema migrations, NOT an instruction to use hosted Supabase.
6. **Never assume infrastructure from another project** applies here (`or-review-client` is 100% isolated).
7. **Use correct verification/deployment commands:** `npm test`, `npm run typecheck`, `npm run build`, `npm run check:inventory`, and `gcloud` targeting `or-review-client`.
8. **Respect the Zero Local Projects policy:** prefer remote environments, GitHub APIs, and GCP over local heavyweight stacks.
9. **Update `INFRASTRUCTURE.md` and `docs/infrastructure/manifest.json`** whenever infrastructure changes.
10. **Escalate genuine unresolved infrastructure contradictions** rather than guessing.

## Cloud cost rules
- The owner's limit is 25 USD a month for all cloud projects together.
- Quick tests run in the worktree. Full tests run in GitHub Actions, which is free for this public repo.
- Cloud Build uses the default machine only. Never set `machineType`, and never pass `--machine-type`.
- Run a full build once, when the change is ready, not after every small edit.
- No new always-on service or database server without the owner's approval.
- Never drop a test, a schedule or a feature to save money.
