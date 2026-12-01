# ADR 0001 — Business scope and owner capability

- Status: PROPOSED (engineering), pending owner confirmation of "owner role scope" listed as open in B01–B10.
- Date: 2026-12-01
- Requirements: B01, B03–B09, B11–B15, A01–A10, E06, N04, SEC04.

## Context

B01–B15 scope settings, policies, restrictions, reports, payments and exports to the *owner* and require "cross-tenant" negative tests. The implemented schema (`feat/v1-backend` @ 517cc0c) has only `profiles.role in ('coach','trainee')`. Business-wide data is already global, not coach-scoped:

- `content_versions` (terms/health), `membership_policies` and `membership_business_days` have no coach or business column; approval/publication is an operator (`service_role`) action.
- Relationship data (`coach_trainees` and everything keyed by `relationship_id`) is scoped to one coach and one trainee.

V1 describes one business: Or is the client and intended business owner, and the product is delivered to her for ownership transfer (V1 §handover, N06). The owner role's exact scope (whether a non-coach assistant may hold it) is an open owner decision.

## Decision

1. **One deployment = one business.** Each Supabase project and Vercel project serves exactly one business (Or's). The business boundary is the deployment, consistent with the existing global content/policy tables. No `business_id` column is added. A second business gets its own deployment. This keeps the handover and backup/restore unit equal to the business.
2. **Owner is a database-held capability, separate from coaching.** New table `or_private.owner_grants(profile_id, granted_at, revoked_at)`. Only `service_role` (operator provisioning) can grant or revoke. Auth metadata and client input are never trusted. `or_private.is_owner()` requires a live session plus an unrevoked grant. Or is provisioned as coach **and** owner. A future non-coach owner/admin is possible without schema change; a second coach does not automatically gain owner rights.
3. **Scope rules.**
   - Owner-only: business settings and policy versions (B01–B03), booking restrictions (B04), plan catalog and prices (B05), payment ledger confirmation (B09), business reports and financial reports (B06–B08), customer management and exports (B11–B15), Product Intelligence controls (A-series, B10), DSAR decisions (E04).
   - Owner reads across all relationships in the deployment. Health answers, clearance files, private media and chat are **not** made readable by owner capability: they remain under the existing relationship/trainee rules (backend.md), and exports exclude them (B13).
   - Coach without owner capability: keeps the existing relationship scope only.
   - Trainee: own data; never owner endpoints.
4. **Owner reads go through RPCs only; existing RLS is unchanged.** Owner access across relationships is provided only by `or_private` SECURITY DEFINER read functions with `public.*_v1` invoker wrappers and explicit column allowlists. No `or is_owner()` is added to existing table policies: that would expose onboarding free text and other relationship data through the Data API and change behaviour proven by the existing pgTAP suite.
5. **Owner scope includes closed relationships.** Reports, churn, the B11 "ended" status and financial history need them. A separate helper `or_private.is_owner()` is used, and `can_access`/`is_relationship_coach` (active-only) are not modified. Health answers, clearance files, media and chat of open or closed relationships remain unreachable through owner capability.
6. **Owner capability does not bypass legal/medical gates.** The owner drafts and publishes *operational* settings: booking windows, operating hours, capacity, restrictions, notification timing and plan catalog entries. Terms, health questionnaires, privacy notices, statutory membership rules and medical rules keep the reviewed/operator activation path and stay disabled until approved. A test asserts that the owner cannot activate a legally gated version.
7. **Step-up authentication (revisitable).** B15 requires reauthentication for bulk or sensitive access and E06 MFA for privileged access. Payment confirmation and correction (B09), customer and financial export and download (B13–B15) and DSAR decisions (E04) require `aal2` in the JWT and stored session, with a second factor verified in the last 15 minutes (`amr`), in addition to the owner grant. Grant history is kept in `audit_events`. Other owner operations require `aal1` and an unrevoked grant. This implements stated requirements; the threshold can be revised with the owner.
8. **Grant lifecycle is audited.** `grant_owner_v1`/`revoke_owner_v1` are executable only by `service_role` and write `audit_events`. Revocation takes effect on the next call even when the caller's JWT is still valid, because every check reads the grant table.
9. **Existing coach RPCs touching business-wide data:**
   - `start_membership_v1`/`change_membership_v1` (coach of the relationship): stay coach-callable. Under B05 a new membership must reference a published plan version, and its price and terms snapshot are copied onto the membership. Existing memberships without a plan version remain valid (history preserved).
   - `configure_checkin_v1`, `configure_inactivity_v1`, group session commands: relationship-scoped coach operations, unchanged. Booking-policy enforcement (B02) and restrictions (B04) are added as checks inside the booking/move/cancel commands, not as new parallel commands.
   - Operator-only approval of `content_versions`/`membership_policies`: unchanged.
10. **Tests replace "cross-tenant" with:** non-owner coach, trainee, anonymous, revoked owner grant, `aal1` where `aal2` is required, closed relationship and expired session, at both RPC/Data API and HTTP layers.

## Pending owner decision

Who receives the owner grant (Or only, or also an assistant) and whether additional coaches will exist. The schema does not depend on the answer.

## Consequences

- Minimal migration; no rewrite of existing RLS.
- Multi-business SaaS is out of scope for V1. Converting later requires adding a business key to global tables. That is acceptable because V1 has no such requirement.
- The owner decision O-list item "owner role scope" can change who receives a grant, not the schema.

## Alternatives rejected

- Coach as tenant boundary (`coach_id` on all business tables): contradicts the existing global content/policy tables and would require re-keying them, with no V1 requirement for several independent coaches.
- Full `businesses` table with membership: adds keys, RLS joins and migration risk without a V1 need.
- Role value `'owner'` in `profiles.role`: conflates coaching and ownership, and one profile needs both.
