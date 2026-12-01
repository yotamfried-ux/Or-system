# Backend API contracts

## Authentication and transport

Use the Supabase project URL and publishable key with the Supabase Auth SDK. The V1 product uses verified email identities. Sign-up creates a trainee profile, sign-in returns a refreshable session, and Supabase Auth handles confirmation, reset, password/email changes and sign-out. Keep refresh tokens in approved client storage through the Auth SDK. Coach roles are provisioned by an operator. A coach calls `create_invitation_v1(p_email)`, delivers the short-lived token through an approved channel, and the trainee calls `accept_invitation_v1(p_token)` using the matching verified email account. Keep the token out of logs and analytics. A closed relationship requires a new invitation before it can reopen.

Supabase Data API commands use `POST /rest/v1/rpc/<name>`, `Authorization: Bearer <access_token>`, the project `apikey`, and a JSON object whose property names match the function arguments. Read relations through `GET /rest/v1/<table>` using explicit filters and deterministic order. UUIDs are strings, dates are ISO calendar dates, and timestamps carry a UTC offset. Use `Asia/Jerusalem` when interpreting OR's default business calendar. The API returns database timestamps even when a user will see a local date. SQL constraints enforce the accepted schema and each RPC's migration is the versioned source for exact argument and result types. Export OpenAPI from the Data API using an authenticated development session when integrating a consumer.

Bound API queries using `limit` and a stable keyset filter. SQL `42501` means the action or resource is unavailable, `22023` means invalid input, and `PT409` means reload the canonical revision or resolve a conflicting request. `PT429` calls for delayed retry, and `22000`, `23514` or `22P02` indicate invalid typed data. Keep provider errors, request bodies, user text and resource links out of external diagnostics.

| Domain | Reads | Commands |
|---|---|---|
| Identity | `profiles`, `coach_trainees`, `notifications` | `create_invitation_v1`, `accept_invitation_v1`, `close_relationship_v1`, `set_display_name_v1`, `mark_notification_read_v1` |
| Onboarding and consent | `onboarding`, `content_versions`, `consents`, `health_declarations`, `medical_clearances` | `save_onboarding_v1`, `accept_terms_v1`, `submit_health_v1`, `submit_medical_clearance_v1`, `health_status_v1` |
| Membership | `memberships`, `membership_events`, `membership_freezes` | `start_membership_v1`, `change_membership_v1`, `membership_summary_v1` |
| Workout authoring | `exercises`, `exercise_alternatives`, `exercise_videos`, `programs`, `program_versions`, `program_assignments` | `save_exercise_v1`, `set_exercise_archived_v1`, `set_exercise_alternative_v1`, `add_exercise_video_v1`, `approve_exercise_video_v1`, `set_trainee_bonus_v1`, `publish_program_v1`, `clone_program_v1`, `assign_program_v1`, `end_program_assignment_v1` |
| Workout execution | `calendar_workouts`, `workout_sessions`, `workout_items`, `workout_sets` | `schedule_workout_v1`, `move_workout_v1`, `cancel_workout_v1`, `open_workout_v1`, `sync_workout_v1`, `prior_exercise_performance_v1`, `workout_progress_v1` |
| Group sessions | `group_sessions`, `group_session_participants` | `create_group_session_v1`, `enroll_group_session_v1`, `remove_group_session_participant_v1`, `move_group_session_v1`, `cancel_group_session_v1` |
| Measurement and protein | `progress_metrics`, `protein_entries`, `nutrition_preferences` | `record_progress_metrics_v1`, `progress_period_summary_v1`, `set_nutrition_preferences_v1`, `nutrition_settings_v1`, `record_protein_v1`, `suggest_menu_v1` |
| Private files | `private_media` and monthly photo queries | `reserve_private_media_v1`, `finalize_private_media_v1`, `fail_private_media_upload_v1`, `set_private_media_sharing_v1`, `request_private_media_deletion_v1` |
| Check-ins and chat | `checkin_schedules`, `checkins`, `pain_reports`, `chat_messages`, `chat_mentions` | `configure_checkin_v1`, `configure_inactivity_v1`, `submit_checkin_v1`, `report_pain_v1`, `send_chat_message_v1`, `coach_weekly_summary_v1` |

