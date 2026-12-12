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
