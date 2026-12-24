# Authentication and accounts: architecture

There is one first-party authentication system for both the coach (Or) and trainees. It runs on Cloud SQL PostgreSQL 15 behind Cloud Run. There is no Supabase Auth and no third-party identity provider.

## Building blocks

| Piece | Where | Notes |
|---|---|---|
| Users, sessions | `auth.users`, `auth.sessions` | Password hashes use scrypt (`s1.<salt>.<hash>`, `src/server/credentials.mjs`). Sessions carry `aal` (`aal1`, `aal2`, `mfa_pending`) and `not_after` |
| Session cookies | `or_coach` for the coach area, `or_session` for the trainee area (HMAC-signed, httpOnly) | `signSessionCookie` / `verifySessionCookie` in `src/server/auth.ts`. One browser can hold one account of each kind. `src/proxy.ts` names the area of each page in `x-or-area`; API routes and actions use the page they were called from. The database role decides access, never the cookie name |
| Server identity | DB role `or_identity` | Can call only the narrow `auth.*` functions it is granted. It cannot read `public.profiles`, so role decisions go through security-definer functions |
| Role | `public.profiles.role` (`coach` / `trainee`) + `or_private.owner_grants` | The single source of truth. Nothing is granted by comparing email addresses |
| Email links | `signed(purpose, id)` HMAC token in the URL fragment (`#code=`) | Only the sha256 digest is stored. The browser POSTs the code to a same-origin route, so it never appears in access logs |
| Throttling | `auth.or_throttle` via `allowed(value, purpose, perValue, perSource)` | Per address and per source |
| Email | `src/server/email.ts` (Resend HTTP API) | `RESEND_API_KEY`, `EMAIL_FROM`. A delivery failure is returned to the caller and never reported as sent |

## Sign-in and routing

1. `/login` → `signIn` checks the password. With `?area=coach` or `?area=trainee` the form opens beside an account of the other kind, which stays connected; signing out ends one account only. An expired temporary password is refused, and the user is told so only after the password verifies.
2. If the account has a confirmed factor (trainee) → an `mfa_pending` session (300 s) plus the `or_mfa` cookie → `/login/code` → `auth.complete_factor_login`, which has replay protection through `auth.owner_counters`.
3. `routeSignedIn(next)` reads the session's role from the database and sends the user to `safeNext(next, role)` or `homePath(role)`.
   - `safeNext` accepts only same-origin paths inside the role's own area: coach `/coach…`, trainee `/app…`, `/onboarding`, `/join`.
   - It rejects `//`, backslashes, encoded traversal and control characters.
4. While `password_change_required` is set, `homeFor` returns the first-password form, and every coach route is held there (`requireCoach({passwordChange})`).

## Self-registration (trainee only)

```
/register ─► register() ─► gate? ─► auth.begin_registration ─► email link (24 h)
                                         │ exists → "you already have an account" email
/auth/verify#code ─► /auth/verify/confirm ─► auth.complete_registration ─► session ─► /onboarding?welcome=1
```

- **`auth.registrations`** holds pending requests: normalized email, name, password hash (never plain text), token digest, privacy-notice id, coach id and expiry. `or_identity` can read only non-secret columns.
- **`complete_registration`**, in one transaction:
  1. Takes a per-address advisory lock, so concurrent links cannot create two accounts.
  2. Creates the verified user, or adopts an untouched invitation placeholder.
  3. Creates the trainee profile.
  4. Creates `coach_trainees` with origin `self_registration`. No membership is created.
  5. Records the privacy receipt, voids other pending links and reset tokens, and creates an `aal1` session and an audit event.
- **Gate:** `registrationGate()` is open only when all four hold: `PUBLIC_REGISTRATION=on`, email configured, an approved privacy notice exists, and exactly one active owner exists (`auth.registration_status()`).

## Service entitlement

- `or_private.service_entitled(rel)` is true for an invitation relationship, or for a relationship with an active membership covering today.
- The trigger `require_service_entitlement` refuses trainee writes to chat, media, metrics, protein and pain reports with `PT403 service_entitlement_required`.
- `requireService()` redirects non-entitled trainees to `/app`, which shows `ServicePending`.
- Access is never granted from client state.

## Account management

The shared components live in `src/components/account/`. The actions are in `src/server/account-actions.ts`; they authorize from the session and derive the return path from the database role.

| Feature | Behaviour |
|---|---|
| Password change | Current password re-verified with a throttle. Other sessions are revoked, the current session is rotated, and a security email is sent |
| Email change | `auth.email_changes`; a link to the new address (30 min). The change applies only after confirmation |
| Authenticator | Owner: `aal2` step-up for sensitive actions. Not offered to trainees. A trainee who connected one earlier is still asked for it and can remove it |
| Quick sign-in | Optional passkey of the device itself (fingerprint, face or screen lock): `src/server/passkeys.ts`, `auth.passkeys`, `auth.passkey_challenges`. Turning it on asks for the password once. The password always keeps working. A passkey opens an `aal1` session, so it does not replace the owner's step-up |
| Devices | Sign out others; sign out |

## Temporary first password (operator)

- `auth.set_initial_password` sets a 72 h expiry (`password_expires_at`).
- It is refused if the account is already activated. The only exception is when the current password is itself an expired temporary one.
- Replacing the password clears the expiry (trigger `clear_temporary_expiry`).
- An expired temporary password does not resolve to a user, so any live session ends as well.
