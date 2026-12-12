# OR-SYSTEM — Canonical Codex Development Handoff

**Date:** 2026-12-12  
**Repository:** `yotamfried-ux/Or-system`  
**Recovery Branch:** `handoff/or-p1-recovered`  
**Codex Active Branch (Untouched):** `codex/or-p1-review` (observed at `44183b1274035c878f7bfd5f7fa9baae329afdce`)

---

## 1. Project Objective

Complete the **Or-system** fitness coaching web application for the client (Or) according to:
- Her authoritative HTML visual target: [`design/references/or-momentus-2026-12-11.html`](../../design/references/or-momentus-2026-12-11.html)
- Her original client review & specification: [`docs/specification/original.md`](../specification/original.md)
- The canonical V1 specification (§27, `OR-P1-01`–`OR-P1-10`): [`docs/specification/V1.md`](../specification/V1.md)
- All eight December 11, 2026 professional content files in [`docs/specification/client-source/`](../specification/client-source/) and [`public/or/logo.png`](../../public/or/logo.png)
- The verified Google Cloud infrastructure contract: [`INFRASTRUCTURE.md`](../../INFRASTRUCTURE.md)

**Ownership boundary:** Codex owns all further application code development. Antigravity/Claude autopilot loops have been stopped. Do not use the Claude-to-Antigravity bridge or autopilot loop.

---

## 2. Source-of-Truth Inventory

See [`docs/handoff/source-inventory.md`](source-inventory.md) for the complete file-by-file table. Key paths:
- **Authoritative HTML design:** `design/references/or-momentus-2026-12-11.html` (sanitized; no Gemini host scripts or tokens)
- **Original logo:** `public/or/logo.png` (18,172 bytes, recovered from client ZIP)
- **Original client spec:** `docs/specification/original.md`
- **V1 spec & traceability:** `docs/specification/V1.md`, `docs/specification/requirements-traceability.md`
- **Professional content (verbatim Hebrew, full tables):**
  - `docs/specification/client-source/plans-and-packages-v2.md`
  - `docs/specification/client-source/onboarding-questionnaire.md`
  - `docs/specification/client-source/welcome-messages-v2.md`
  - `docs/specification/client-source/updated-terms.md`
  - `docs/specification/client-source/measurement-guide.md`
  - `docs/specification/client-source/check-in-specification.md`
  - `docs/specification/client-source/feature-specification-part-3.md`
- **Infrastructure & architecture:** `INFRASTRUCTURE.md`, `docs/infrastructure/manifest.json`, `docs/architecture/backend.md`, `docs/architecture/verification.md`, `docs/security/env-inventory.md`

**Precedence:** Latest December 11, 2026 design & professional content > `docs/specification/original.md` > older feedback/assumptions. Verified Google Cloud infrastructure overrides historical Supabase/Vercel assumptions.

---

## 3. Git Recovery & Integration Guide

