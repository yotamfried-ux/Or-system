# Security Audit — Production Hardening (2026-12-19, Task A2a)

Branch: `agy/orsys-security` | Worktree: `D:\temp\wt\orsys-security` | Scope: application-layer security audit & hardening (IDOR/RLS DB tests are Task B).

## Summary

- **npm audit (`--omit=dev --json`) before:** `info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0` (86 prod deps).
- **npm audit (`--omit=dev --json`) after:** `info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0` (no dependency changes required).
- **Findings fixed:** Critical 0 · High 2 · Medium 4 · Low 1.

## Findings Table

| ID | Severity | Area | Finding | Status | Fix / Evidence |
| --- | --- | --- | --- | --- | --- |
| SEC-A-01 | High | Rate limiting | Auth routes (`/auth/email/confirm`, `/auth/exchange`, `/auth/verify/confirm`, `/auth/signout`) and public `/api/v1/leads` lacked app-layer per-IP+route rate limiting | FIXED | Added `src/lib/security/rate-limit.ts` (in-memory token bucket keyed by `<route>:<ip>` using last `X-Forwarded-For` hop) returning `429` + `Retry-After` + `Cache-Control: no-store`. **Note:** per-instance state (not shared across Cloud Run replicas). |
| SEC-A-03 | High | Error leakage | `src/app/api/v1/owner/customers/route.ts` returned raw `error.message` from RPC errors directly in HTTP 400 JSON bodies | FIXED | Added `src/lib/security/json-error.ts` (`jsonError`) and replaced both leaks with `{ error: "customers_query_failed" }` + `no-store` + `nosniff`. |
| SEC-A-02 | Medium | Body size limit | `/auth/email/confirm`, `/auth/exchange`, and `/auth/verify/confirm` checked only `Number(content-length) > 128`, bypassed by chunked transfer encoding (no `Content-Length` header) | FIXED | Added `readTextWithLimit(request, 128)` streaming byte limiter in `src/lib/security/json-error.ts` and wired it into all three routes. |
| SEC-A-04 | Medium | Zod / mass assignment | `src/app/api/v1/leads/route.ts` `Lead` schema omitted `.strict()`, silently stripping unknown keys | FIXED | Added `.strict()` to `Lead` schema so unknown keys are rejected with `400`. |
| SEC-A-05 | Medium | Zod / query validation | `src/app/api/v1/owner/customers/route.ts` parsed query params manually without zod validation or unknown-key rejection | FIXED | Added `CustomerQuerySchema` (`.strict()`) validating `mode`, `query`, `tier`, `status`, `expiring_within_days`, `offset`, `limit`. |
| SEC-A-08 | Medium | Upload size check | `src/app/api/v1/media/route.ts` checked only `Content-Length` header before `formData()`, without re-checking `file.size` | FIXED | Added post-`formData()` check `file.size > 25 * 1024 * 1024` returning `413`. |
| SEC-A-06 | Low | Webhook payload validation | `src/app/api/v1/webhooks/resend/route.ts` cast parsed JSON directly as `ResendWebhookPayload` after Svix signature check | FIXED | Added `ResendWebhookSchema` zod check before processing. |
| SEC-A-07 | Info | Security headers | `next.config.ts` sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`, `Permissions-Policy`, `Strict-Transport-Security: max-age=63072000; includeSubDomains`, `COOP`/`CORP`, `poweredByHeader: false`, and strict API CSP. `src/proxy.ts` sets nonce-based CSP (`frame-ancestors 'none'`, `form-action 'self'`, `base-uri 'none'`, `object-src 'none'`). | PASS | Verified in `tests/security-prod-hardening.test.ts`. |
| SEC-A-09 | Info | Cookie flags | `src/lib/auth/session.ts` `sessionCookieOptions` sets `httpOnly: true`, `sameSite: "lax"`, `secure: true` in production, `path: "/"`. | PASS | Verified in `tests/security-prod-hardening.test.ts`. |
| SEC-A-10 | Info | CORS / CSRF | No wildcard CORS headers. All cookie-auth mutating routes enforce `sameOrigin(request)` against exact `APP_ORIGIN ?? NEXT_PUBLIC_APP_URL` origin. | PASS | Audited all `src/app/api/**` and `src/app/auth/**` route handlers. |
| SEC-A-11 | Info | Open redirect | `src/lib/auth/next.ts` `safeNext` blocks `//evil.com`, `https://evil.com`, backslashes, control chars, encoded traversal. Added reusable `src/lib/security/safe-redirect.ts`. | PASS | Verified in `tests/security-prod-hardening.test.ts`. |
| SEC-A-12 | Info | SSRF | Zero user-controlled server-side `fetch()` calls; all outbound fetches target fixed/env-configured endpoints (email provider, Google OAuth/Gmail/GCS). | PASS | Full `src/` grep audit. |
| SEC-A-13 | Info | Webhook signature | `src/server/resend-webhook.ts` verifies Svix HMAC-SHA256 signature with `timingSafeEqual` and `±300s` timestamp skew window. | PASS | Code review complete. |

## Gaps Deferred to Task B (IDOR / RLS / DB Isolation)

1. Cross-tenant & non-owner tests for `GET /api/v1/owner/customers` (`owner_customers_v1` / `owner_customers_count_v1` RPCs + RLS).
2. Cross-trainee media IDOR tests for `GET /api/v1/media/[mediaId]/download` and `POST /api/v1/media`.
3. Cross-user export & privacy-request export tests for `/api/v1/exports/[jobId]`, `/download`, and `/api/v1/privacy-requests/[requestId]/export`.
4. Unapproved/cross-tenant exercise video access tests for `GET /api/v1/demos/[name]`.
5. Shared distributed rate limiting (e.g., Redis/Cloud Armor) before multi-replica production scaling.

---

# Task A2b — IDOR & Multi-Tenant Isolation Audit (2026-12-19)

Branch: `agy/orsys-security` | Worktree: `D:\temp\wt\orsys-security` | Status: **PASS in Cloud Build `ce342528-c83e-4ac5-9f25-44120639e406` (`_TIER=database`, 2026-12-19).**

## Gap Analysis Summary

- **RLS catalog:** 46 `CREATE POLICY` rules across `public.*` and `or_private.*`. Every table has RLS enabled (verified by `supabase/tests/database/e0_security_catalog.sql`). Default-deny (no SELECT policy, SECURITY DEFINER RPC-only) covers `or_private.export_jobs`, `public.payment_records`, `public.payment_refunds`, `public.plans`, `public.plan_versions`, `public.privacy_requests`, and `public.landing_leads`.
- **SQL helper review:** `or_private.is_coach()`, `or_private.can_access()`, and `or_private.is_relationship_coach()` are all `SECURITY DEFINER SET search_path = ''`, check `or_private.has_live_session()`, check `coach_trainees.active`, and verify `auth.uid() in (coach_id, trainee_id)`. No Critical/High RLS leaks found during static audit.
- **Gaps closed in test suites:**
  - `tests/security/isolation-suite.mjs` (`07 cross-tenant SQL/RLS isolation`): added direct PostgreSQL `SET LOCAL ROLE authenticated` + `auth.uid()`/`request.jwt.claims` checks for `coachA vs coachB` and `traineeA vs traineeB` across `coach_trainees`, `profiles`, `programs`, `program_assignments`, `calendar_workouts`, `workout_sessions`, `progress_metrics`, `protein_entries`, `checkins`, `chat_messages`, `private_media` (including `medical_document` with `share_with_coach=false`, as `share_with_coach=true` is forbidden by CHECK constraint), `or_private.export_jobs`, `payment_records`, `privacy_requests`, and `landing_leads`.
  - `tests/security/http-authz.mjs`: added HTTP checks for `GET /api/v1/exports/[jobId]`, `POST /api/v1/exports/[jobId]/download`, `POST /api/v1/privacy-requests/[requestId]/export`, `GET /api/v1/owner/customers`, `GET /api/v1/demos/[name]` (including path traversal), `GET /api/v1/leads`, and trainee access to `/coach`, `/coach/clients`, `/coach/reports`.
  - `scripts/verify/cluster.sh`: wired `isolation-suite.mjs` + `http-authz.mjs` into `schema)` (`_TIER=database`, no GCS bucket required) and `http-authz.mjs` into `integration)`.

## Isolation Matrix (Resource x Actor)

All rows **PASS** in Cloud Build `ce342528-c83e-4ac5-9f25-44120639e406` (`_TIER=database`, 2026-12-19):

| Resource | Layer | Anon | Coach A vs B | Trainee A vs B | Trainee vs Coach/Owner | Status |
| --- | --- | --- | --- | --- | --- | --- |
| `coach_trainees` (clients) | SQL/RLS | DENY | DENY S/U/D (`07`) | DENY S (`07`) | N/A | PASS (`ce342528`) |
| `profiles` | SQL/RLS | DENY | DENY S (`07`) | DENY S (`07`) | N/A | PASS (`ce342528`) |
| `programs` / `program_assignments` | SQL/RLS | DENY | DENY S/U/D (`07`) | DENY S (`07`) | N/A | PASS (`ce342528`) |
| `calendar_workouts` / `workout_sessions` | SQL/RLS | DENY | DENY S (`07`) | DENY S | N/A | PASS (`ce342528`) |
| `progress_metrics` / `protein_entries` / `checkins` | SQL/RLS | DENY | DENY S/U/D (`07`) | DENY S (`07`) | N/A | PASS (`ce342528`) |
| `chat_messages` | SQL/RLS | DENY | DENY S/D (`07`) | DENY S (`07`) | N/A | PASS (`ce342528`) |
| `private_media` (+ `medical_document`) | SQL/RLS | DENY | DENY S incl. `medical_document` (`07`) | DENY S (`07`) | N/A | PASS (`ce342528`) |
| `or_private.export_jobs` | SQL/RLS | DENY | DENY S (`07`) | DENY S (`07`) | Default-deny | PASS (`ce342528`) |
| `payment_records` | SQL/RLS | DENY | DENY S (`07`) | DENY S (`07`) | Default-deny | PASS (`ce342528`) |
| `privacy_requests` | SQL/RLS | DENY | DENY S (`07`) | DENY S (`07`) | Default-deny | PASS (`ce342528`) |
| `landing_leads` | SQL/RLS + HTTP | DENY | DENY S/D (`07`) | DENY S (`07`) | Default-deny | PASS (`ce342528`) |
| `/api/v1/media/[mediaId]/download` | HTTP | 401 | 404 | 404 | 404 unshared | PASS (`ce342528`) |
| `/api/v1/exports/[jobId]` | HTTP | 401 | 403/404 | 403/404 | 403/404 | PASS (`ce342528`) |
| `/api/v1/exports/[jobId]/download` | HTTP | 401 | 403/404/410 | 403/404/410 | 403/404/410 | PASS (`ce342528`) |
| `/api/v1/privacy-requests/[requestId]/export` | HTTP | 401 | 403/404 | 403/404 | 403/404 | PASS (`ce342528`) |
| `/api/v1/owner/customers` | HTTP | 401 | N/A | N/A | 403 trainee & non-owner coach | PASS (`ce342528`) |
| `/api/v1/demos/[name]` | HTTP | 401 | 404 unknown/traversal | 404 unknown/traversal | Auth + RLS | PASS (`ce342528`) |
| `/coach`, `/coach/clients`, `/coach/reports` | HTTP | 302/303/307 | N/A | N/A | 302/303/307/403 | PASS (`ce342528`) |

**Cloud Build (ephemeral DB, `_TIER=database`):**
- `ce342528-c83e-4ac5-9f25-44120639e406` (commit `441a032`): **SUCCESS** — unit 11/11 pass, pgTAP 23 files / 805 tests PASS, HTTP authz 6/6 pass, Q05/Q11 isolation 7/7 pass (15/15 node security tests, 0 fail).
- `c042741f-c91f-4d00-8951-979d8e36df7d` (commit `a7107a1`): FAILURE — all schema fixtures and HTTP authz 6/6 passed; `07` failed with `25P02` because `assertDeniedOrEmpty` lacked savepoints after an expected `42501` denial. Fixed in `441a032`.
- `5d771126-f624-453f-8319-d73b18620281` (commit `d4b2913`): superseded initial submission.


## Note on Cross-Track Item

- `src/server/auth.ts` (`sameOrigin`): already checks exact `Origin` match. Consider additionally rejecting `Sec-Fetch-Site: cross-site` if ever relaxing Origin handling (no edit made outside `security` track ownership).
