# Instagram-ready report (frontend)

Status: **CANDIDATE — not yet declared ready.** Exact SHA is recorded in the PR/commit that adds this file's final revision (see `git log`). Verification below ran on a local production build against a disposable PostgreSQL 16 with synthetic data. Cloud SQL and the real public URL are NOT verified.

## Done this session
- Typecheck/build fixed (e2e fixture typing); `npm run typecheck`, `npm test` (53 tests) and `npm run build` pass.
- Review/demo tooling now appears only with `REVIEW_DEPLOYMENT=on` (or `next dev`); previously any non-production NODE_ENV enabled it. `/review` returns 404 and `/coach` redirects when signed out.
- Removed footer "page version" and the visible "תמונה זמנית" label from the public page.
- Favicon (original logo), Open Graph + Twitter metadata, `metadataBase`, canonical URL.
- Accessibility page no longer says "review environment"; it carries a factual Hebrew statement (SI 5568 AA targeted, WCAG 2.2 AA engineering target, known limits). Coordinator contact is intentionally left unpublished until Or supplies it.
- Verified locally: lead form submit persists; owner login reaches `/coach`; width sweep 320–1920 captured (no horizontal overflow seen at 320/390); axe-core: 0 violations on 4 audited pages.

## Not verified / pending
- Real Instagram in-app browser (Android/iOS): **pending**.
- Official Israeli accessibility sources, NVDA/VoiceOver, Lighthouse, Web Vitals: **not run**.
- `og.jpg` is a composition of the logo and Or's authorized hero photo: **needs Or's approval**.
- Section imagery (about / service cards) is AI-generated, faceless and not Or: **real approved photos missing**.
- Privacy notice and terms text: **not published (needs Or/legal approval)**; lead form collects personal data, so this blocks public launch.
- Accessibility coordinator contact and business contact details: **missing from Or**.
- Prices: not supplied; cards show "המחיר נמסר בשיחת ההיכרות".

## Release configuration
`NEXT_PUBLIC_APP_URL=<public https origin>`, `LANDING_INDEXING=on` (public host only), `REVIEW_DEPLOYMENT` unset, `SESSION_SECRET`, `LEAD_HASH_SECRET`, `CRON_SECRET`, `CLOUD_SQL_DATABASE_URL`. A published landing version must exist in the database.

## Restricted functionality
Trainee/coach app routes require sign-in; until Antigravity confirms real data readiness, deploy with invitations disabled or no real trainee accounts. See `parallel-integration-contract.md`.

## Update — infrastructure enforcement and indicator cleanup
- **Hosting:** only Google Cloud is authorized. The Vercel preview of `7da94f6` is not acceptance evidence; disconnection and doc corrections are requested from Antigravity in `parallel-integration-contract.md`. `.env.example` no longer lists Supabase/Vercel keys.
- **Database:** local verification used PostgreSQL 16 without `pgtap`. It is NOT verification of Cloud SQL PostgreSQL 15; PG15 checks are handed to Antigravity.
- **Removed from the public product:** internal screenshots (moved out of `public/` to `review-assets/`, served only by `/review/shot/*` under `REVIEW_DEPLOYMENT=on`), `/temp-imagery` URL (illustrative faceless images now under `/or/img/`, no label), image-label CSS, the unused "not built" screen component, unused synthetic fixture module, `/api/review/switch` outside review deployments.
- **Server-level collection switch:** `LEADS_ENABLED` must be `on` for `POST /api/v1/leads` and for the form to render; otherwise the endpoint returns 404 and the page shows a closed-contact notice.
- **Regression checks:** `tests/public-release.test.ts` (unit) and `npm run check:indicators` (`scripts/verify/indicator-scan.mjs`: renders visitor, coach, trainee and onboarding routes at 390 and 1440, fails on forbidden wording/elements and on reachable review/demo URLs).
- **Intentional internal functionality remaining:** review bar, demo login, `/review*`, `/llms.txt`, review screenshots — all server-gated by `REVIEW_DEPLOYMENT=on`, which must be unset on the public deployment.