### Branch & Revision Map
- `origin/main`: `cf99c9c3153329308852f22eb230f0aedc9ca78a`
- `origin/autopilot/or-p1` (prior published): `a91178dcce5b7357aac91a60ae4f16bdcd86fe7d`
- `origin/codex/or-p1-review` (Codex's branch, untouched): `44183b1274035c878f7bfd5f7fa9baae329afdce` (`OR-P1-01–05: apply Momentus layout, original brand and published V2 package carousel`)
- `origin/claude/frontend-review-candidate` (insecure reference only — DO NOT merge blindly): `b844b38742af2372afdf4774f6961c27316dcb8d`
- **`handoff/or-p1-recovered`** (this recovery branch): built on `e268617d03e9b16d1393dba0c069899296220038` (19 approved unpublished commits `bd1c95e..e268617` on top of `a91178d`) + this handoff documentation, client-source files, logo, and sanitized patches.

### Recommended Integration for Codex
1. Fetch `origin/handoff/or-p1-recovered`.
2. Cherry-pick or merge the 19 Cloud SQL / Auth / Verification commits (`a91178d..e268617`) into `codex/or-p1-review`:
   ```bash
   git fetch origin
   git checkout codex/or-p1-review
   git cherry-pick a91178dcce5b7357aac91a60ae4f16bdcd86fe7d..e268617d03e9b16d1393dba0c069899296220038
   ```
   *(Note: Check for potential minor overlaps on `scripts/review-seed.mjs` or `src/proxy.ts` if touched in `44183b1`.)*
3. Copy `docs/specification/client-source/`, `docs/handoff/`, and `public/or/logo.png` from `origin/handoff/or-p1-recovered`.
4. Review and selectively apply the unverified patches in `docs/handoff/patches/` (do NOT apply blindly without running typecheck + tests):
   - `035-T032-cloudsql-remaining-32files.patch` (102 KB — migrates remaining `coach/*`, `trainee/*`, `api/*`, `lib/*` files off Supabase + Cloud SQL test helper)
   - `uncommitted-trainee-cloudsql-wip.patch` (8 trainee files partially migrated off Supabase)
   - `004-T004-coach-today.patch` (earlier Coach Today redesign attempt; compare against what you already did in `44183b1`)

---

## 4. Current Implementation State

### Completed / Recovered in `a91178d..e268617` (19 commits)
- **Cloud SQL & Auth Foundation (`bd1c95e`–`610889d`):**
  - `auth.users`, `auth.sessions` (with `revoked_at`), `auth.password_reset_tokens` migrations
  - `node:crypto` `scrypt` password hashing (`src/lib/auth/password.ts`)
  - Dedicated `SESSION_SECRET` HMAC-signed HTTP-only `or_session` cookie (`src/lib/auth/session.ts`)
  - Cloud SQL sign-in, session retrieval, session revocation/logout, password reset & update (`src/app/(auth)/actions.ts`, `src/lib/auth/db.ts`, `src/lib/session.ts`)
  - Proxy CSP & demo role switch (`src/proxy.ts`, `src/app/api/review/switch/route.ts`)
  - Unit tests: `tests/auth-db.test.ts`, `tests/auth-password.test.ts`, `tests/auth-session.test.ts`
- **Cloud SQL Data Cutover (`7f1991f`–`e268617`):**
  - `src/lib/coach.ts`, `src/lib/clients.ts`, `src/lib/client-profile.ts`, `src/lib/suggest-server.ts`, `src/lib/workout/load.ts`
  - `src/app/(coach)/coach/programs/exercises/actions.ts`, `src/app/(coach)/coach/calendar/actions.ts`
  - `src/app/api/v1/exports/**`, `src/app/api/v1/privacy-requests/[requestId]/export/route.ts`, `src/server/exports.ts`
- **Cloud Verification Infrastructure (`8f97823`–`51b9dc3`):**
  - `cloudbuild.p1-verify.yaml` updated to isolated `postgres:15` service container (no `supabase start`, no touching `or_review_db`)
  - `scripts/verify/db-reset.mjs`, `scripts/verify/write-local-env.mjs`, `scripts/local-integration.mjs`
- **Frontend (`44183b1` on `codex/or-p1-review`):**
  - `OR-P1-01–05`: Momentus layout, original brand (`public/or/logo.png`), published V2 package carousel, landing & coach Today initial styling.

### Remaining / Incomplete Work
See [`docs/handoff/remaining-roadmap.md`](remaining-roadmap.md) for the full checklist:
1. **Finish Cloud SQL cutover:** Remaining ~40 files in `src/` and 4 files in `tests/` (`tests/integration/backend.mjs`, `tests/integration/owner-exports.mjs`, `tests/load/owner-reads.mjs`, `tests/e2e/fixtures.ts`), then delete `src/lib/supabase/*`, `src/server/supabase.ts`, and `@supabase/*` deps.
2. **Docs/config cleanup (`R-00d`):** Remove `vercel.json` refs, update `.github/workflows/backend.yml` to `postgres:15`, update `package.json` scripts (`test:db`, `db:reset`, `review:seed`, `types:db`), update `docs/architecture/verification.md` & `docs/security/env-inventory.md`.
3. **Coach Today (`R-03`) & Remaining Routes (`R-11`):** Verify Coach Today pixel fidelity vs `design/references/or-momentus-2026-12-11.html` and extend Momentus design to all coach/trainee/auth/onboarding/dialog/loading/empty/error states.
4. **Professional Content (`R-05`–`R-10`):** Full 4 packages (`ONLINE BASIC`, `ONLINE PREMIUM`, `PRIVATE`, `SHARED`), full onboarding parts א–ו + signature + health gate, BASIC/PREMIUM welcome messages + reopenable guided tour, monthly + PREMIUM-only weekly check-ins (3 technique videos/week limit), measurements + front/side/back photos + graphs, coach program defaults + template library + Deload draft/approval workflow, versioned policy settings (cancel >48h, freeze 3mo<=7d / 6mo<=14d, termination 14 business days, Sun–Thu 10:00–22:00 / Fri to 14:00, 48h working-day SLA).
5. **Private Google Cloud Storage (`R-17`):** GCS media adapter + signed URLs + PostgreSQL metadata + coach/trainee isolation (bucket provisioning requires GCP execution/owner approval).
6. **Traceability, Content Checks, Palette Purity & Visual/E2E Verification (`R-12`–`R-15`, `R-18`–`R-19`, Journeys A–I, FULL cloud verify).**

---

## 5. Infrastructure & Security Constraints

- **GCP Project:** `or-review-client` (`us-central1`)
- **Cloud Run:** `or-review-staging` — `https://or-review-staging-dtghxha5oq-uc.a.run.app`
- **Cloud SQL:** `or-review-pg` / `or_review_db` (PostgreSQL 15). **NEVER run destructive tests against `or_review_db`.**
- **Retired:** Supabase & Vercel are retired. Do NOT initialize Supabase or deploy to Vercel.
- **Security:** See [`docs/handoff/security-review.md`](security-review.md). Never reuse the insecure patterns from `b844b387` (`/api/cloudsql/query`, `/api/auth/token`, fallback session secrets).

---

## 6. Verification Status

See [`docs/handoff/verification-status.md`](verification-status.md):
- **FAST:** Last observed PASS (`ff06b0ec`, 2026-12-11T18:42:33Z, before the 19 unpublished commits `bd1c95e..e268617`). **NOT RUN** on `e268617` or `44183b1`.
- **FULL:** **FAIL / UNPROVEN** (`6e05ba18`, failed at step 7). Never represent FAST as FULL.
