# Parallel integration contract — frontend (Claude) ↔ backend (Antigravity)

Branch ownership: frontend work lives on `claude/or-p1-completion`; Antigravity keeps its own branch. Neither overwrites `main` or the other's branch. Shared files (`src/app/api/**`, `src/server/**`, `src/lib/db/**`, `package.json`, `supabase/migrations/**`) are edited only by the owner listed below; the other side requests changes here.

| File area | Owner |
|---|---|
| `src/app/(public|coach|trainee|auth)/**`, `src/components/**`, `src/styles/**`, `src/content/**`, `public/**`, `tests/e2e/**` | Frontend |
| `supabase/migrations/**`, `db/**`, `src/server/**`, `src/lib/db/**`, `src/lib/auth/**`, `src/app/api/**`, `cloudbuild*.yaml`, `scripts/verify/**` | Backend |
| `package.json` / lockfile | Request through this file; frontend adds only UI/test dev-dependencies |

## Operations the public release depends on

| Operation | Input | Output | Validation / authorization | Expected errors | Dependency | Agent | Status (verified on local synthetic PostgreSQL 16, not Cloud SQL) |
|---|---|---|---|---|---|---|---|
| `landing_page_v1` (RPC, anon) | none | `{published, version, content, plans[]}` | anon read | `landing_unavailable` → 500 | published landing content row | Backend | Works locally. **Production must have a published landing version or `/` shows the unpublished state.** |
| `POST /api/v1/leads` (lead form action) | name, contact kind/value, optional plan, note | success/fail state | length limits, rate limit by hashed source (`LEAD_HASH_SECRET`) | field errors, rate-limit | `landing_leads` table | Backend | Verified: submission persisted (local). Coach-side lead management view not re-verified this session. |
| `published_content_v1(kind)` | `privacy_notice` / `accessibility` / `terms` | published doc or null | anon read | null → frontend shows pending notice (privacy) or built-in accessibility statement | approved legal content | Backend + Or | **Privacy notice not published → launch blocker for lead form.** |
| Sign-in action | email, password | session cookie `or_session` | scrypt + HMAC session, `SESSION_SECRET` required | invalid credentials | `auth.*` tables | Backend | Verified locally (owner → `/coach`). |
| Review/demo routes (`/review*`, demo login, review bar) | — | 404 / redirect | Server-gated by `REVIEW_DEPLOYMENT=on`; frontend gate changed this session so non-production no longer implies review tools | 404 | env | Backend must ensure `REVIEW_DEPLOYMENT` is unset and demo accounts absent in the public environment | Frontend gate done; **server-side demo-account removal pending (Antigravity).** |

## Open requests to Antigravity
1. Seed/publish the real landing content version and approved plan rows (four packages) in the public database.
2. Confirm no demo accounts / `REVIEW_DEMO_PASSWORD` exist in the public database.
3. Publish privacy notice and terms only after Or/legal approval via `published_content_v1`.
4. Set `NEXT_PUBLIC_APP_URL` (canonical/OG), `LANDING_INDEXING=on` only for the final public host, `SESSION_SECRET`, `LEAD_HASH_SECRET`, `CRON_SECRET`.
5. Run the cloud verification (`cloudbuild.p1-verify.yaml`) on the integrated SHA; `pgtap` tests could not run in the frontend sandbox (extension unavailable).