### Indicator scan result (candidate `ca64d3e`, public-release mode: `REVIEW_DEPLOYMENT` unset)
- `npm run check:indicators`: **PASS** — 86 route/viewport combinations (visitor: `/`, login, reset, join, privacy, terms, accessibility, 404; coach: today, clients + 6 profiles, programs + builder, calendar, messages + threads, reports, settings, more; trainee: home, progress, calendar, messages, account, privacy, check-in; new trainee: onboarding, health) at 390 and 1440 px, with synthetic accounts on local PostgreSQL 16.
- Reachability probes all 404: `/review`, `/review/shots`, `/review/map`, `/review/shot/*`, `/llms.txt`, `/review-shots/*`, `/temp-imagery/*`, `/api/review/switch`, `/or/img/README.md`.
- Unit tests: 56 pass (includes `tests/public-release.test.ts`). Typecheck and production build pass.
- Not covered by the scan: dialogs/drawers opened by interaction, error states other than 404, e-mail/notification text. Screenshots are generated locally (not committed) by `VERIFY_OUT_DIR=<dir> npm run check:indicators`.
- Real-device Instagram browsers, PostgreSQL 15/Cloud SQL, Lighthouse, NVDA/VoiceOver: still not run.

### Browser end-to-end results (candidate `577ab60`, local PostgreSQL 16, production build, synthetic data)
**24/24 passed** (12 specs × desktop and mobile projects): activation, U16 pain report → chat reply, T29 schedule workout, U10 move workout, U07 check-in with low-score alert, U08 body measurement, U12 cancellation request/withdrawal, U21 privacy request, U15 onboarding, weekly-adherence consistency, workout execution with DB agreement, offline set sync exactly once.

**Defect found and fixed by this run:** pages prerendered as static HTML carried no CSP nonce, so the browser blocked all their scripts. `/auth/callback` therefore never exchanged the activation/reset code (user stuck on "link being checked"), breaking account activation and password recovery on the production build. Fixed by rendering every page dynamically (`await connection()` in the root layout, `577ab60`). The activation journey now passes.

**Journey coverage (brief §18) — be precise:**
| Journey | Status |
|---|---|
| A landing → lead → owner lead management | **covered** (`lead-management.spec.ts`): public form → DB → owner list → contacted → closed with a fixed reason. Found and fixed: closing never worked because the UI sent free text where the DB requires one of five codes |
| B invitation → activation → onboarding → first workout | activation, onboarding (U15) and workout tests pass; welcome message/walkthrough and approvals **not covered** |
| C coach builds and publishes a program | **covered** (`program-publish.spec.ts`): build, publish v1, assign, DB agrees |
| D trainee completes workout, dashboard updates | covered (DB agrees after reload; offline sync) |
| E PREMIUM weekly check-in + technique video | check-in covered (U07). Weekly-only fields and technique-video upload: **BLOCKED locally**, upload needs real GCS buckets (`review.spec.ts` E/F, run by Antigravity against `or-review-staging`) |
| F monthly measurements, photos, graphs | measurement covered (U08). Photo upload and graph update: **BLOCKED locally** (needs GCS), same spec as E |
| G package change request and owner approval | **covered** (`package-change.spec.ts`): owner opens membership, trainee sends the request message, owner approves with a step-up session, plan changes in DB. Cancellation covered by U12 |
| H Deload edit and approval | **covered** (same spec as C): publish is disabled until the explicit approval checkbox, then v2 is published |
| I auth, TOTP, role isolation, expiry, logout | login, reset, session cookie flags covered; role isolation, logout revocation and generic login error **covered** (`access-control.spec.ts`; found and fixed a real logout bug in browsers). session expiry (server-side `not_after`) and owner TOTP step-up (wrong code refused, right code recorded as aal2, replay of a used step refused) **covered** (`owner-totp.spec.ts` needs the app started with a synthetic `OWNER_TOTP_USER_ID`/`OWNER_TOTP_SECRET`; otherwise it skips) |