## Versioned writes and offline training

Program publishing accepts an array of workouts with `key`, `name`, `classification` and `groups`. Each group has `type` (regular, superset, drop_set or giant_set) and an `exercises` array. An exercise contains `exercise_id` and `sets`. Each set contains `reps` and `rest_seconds` plus optional `rpe`, `rir` and `notes`. Publish with `p_expected_version` (zero on new program). Each assignment and workout keeps its original version. An exercise URL is visible to trainees only after review. Demo links should contain no private identifiers or credentials.

Opening the same calendar workout returns the same session. Persist a local queue of `{p_session_id,p_operation_id,p_base_revision,p_command}` before reporting a successful local save. Use a fresh UUID for each distinct intent and transmit in order. The command object has `type` and fields from the relevant row.

| Type | Payload |
|---|---|
| `set` | `item_id`, `ordinal`, and at least one of `completed`, `weight_kg`, `reps`. Omit existing fields to keep their values. |
| `swap` | `item_id`, `exercise_id` from the prescribed alternatives. |
| `bonus` | New client-generated `item_id` and a coach-assigned `exercise_id`. |
| `finish` | `outcome` set to `partial` or `completed`. Partial saves the existing record. |

The response receipt contains `operation_id`, `session_id`, `revision`, `state`, and `item_id` when relevant. Keep ID, base revision and exact payload for retries. A repeated accepted command returns its original receipt. A stale new command returns `PT409`. Fetch the canonical session and sets, present any conflict, and generate a fresh operation ID if the resulting intent changes. The server accepts a final state once. Use workout `rest_seconds` for the future manual timer.

A coach schedules a group session, then adds each eligible trainee's assigned workout using a client enrollment request UUID. A repeated request reuses its receipt without recreating a removed participant. Use a fresh request UUID for a deliberate re-enrollment. Calendar moves and cancellations for a group go through the group command with its expected revision. They coordinate the live roster in one transaction. Trainees see their own participation and the shared schedule. Started workout history stays intact.

## Progress, medical files and check-ins

Reserve a UUID before uploading. Use the returned `bucket_id` and `object_name` in the authenticated Supabase Storage API with `upsert: false`. Allowed media kinds are `progress_photo`, `technique_video` and `medical_document`. Front, side and back slots use the first date of the month and support replacement via a new object. Finalize only after successful upload. For a failed attempt, mark it failed or retry the same pending object before its reservation expires. Coach access to nonmedical media requires sharing. Pending deletion prevents new links. A pre-existing signed link remains usable for at most its 60-second life. Physical deletion requires a recorded approval.

Medical questionnaires and terms stay inactive until reviewed versions are approved. Health declaration submission takes a Boolean answer keyed by each approved question ID and a full signature. A positive answer records a clearance requirement. A reviewed clearance must refer to a finalized medical file, and active review never sends files or answer text to the coach by default. Published versions are immutable. Tier changes and signature receipts reference the version signed.

A check-in accepts `weight_kg`, optional `average_steps` and `protein_grams`, integer 1–5 scores for `energy`, `sleep`, `load`, `recovery`, `hunger`, `fullness` and `habits`, a Boolean `pain`, optional `pain_notes` and `technique_media_id`, and the open answers `worked` and `challenge`. Missing steps and permitted protein use available period observations. Premium requires protein data. Check-in cadence is `weekly`, `fortnightly` or `monthly` and uses a local anchor day, time and IANA zone. Trainee overrides apply ahead of tier defaults. Chat messages and standalone pain reports use client UUIDs for retry. An explicit mention carries `kind` and `id`; its relationship and recipient access are checked at write time.

## Vercel routes and operations

| Method and path | Response |
|---|---|
| `GET /api/v1/health` | `200 {status:"ok", apiVersion:1}` for process liveness. |
| `GET /api/v1/media/{mediaId}/download` | User bearer required. Returns `{url, expiresInSeconds:60}` after authorization. Invalid ID is 400, missing identity is 401, unavailable resource is 404. |
| `GET /api/internal/jobs` | Server bearer required. Returns `{jobs:[{job,ok}]}` with 200 for all successes, 503 on job failure. Membership runs ahead of engagement. Approved deletion runs independently and can resume after its lease. |

