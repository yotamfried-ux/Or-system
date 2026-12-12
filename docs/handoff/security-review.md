# Security Review & Mandatory Guardrails

Preserved from `.p1-inputs/SECURITY_REVIEW_b844b38.md` (review of checkpoint `b844b38742af2372afdf4774f6961c27316dcb8d` on `claude/frontend-review-candidate`).

## Patterns Rejected from `b844b387` (DO NOT REUSE)

1. **`/api/cloudsql/query`:** Allowed any authenticated browser user to call any RPC function name and select any table with arbitrary columns/filters, exposing `SECURITY DEFINER` functions. **Never expose a generic DB/RPC endpoint to browser clients.** Use narrow server actions and server components only.
2. **`/api/auth/token`:** Returned a signed session token to browser JavaScript, defeating `HttpOnly` cookie protection. **Never expose session tokens to browser JS.**
3. **Hardcoded / reused session secret:** Fell back to `"dev-only-session-secret"` and reused `LEAD_HASH_SECRET` / `SUPABASE_SECRET_KEY`. **Require a dedicated `SESSION_SECRET` (from Secret Manager) and fail closed when missing.**
4. **Missing session expiry/revocation:** Required `exp` claim, server-side `auth.sessions` table (`id`, `user_id`, `expires_at`, `revoked_at`), revocation on logout, and rotation on login.
5. **CSRF:** State-changing POST endpoints must enforce `SameSite=Lax`/`Strict` cookies and `Origin` validation; Server Actions retain Next.js CSRF protection.
6. **Unsafe runtime DDL:** Auth shim DDL with swallowed errors in runtime code must live in controlled migrations and fail loudly.
7. **Pool identity leakage:** `set_config(..., true)` must ONLY run inside `BEGIN..COMMIT` on a dedicated `PoolClient`, always `RESET`/rollback in `finally`, never on a pool-level session.

## Approved Security Requirements (Preserved in `a91178d..e268617`)

- Dedicated `SESSION_SECRET` (`src/lib/auth/session.ts`) — throws synchronously if unset.
- `HttpOnly`, `SameSite=Lax`, `Secure` (in production) `or_session` cookie.
- Server-side `auth.sessions` table with `expires_at` and `revoked_at`, plus `auth.password_reset_tokens`.
- Parameterized SQL only via `withRequestContext` (`src/lib/cloudsql-client.ts`).
- Transaction-scoped `request.jwt.claim.sub` and `request.jwt.claim.role` GUCs so PostgreSQL RLS and coach/trainee isolation apply.
- Private media (progress photos, technique videos) must remain private-by-default with server-side authorization and short-lived signed URLs.
