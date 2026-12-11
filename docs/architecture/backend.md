> **Infrastructure Update (2026-12-11):** Hosted **Supabase** and **Vercel** have been **RETIRED**. Production/staging runs on **Google Cloud Run** (`or-review-staging`) + **Cloud SQL PostgreSQL 15** (`or-review-pg` / `or_review_db`) in `or-review-client`. See [INFRASTRUCTURE.md](../../INFRASTRUCTURE.md).

# OR V1 backend design

The modular monolith uses Supabase Auth, PostgreSQL and private Storage. The versioned Vercel API exposes orchestration and health. The frontend can use the documented Supabase Auth and Data API directly for row-scoped reads and transactional commands. A service per module would add credentials, delivery and consistency dependencies without a known scale requirement. An application-only authorization layer would leave relationships and state invariants outside the database's transaction boundary.

## Data model

```mermaid
erDiagram
  AUTH_USER ||--|| PROFILE : identifies
  PROFILE ||--o{ COACH_TRAINEES : participates
  COACH_TRAINEES ||--o| ONBOARDING : records
  COACH_TRAINEES ||--o{ MEMBERSHIP : purchases
  MEMBERSHIP ||--o{ MEMBERSHIP_EVENT : records
  COACH_TRAINEES ||--o{ CONSENT : gives
  CONTENT_VERSION ||--o{ CONSENT : accepted
  PROFILE ||--o{ EXERCISE : manages
  PROFILE ||--o{ PROGRAM : authors
  PROGRAM ||--o{ PROGRAM_VERSION : snapshots
  COACH_TRAINEES ||--o{ PROGRAM_ASSIGNMENT : receives
  PROGRAM_VERSION ||--o{ PROGRAM_ASSIGNMENT : pins
  PROGRAM_ASSIGNMENT ||--o{ CALENDAR_WORKOUT : plans
  GROUP_SESSION ||--o{ GROUP_SESSION_PARTICIPANT : schedules
  CALENDAR_WORKOUT ||--o| GROUP_SESSION_PARTICIPANT : links
  CALENDAR_WORKOUT ||--o| WORKOUT_SESSION : opens
  WORKOUT_SESSION ||--o{ SET_PERFORMANCE : logs
  WORKOUT_SESSION ||--o{ SYNC_RECEIPT : deduplicates
  COACH_TRAINEES ||--o{ METRIC : tracks
  COACH_TRAINEES ||--o{ PROTEIN_LOG : tracks
  COACH_TRAINEES ||--o{ MEDIA : owns
  COACH_TRAINEES ||--o{ CHECK_IN : submits
  COACH_TRAINEES ||--o{ CHAT_MESSAGE : exchanges
  PROFILE ||--o{ NOTIFICATION : receives
```

## Authorization and review

| Principal | Permitted scope |
|---|---|
| Anonymous | Auth entry points and liveness |
| Trainee | Own profile, active assignments and authorized data for own coach relationship; own writes through scoped commands |
| Coach | Own catalog, programs and approved relationships; only product-approved review/signed media scope |
| Background | Explicit service-only scheduler and maintenance calls, never browser credentials |
| Operator | Coach provisioning, reviewed legal/medical content activation and scenario-specific approvals |

Roles come from database-owned profiles, never Auth user metadata. An active relationship is mandatory on both read and write paths. Sensitive health answers and clearance files default to trainee-only access pending an approved disclosure policy. Rows are explicitly granted under RLS. Commands requiring elevated table rights run in an unexposed schema, verify the actor and use fixed search paths. Public wrappers run as invoker. Mutation-only tables grant no direct client writes. Storage keys bind an immutable UUID to a reservation. Upload and read permission must match reservation state, type and actor. Unapproved AI demonstrations remain coach-only. Exception reporting includes only action, IDs, timestamps and bounded error codes.

## Contracts and consistency

Data API reads use explicit RLS-protected relations. Writes that cross rows use named versioned RPCs with constrained types and checks. Vercel routes return JSON with stable error codes and no private provider diagnostics. Auth rejects unauthenticated requests; missing or unauthorized entity returns an opaque failure. Stale revisions and reused idempotency keys with different payloads conflict. Unique constraints deduplicate membership and scheduled events, session openings, and client workout operations. Row locks serialize resource transitions. Accepted workout operations replay stored receipts, even after finalization. Program and legal publications are immutable.

Membership transitions follow recorded start/renew/freeze/resume/cancel events. A workout transitions from in progress to partial or completed; only completed sessions count as full completion. A check-in transitions from pending/overdue to submitted with a single result. A file transitions from reserved to ready or failed, then deletion pending when retention permits. Activation of terms, questionnaire, nutrition, and policy knobs requires a reviewed version. Provisional examples in V1 are not active terms.

Scheduled work uses bounded database transactions, unique business keys and in-app notifications with explicit recipients. Pain and low recovery alerts are inserted transactionally with the originating record. External dispatch is optional and has no sensitive payload. Policies requiring decisions on holidays, thresholds, medical restrictions, minors, retention, delivery channels, and paid providers stay inactive. Keep immutable business history and apply physical deletion only under approved retention/legal rules. Use encrypted isolated backups including Storage objects, and verify restore against synthetic fixtures. Restore in isolation before cutover; roll forward migrations for production remediation.

## Build and verify

Foundation establishes profiles, relationships, identity, grants, audit, notifications and private-development setup. Independent modules implement membership/consent, programs/workouts, progress/media/nutrition and check-in/communication against that contract. Verify with pgTAP on disposable Supabase, integration against Auth, REST and Storage, type checks, build, dependency audit and synthetic recovery. The original requirements and thresholds are in V1 and its traceability matrix.

## V4 handoff — 2026-12-01
Source snapshot: `feat/v1-backend` at `01b5291530bf9d1cb3a7d8b5f2346b631a27eedc`. V4 uses one authorized customer identity and contextual tabs. RLS and policy boundaries remain unchanged. No duplicate domain or endpoint merely to mirror a design frame. Verify expansion requirements separately.

## Business scope — 2026-12-01
[ADR 0001](adr/0001-business-scope-and-owner-capability.md) (PROPOSED): one deployment serves one business; owner is a database-held, operator-granted, audited capability separate from coaching. Owner cross-relationship reads use allowlisted RPCs only; existing table RLS is unchanged. Owner capability never activates legally/medically gated content. Step-up `aal2` for payments, exports and DSAR decisions.