The worker generates in-app records with stable recipient, kind, urgency, event UUID and deduplication key. Check-in/pain alerts and workout completion have transactional side effects. Channels beyond the in-app inbox, quiet hours and reminders for those channels require approved delivery policy and a provider. The worker holds no frontend state.

## V4 handoff — 2026-12-01
Source snapshot: `feat/v1-backend` at `01b5291530bf9d1cb3a7d8b5f2346b631a27eedc`. V4 consolidates presentation, not API endpoints. Map each action to authorized commands and stable IDs; verify current implementation for later B/A/L/SEC requirements separately. Never use sample identity or fake confirmation as a contract.

## Owner contracts — 2026-12-01
Owner-only commands and reads follow [ADR 0001](adr/0001-business-scope-and-owner-capability.md): `public.*_v1` invoker wrappers over `or_private` definer functions, `42501 owner_required` for missing or revoked grants, and `42501 step_up_required` where `aal2` is needed. Detailed B-series contracts are appended per module as implemented.

### Owner RPCs (Data API `rpc/…`, all require an unrevoked owner grant)
| Contract | Purpose | Step-up | Idempotency / conflicts |
|---|---|---|---|
| `my_capabilities_v1()` | `{coach, owner, step_up}` for the session | – | – |
| `create_plan_v1`, `save_plan_draft_v1`, `publish_plan_version_v1`, `retire_plan_version_v1`, `list_plans_v1` | B05 catalog (coach: offered versions only) | – | client UUIDs; `stale_revision` (40001), `published_plan_immutable` (55000), `no_retroactive_publication` |
| `start_membership_from_plan_v1` | coach starts membership with price snapshot; `start_membership_v1` returns `plan_required` once a catalog exists | – | same membership id + other plan → `membership_request_conflict` |
| `record_payment_v1`, `record_refund_v1`, `reverse_ledger_entry_v1` | B09 manual ledger | aal2 ≤15 min | client UUIDs; `duplicate_external_receipt`, `refund_exceeds_payment`, `reverse_refunds_first` |
| `save_business_setting_draft_v1`, `preview_business_setting_v1`, `publish_business_setting_v1`, `business_settings_v1` | B01–B03 (`profile`,`notifications`,`booking`) | – | `stale_revision`, `later_version_scheduled` |
| `restrict_bookings_v1`, `lift_booking_restriction_v1`, `booking_restrictions_v1` | B04 (trainee sees own scope without reason) | – | `restriction_request_conflict` |
| `trainee_cancel_workout_v1` | trainee cancels own individual workout (window enforced) | – | revision |
| `owner_customers_v1(filters, sort, offset, limit≤100)`, `owner_customer_detail_v1` | B11/B12 | – | – |
| `membership_dashboard_v1`, `business_report_v1(from,to,tier,compare)`, `financial_report_v1(from,to,tier)` | B06–B08; period ≤ 366 days, Asia/Jerusalem local dates, money in integer minor units per currency, `unknown` counts | – | – |

Booking enforcement errors (PT409 → HTTP 409): `booking_restricted`, `booking_date_unavailable`, `reschedule_window_closed`, `cancel_window_closed`, `booking_lead_time`, `booking_horizon`, `group_capacity_reached`.

### Export HTTP routes (B13–B15)
- `POST /api/v1/exports` `{id, kind: customers|financial, filters, columns}` → 201 `{id, state: ready, rowCount, downloadToken, expiresAt}`; 403 `owner_required` / `step_up_required`; 400 `invalid_export_scope`; 413 `export_too_large`; 429 `rate_limited` / `export_in_progress`.
- `GET /api/v1/exports/:id` → state `generating|ready|downloaded|failed|expired`.
- `POST /api/v1/exports/:id/download` `{token}` → 200 XLSX (`no-store`, `attachment`), 410 if already downloaded/expired. Token valid 10 minutes, one use; file deleted on claim.
- Columns: customers `name, plan, status, starts_on, ends_on, remaining_sessions, restricted`; financial sheets `summary, payments, refunds, outstanding`.
