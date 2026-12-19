# Backend Qualification Tests (2026-12)

Date: 2026-12-19
Branch: `agy/orsys-backend`
Node: `v22.18.0` (engines `>=24 <25`; installed via `npm ci --no-audit --no-fund --engine-strict=false`)

## Summary

- Added shared DB readiness probe `src/lib/db/health.ts` (`SELECT 1`, 2s timeout, never leaks error/host/version).
- Added `src/app/api/health/route.ts` (`GET`, `HEAD`, `force-dynamic`, `private, no-store`, `nosniff`):
  - DB ok -> `200 {"status":"ok","db":"ok","time":"<ISO>"}`
  - DB failure/timeout -> `503 {"status":"degraded","db":"down"}`
- Updated `src/app/api/v1/health/route.ts` `?ready=1` to delegate to `checkDbHealth()` without changing its public shape.
- Verified `src/proxy.ts` matcher excludes `api/`, so `/api/health` is not blocked.
- Added `tests/backend/health.test.ts` (6 tests), `tests/backend/api-contracts.test.ts` (56 tests across all 19 `route.ts` files), and `tests/backend/auth-shim.test.ts` (11 tests).
- Coverage skipped: no `@vitest/coverage-*` provider is installed in `package.json`.

## Route Contract Matrix (19/19 routes)

| Route | Method | Unauth / Bad Sig | Wrong Role / Origin | Invalid Input | Unknown ID / Gate | Happy Path |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `/api/health` | GET, HEAD | public | n/a | n/a | 503 degraded | 200 `{status,db,time}` |
| `/api/v1/health` | GET | public | n/a | n/a | 503 (`?ready=1`) | 200 `{status,apiVersion}` |
| `/api/internal/jobs` | GET | 401 | n/a | n/a | 503 (no client) | 200 `{jobs:[...]}` |
| `/api/review/switch` | GET | public | n/a | n/a | 404 (disabled) | 307 `/review` |
| `/api/v1/demos/[name]` | GET | 401 | RLS | 404 | 404 | 307 signed URL |
| `/api/v1/exports` | POST | 401 | 403 origin | 400 | n/a | 201 `{id,state}` |
| `/api/v1/exports/[jobId]` | GET | 401 | RLS | 404 | 404 | 200 status object |
| `/api/v1/exports/[jobId]/download` | POST | 401 | 403 origin | 404 | 410 unavailable | 200 xlsx attachment |
| `/api/v1/landing/media/[name]` | GET | public | n/a | 404 | 404 | 200 image bytes |
| `/api/v1/leads` | POST | public | n/a | 400 | 404 (disabled) | 200/201 |
| `/api/v1/media` | POST | 401 | 403 role/origin | 413 size | n/a | 201 `{object}` |
| `/api/v1/media/[mediaId]/download` | GET | 401 | RLS | 400 | 404 | 200 `{url,expiresInSeconds}` |
| `/api/v1/owner/customers` | GET | 401 | 403 non-owner | n/a | n/a | 200 `{total}` |
| `/api/v1/privacy-requests/[requestId]/export` | POST | 401 | 403 origin | 404 | 404 | 201 `{id,state}` |
| `/api/v1/webhooks/resend` | POST | 401 sig | n/a | 400 JSON | 503 (no secret) | 200 |
| `/auth/email/confirm` | POST | n/a | 403 origin | n/a | n/a | 204 |
| `/auth/exchange` | POST | n/a | 403 origin | n/a | n/a | 204 |
| `/auth/signout` | POST | n/a | 403 origin | n/a | n/a | 303 `/login` |
| `/auth/verify/confirm` | POST | n/a | 403 origin | n/a | 400 (gate closed) | 204 |

## Auth Shim Qualification

- `session.ts`: valid HMAC accepted; signature/id/expiry tampering, expired tokens, malformed inputs rejected; missing secret throws.
- `cloudsql-client.ts`: `BEGIN` -> `SET LOCAL ROLE` -> `set_config(..., true)` for `claim.sub`/`claim.role`/`claims` -> `COMMIT`; sequential pooled calls do not leak; failed `ROLLBACK` triggers `client.release(true)`.
- `password.ts`: uses Node `scrypt` (16-byte salt, 64-byte key, `timingSafeEqual`), NOT `bcrypt`. Valid/wrong/malformed inputs verified.
- `db.ts`: `revokeSession` is idempotent (`WHERE id = $1 AND revoked_at IS NULL`).
- `/auth/verify/confirm`: second confirmation attempt returns `400`.

## Findings & Cross-Track Requests

- **Medium (security)**: `src/app/api/v1/owner/customers/route.ts` returns raw `error.message` on RPC error instead of an opaque error code via `rpcError`/`errorResponse`.
- **Info (security)**: `src/app/api/v1/exports/[jobId]/download/route.ts` and `src/app/api/v1/privacy-requests/[requestId]/export/route.ts` return `404` on invalid UUID/body (likely intentional enumeration resistance).
- **Info (auth)**: Password hashing uses Node `scrypt` rather than `bcrypt`.

## Test Results

- `npx tsc --noEmit`: exit `0` (61.2s)
- `npx vitest run tests/backend --testTimeout=60000`: **3/3 files, 73/73 passed** (1.72s test runtime, 6.6s wall)
- Full `npx vitest run --testTimeout=60000` (prior to fixing 4 new test assertions): 21/23 files, 152/161 passed (5 pre-existing failures in `tests/xlsx.test.ts` due to missing Python `openpyxl`; 4 contract assertions fixed and re-verified green above).