**Full Playwright run on the local public-mode build (PG16, no GCS), 2 workers:** 50 passed, 6 failed. Of the 6, `review.spec.ts` E/F (needs real GCS) and A/G (needs the review deployment and its landing content) are not runnable locally; the lead and package-change failures were test-isolation problems (lead rate limit of 5 per source per hour, and dependence on the live landing plans) and are fixed in the specs: each passes on desktop and mobile when run on its own. A clean full-suite rerun is still pending. PG15 verification is handed to Antigravity.

**Clean full Playwright run, candidate `3a5c61f`, local public-mode build, PG16 (not PG15), no GCS:** 52 passed (26 tests x desktop and mobile), 0 failed, run with `review.spec.ts` E/F and A/G excluded (those need GCS and the review deployment). The earlier six failures are explained above.

**Indicator scan on the final build (after `3a5c61f`):** `npm run check:indicators` PASS, 86 route/viewport combinations, no development indicators; all reachability probes 404.

**Lighthouse (local production build, headless Chromium, no network throttling beyond Lighthouse defaults for mobile; landing page `/`):**
| Form factor | Performance | Accessibility | Best practices | SEO | LCP | CLS | TBT |
|---|---|---|---|---|---|---|---|
| Mobile | 96 | 100 | 100 | 61 | 2.4 s | 0.001 | 180 ms |
| Desktop | 100 | 100 | 100 | 61 | 0.5 s | 0 | 10 ms |

SEO 61 comes from two audits: "blocked from indexing" is intentional until the final host sets `LANDING_INDEXING=on`; "no meta description" was a real gap when the published content has no SEO text, now falling back to a neutral line. Not measured: field data, real devices, Instagram in-app browser, screen readers (NVDA/VoiceOver).

**Re-measured SEO after the meta-description fallback:** 69; the only failing audit is "blocked from indexing", which is intentional until the final host sets `LANDING_INDEXING=on` (would then be 100 unless other audits fail).

**Automated visual comparison with Or's reference HTML: BLOCKED in this environment.** The reference loads Tailwind from a CDN and placeholder images from a host the sandbox network does not allow, so it cannot be rendered here for a pixel comparison. The earlier comparison at 1440 and 390 was by eye. It needs a run on a machine with internet access (or an offline copy of the reference).

## Update 12.12.2026: Or's landing update, ONLINE page, and UI/UX quality recovery

**Scope:** Or's Dec 12 landing requirements (ten sections, PRIVATE/SHARED flip cards, questionnaire question 4, nine
FAQ items, WhatsApp +972503501535 with contextual messages, `/online` with BASIC/PREMIUM and a comparison, no prices).
After that came the owner's quality-regression feedback. The strongest earlier landing (`2b177cf`) was rendered in
isolation and compared, and its hierarchy, rhythm, compositions and motion were recovered in Or's palette and Heebo.
Details, screenshots and scores: `docs/design/quality-recovery-2026-12-12/README.md`. The non-regression rule is in
V1 §29 and AGENTS.md.

**Verification on the final candidate (local production build, synthetic data):**
- Landing E2E: 6/6
- Full E2E: 61 passed, 1 skipped
- axe: 0 violations in 72 audits
- 8 widths × 2 pages: 0 overflow
- Indicators: PASS
- Lighthouse desktop: 100
- Lighthouse mobile `/`: performance 95–96, LCP 2.66–2.79 s (LCP target not met locally; re-measure on Cloud Run PENDING)

**Release notes for Antigravity:**
- Merge `claude/gallant-mccarthy-x84096` into `release/or-instagram-ready`.
- Publish `src/content/landing-cms-2026-12-12.json` through the landing save/publish RPCs, as `scripts/review-seed.mjs` does.
- Keep `LEADS_ENABLED` off until privacy/terms are approved; the closing section then shows WhatsApp only.
- Deploy only to Cloud Run `or-review-staging` in `or-review-client`.

**Still pending:**
- Instagram in-app browser on a real iPhone and Android (open the bio link, scroll, turn the PRIVATE/SHARED cards, answer the questionnaire, tap WhatsApp and confirm the prefilled message, open `/online` and go back)
- Firefox/WebKit
- Mobile LCP on Cloud Run
- Client approvals: testimonials, AUTHORED copy, photo/OG selection, prices, privacy/terms, accessibility coordinator
