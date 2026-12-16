# Remaining Implementation Roadmap (Sanitized)

Recovered and sanitized from `.bridge/roadmap_checklist.md` and `.bridge/P1_BRIEF.md`.

## Completed / Superseded
- `[x]` **R-00** *(SUPERSEDED)*: Old Supabase verification fix.
- `[x]` **R-00b**: Cloud Build `postgres:15` verification pipeline (`8f97823`–`51b9dc3`, needs FULL run verification).
- `[x]` **R-00c-1 / R-00c-2 / R-00c-sec**: Cloud SQL `pg` client, `auth.*` tables, `scrypt`, `or_session` cookie, login/logout/reset (`bd1c95e`–`610889d`).
- `[x]` **R-01 / R-02** *(on `codex/or-p1-review` `44183b1`)*: Design tokens + landing page structural/content rebuild.

## Remaining Active Requirements
1. **Finish R-00c-3 / R-00c-4 (Cloud SQL Cutover):** Migrate remaining ~40 `src/` files and 4 `tests/` files off Supabase (`src/proxy.ts`, `src/app/review/actions.ts`, `src/app/auth/callback/route.ts`, `src/app/api/v1/{leads,media,landing}`, `src/app/api/internal/jobs`, `src/lib/{chat,onboarding}`, `src/components/{chat,health}/actions.ts`, `src/app/(public)/*`, `src/app/(coach)/*`, `src/app/(trainee)/*`). Remove `src/lib/supabase/*`, `src/server/supabase.ts`, and `@supabase/*` dependencies. *(See `docs/handoff/patches/035-T032-cloudsql-remaining-32files.patch` and `uncommitted-trainee-cloudsql-wip.patch`.)*
2. **R-00d (Docs/Config Cleanup):** Remove `vercel.json` refs, update `.github/workflows/backend.yml` to `postgres:15`, update `package.json` scripts (`test:db`, `db:reset`, `review:seed`, `types:db`) to plain `psql`/`pg`, update `docs/architecture/verification.md` & `docs/security/env-inventory.md` (do not touch `.env*`).
3. **R-03 (Coach Today Rebuild):** Match `design/references/or-momentus-2026-12-11.html` (dashboard, attention queue, week matrix, nav).
4. **R-04 (Assets & Logo):** Integrate `public/or/logo.png` across header/login/landing; replace `placehold.co` assets with authorized/documented assets.
5. **R-05 (Plans & Packages V2 + Bio):** Wire `ONLINE BASIC`, `ONLINE PREMIUM`, `PRIVATE`, `SHARED` entitlements, follow-up rules, and bio to versioned settings.
6. **R-06 (New-Trainee Onboarding):** Full questionnaire parts א–ו, conditional fields, signature, health gate.
7. **R-07 (Welcome Messages & Walkthrough):** Exact BASIC/PREMIUM welcome messages (once-only auto-show, dismissible, reopenable) + interactive skippable/reopenable guided tour.
8. **R-08 (Check-ins & Measurements/Photos):** Monthly + PREMIUM-only weekly check-ins, 3 technique videos/week limit, pain/low-score coach alerts (no autonomous medical diagnosis), measurements + front/side/back photos + graphs.
9. **R-09 (Coach Defaults, Templates & Deload):** Program defaults (reps/rest/sets/RIR), template library (Full Body, Upper/Lower, PPL, Strength, Hypertrophy, Beginner, Home/Gym), Deload configurable intervals + draft/approval workflow.
10. **R-10 (Versioned Policy Settings):** Cancellation >48h; freeze 3mo<=7d, 6mo<=14d (approval); termination 14 business days; Sun–Thu 10:00–22:00, Fri to 14:00; 48h working-day SLA; Israel timezone; immutable signed agreements.
11. **R-11 (Remaining Screens Parity):** Auth, client management/profiles, program builder, exercise library, calendar, messaging, reports, settings, trainee home, workout execution, progress, account, dialogs/loading/empty/error states.
12. **R-12 / R-13 (Palette Purity & Audits):** Remove any leftover prototype/host refs; update color-audit to Momentus palette without weakening contrast/status checks.
13. **R-14 / R-15 / R-18 / R-19 (Manifest, Traceability, Content Checks, Visual Diff):** Asset manifest, atomic coverage matrix in `docs/specification/requirements-traceability.md`, automated Hebrew content completeness tests, Playwright screenshots vs `design/references/or-momentus-2026-12-11.html` at `320..1920`, and E2E journeys A–I.
14. **R-17 (Private GCS Media Storage):** Storage adapter + signed upload/read URLs + PostgreSQL metadata + coach/trainee isolation (request GCP bucket provisioning separately when ready).

## Account experience and self-service (V1 §31, 13.12.2026)
- `[x]` **R-20**: One login, role routing from server permissions, trainee self-registration with email verification (gated, default closed), "החשבון שלי" for both roles, trainee authenticator, temporary-password expiry, service-pending state.
- `[ ]` **R-21 (Operator)**: Verify the Resend sending domain and set `RESEND_API_KEY` / `EMAIL_FROM` on Cloud Run. Then, after owner and legal approval plus an approved privacy notice, set `PUBLIC_REGISTRATION=on` (`docs/handoff/account-runbook.md`).
- `[ ]` **R-22 (Future, spec only)**: Subscriptions and payments. A verified provider event creates or extends a `membership`; renewal, cancellation and invoices go through a provider chosen by Or. Prices are set by Or. Nothing is implemented until the provider and the legal terms are approved.
