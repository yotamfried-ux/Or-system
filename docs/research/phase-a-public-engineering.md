# Phase A — Public-source engineering research and project workflow
Status: PARTIAL — public discovery complete; private requirements, authorized product walkthrough, reusable-code qualification and final tool activation are not complete. Historical phase A gate: no development before design approval. Superseded by owner-approved backend-first decision; current gates in V1.

## Guiding principle: Reuse First
Search Engineering-OS and previously owned projects before building any component. Prefer a verified compatible implementation, then adapt an existing template, then use a maintained dependency, then write new code. Reuse tests alongside code. Every adoption records source path and pinned revision, license/ownership, dependency/security compatibility, modifications, focused tests, and evidence. Never copy production credentials, data, brand assets, or customer-specific configuration. Public repository visibility does not establish a third-party license. No private client specification is published here.

## Phase gates
A: source-based requirements and reference-product study, asset inventory and evidence gaps.
B: privacy review, approved source snapshots, project tool manifest, installation status evidence, reusable-code candidate inventory.
C: architecture ADRs and module map; separately plan frontend and backend.
D: contracts, SQL migrations and RLS, data lifecycle, reliability, acceptance scenarios, screen inventory.
E: three directional Figma concepts, chosen design tokens/components, complete adaptive screen flows and exceptional states, clickable prototypes; owner and client approval recorded.
F: final approved specification, implementation plan, traceability matrix, then TDD implementation in small reviewed changes. Historical gate, superseded by V1 backend-first decision; isolated backend scaffolding and development/staging provisioning allowed after backend planning/security review.

## Public Engineering-OS sources inspected
Repository: https://github.com/yotamfried-ux/Engineering-OS
| Source path | Blob | Project use |
|---|---|---|
| README.md | 45787e1ddc0a9ebd69963bc77f36285d0183ea42 | Knowledge library, not a runtime |
| docs/GETTING-STARTED.md | 19d12675ac4dd502bcd6e9ab647a28edc6695a0c | Durable tool manifest and idempotent setup |
| capability-registry/ROUTING-MAP.md | 1a4521f5468783a28269f19617a2d0a293bf63b1 | Discovery |
| capability-registry/INSTALL-PROFILES.json | eb9a937838bec314ac5ac4b52f1d44e862baed4a | Tool registry |
| docs/architecture-guides/web/modular-monolith.md | b5e6181b751dc613e2459d3f5eac5b72fd759ff1 | Proposed architecture |
| patterns/testing/FAST-PATH.json | d6f6e990d994fb73e667ad96ee68194aa697b66e | Test selection |
| patterns/security/web-app-seven-basics.md | 858b2fac0dec7cd48ce4eca617e621d99928fab0 | Security negative tests |
| docs/ui-ux/EXPERIENCE-ROUTING.md | 0fb1e0a5ec26c9d161238beec79393e326746f4e | Three visual directions, flows, states, quality gate |
| docs/ui-ux/agent-design-tools-five-reel.md | 7809126dd8a4db6c3dcdfa2cd98fa33a237a7dd2 | Component discovery and evaluation |
| docs/legal-compliance/APPLICABILITY-AND-ROUTING.md | 1ae4c3bee5efb6662efe956c3dfc9a9f84b40ad2 | Applicability triage, specialist review |
Additional inspected templates: templates/web-application/README.md, templates/admin-dashboard/README.md, templates/crm-system/README.md, templates/testing/examples/web-full-stack.md, docs/product-experience/ui-library-candidates-2026.md.
Reverse-engineering references: external-skills/universal-reverse-engineering/README.md and external-skills/claude-reverse-engineering/README.md. Both are runtime-unqualified and share the same skill name; activate separately only for authorized analysis. Use public behavior and evidence-first hypothesis ledger, not hidden endpoints, bypass or proprietary code copying.

## Public prior-project candidates (not imported or tested)
Appointment-scheduling-system:
- package.json (29837af1ef0da6e9eeb0eb4efb3790213033bf89): Next/React, TypeScript, Supabase SSR, Zod, React Hook Form, Vitest, Playwright, axe, fast-check, pgTAP CLI.
- lib/auth/session.ts (eb2d6b30d080220fee015a0a996d1283694493f5): per-request session, MFA and versioned legal gates. Adapt role and policy rather than copy blindly.
- app/api/jobs/outbox/route.ts (c86a9ebd62eea2c2c2c2ef76403859043af8e9d1): cron authorization, job heartbeat, outbox pattern, concurrent claim design. Review full service and SQL before adoption.
- .github/workflows/ci.yml (2d6f6b45d1ac223e4321bdc428f56adfc39130a0): pinned CI actions, static checks, secret canary, real local Supabase E2E, DB tests. Adapt service exclusions and fail-closed test handling; do not reuse a job that masks errors.
Cost_Managment/package.json (26a2528bcfcf9c84e1224f626a3dccf8f1c357a6): charting, Hebrew font, Playwright and axe candidates.
No prior-project data, code or secrets copied. Review permission to reuse and deliver code to the client before adoption.

## Proposed stack and verification
Next.js + React + TypeScript modular monolith; Supabase PostgreSQL, Auth, private Storage, optional Realtime; Vercel deployment; independent project credentials and billing; SQL migrations as source of truth. Separate frontend and backend module contracts without requiring two deployable services. Exact dependency versions chosen after compatibility/security review.
Recommended tool candidates from Engineering-OS: superpowers, rtk, graphify, ui-ux-pro-max, impeccable, shadcn-mcp, playwright-mcp, chrome-devtools-mcp, cloudflare-security-audit; React Bits only for specific approved interactions, 21st-mcp conditional. These are recommendations, not active installations.
Test layers: Vitest business rules, pgTAP database and RLS, integration against disposable Supabase including Auth and Storage, Playwright desktop/mobile with real side-effect assertions, axe and manual RTL/accessibility, concurrency/idempotency, offline/reconnect, dependency and secret scans, backup/restore drill. No tests run against an unbuilt app.

## Ownership and handover
Dedicated GitHub repo, Supabase project/org and Vercel project/team. Prefer client-owned accounts with developer invited as collaborator; otherwise verify transfer prerequisites, target plan and billing, integrations, env secrets, domain/DNS, storage backups, scheduled jobs, email and observability. Never commit credentials. Document restore and redeploy from a clean checkout; verify actual transfer using synthetic test data, then rotate credentials/revoke developer access as agreed.
Official transfer references: https://supabase.com/docs/guides/platform/project-transfer and https://vercel.com/docs/projects/transferring-projects.
