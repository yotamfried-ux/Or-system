# OR backend data inventory (E01)

Generated from migrations at revision 4c294b5 (rows added since are verified by `npm run check:inventory`). Retention periods are NOT approved (owner decisions O07/O08); every retention cell says 'pending O08'.

Scope notes: the sources are the 11 files in `supabase/migrations/`. The 11th file, `20261201000400_legal_consent.sql`, is untracked in git and is not in revision 254ec0e, so its tables and RPCs are included from the working tree. Table and column names are as written in the SQL. "Who can read" is inferred from RLS policies and grants; cells marked "verify" need a check against the running database.

Legend: **SENSITIVE-HEALTH** = health, medical or body data. FINANCIAL = money or payment data. "Relationship members" = the trainee and the coach of an active `coach_trainees` row. "Owner via RPC" = read only through an owner-gated definer function, with the fields named.

## Tables

| Table | Purpose | Personal / sensitive fields | Subject | Who can read | Retention |
|---|---|---|---|---|---|
| `public.profiles` | Account role and display name | display_name; role | trainee / coach | own profile; counterpart of an active relationship (profile_read); owner via RPC (display_name) | pending O08 |
| `public.coach_trainees` | Coach-trainee relationship | coach_id, trainee_id, closed_at | trainee | relationship members (relationship_read); owner via RPC (customer list) | pending O08 |
| `or_private.invitations` | Coach invitation tokens; the invited address is kept only in the `auth.email_outbox` message (kind `invite`) | email_digest (unsalted SHA-256 of email, pseudonymous) | trainee (prospective) | service only (definer RPCs); owner sees the pending count; the inviting coach lists, renews and cancels her own unused invitations (`or_private.my_invitations`, `cancel_invitation`) with the address taken from the mailed message; `or_private.invitee_known` tells her only about herself and her own active clients | pending O08 |
| `or_private.audit_events` | Audit trail, no payloads | actor_id, relationship_id, subject_id; details (counts, key names, outcome) | system | service only (no grants) | pending O08 |
| `or_private.rate_windows` | Rate-limit counters | actor_id | system | service only (definer) | pending O08 |
| `public.notifications` | In-app notifications | recipient_id; kind reveals events (checkin_pain, pain_reported, health_clearance_required, program_ready with the program id, booking_moved, booking_cancelled; the key of the last two holds the workout id and its old and new times); no body text | trainee / coach | recipient, when the relationship is accessible (notification_read) | pending O08 |
| `or_private.job_runs` | Job heartbeat | none (job name, outcome) | system | service only | pending O08 |
| `public.onboarding` | Trainee intake form | full_name, birth_date, age_years, email, phone, preferred_address, city; free text motivation, daily_routine, previous_experience, exercise_preferences (verify health content); training_levels, goals, equipment | trainee | relationship members (read_onboarding); owner via RPC (full_name, email, phone) | pending O08 |
| `public.content_versions` | Reviewed legal, health, terms and notice content | none (content); health questionnaire text | system | published notices: anon and authenticated; health and terms: trainee or coach per can_read_or_content; operator writes only | pending O08 |
| `public.membership_policies` | Approved membership rules | none | system | authenticated, when approved and terms readable (read_membership_policy) | pending O08 |
| `public.membership_business_days` | Business-day calendar | none | system | service only (no grant to authenticated; verify) | pending O08 |
| `public.memberships` | Membership and package record | relationship_id, tier, dates, status, sessions; price_minor, currency, plan_version_id (FINANCIAL) | trainee | relationship members (read_memberships); owner via RPC (price, status, dates) | pending O08 |
| `public.membership_events` | Membership event history | request and result snapshots of the membership row (includes price_minor; verify); membership ids | trainee | relationship members (read_membership_history); owner via RPC (renewal events) | pending O08 |
| `public.membership_freezes` | Freeze periods | starts_on, ends_on | trainee | visible wherever the membership is visible (read_membership_freeze via memberships RLS) | pending O08 |
| `public.consents` | Terms acceptance | signed_name (signature), signed_at | trainee | relationship members (read_consents) | pending O08 |
| `public.health_declarations` | Health questionnaire answers | **SENSITIVE-HEALTH**: answers (per-question health answers), clearance_required; signed_name | trainee | **SENSITIVE-HEALTH**: trainee (read_health_declarations); the trainee's own coach through `or_private.client_declaration`, only when listed in `or_private.shared_declarations` | pending O08 |
| `public.medical_clearances` | Medical clearance review | **SENSITIVE-HEALTH**: media_id (link to medical document), issued_on, review_state, valid_until | trainee | **SENSITIVE-HEALTH**: trainee only (read_medical_clearance); review by service | pending O08 |
| `public.progress_metrics` | Body measurements per day | **SENSITIVE-HEALTH**: weight_kg, body_fat_percent, circumferences_cm, steps, note (free-text "general feeling", ≤1000 chars) | trainee | relationship members, including the coach (metrics_related_read); not in owner RPCs | pending O08 |
| `public.nutrition_preferences` | Nutrition settings and protein target | **SENSITIVE-HEALTH**: daily_protein_target_grams; optional-feature flags | trainee | relationship members (nutrition_related_read); written by coach | pending O08 |
| `public.protein_entries` | Daily protein intake | **SENSITIVE-HEALTH**: grams, target_grams, percent_of_target | trainee | relationship members (protein_related_read) | pending O08 |
| `or_private.menu_templates` | Reviewed menu templates | approval_reference (not personal); menu | system | service only (no grants; used by definer suggest_menu) | pending O08 |
| `public.private_media` | Metadata for progress photos, technique videos, medical documents | owner_id, relationship_id; photo_month, photo_angle (**SENSITIVE-HEALTH** body images); kind medical_document (**SENSITIVE-HEALTH**) | trainee | owner trainee; coach only for ready, shared, non-medical items (media_related_read); medical documents trainee only | pending O08 |
| `or_private.media_deletion_approvals` | Service approval of media deletion | approval_reference | system | service only | pending O08 |
| `public.exercises` | Coach exercise catalog | coach_id; name, instructions, notes (not personal; verify notes) | coach | coach owner; trainee when the exercise is in their program, bonus or session (can_read_exercise) | pending O08 |
| `public.exercise_alternatives` | Exercise alternatives | none | coach | readable when both exercises are readable (alternatives_read) | pending O08 |
| `public.exercise_videos` | Exercise video links and review | url (external link); reviewed_by (coach profile id) | coach | coach owner; trainee only when reviewed, not withdrawn and the exercise is readable | pending O08 |
| `public.programs` | Program header | coach_id; name; archived_at; reusable (kept for other trainees as well); continues (the program a trainee's own copy was made from) | coach | coach owner only (programs_read); trainee has no direct read | pending O08 |
| `public.program_versions` | Immutable program versions with recipe | workouts jsonb (exercises, sets, notes); not personal | coach | coach owner; trainee on assigned versions (can_read_program_version) | pending O08 |
| `or_private.program_version_exercises` | Index of exercises per version | none | system | service only (revoked from authenticated) | pending O08 |
| `or_private.program_drafts` | The program the coach is building for one trainee, one row each, until it is sent or discarded | relationship_id; name, workouts jsonb (exercises, sets, coach notes); editor (random id of the open page) | trainee | the trainee's coach through scoped functions; never the trainee | deleted when sent or discarded, and with the relationship; otherwise pending O08 |
| `public.program_assignments` | Program assigned to a trainee | relationship_id; assigned_at, ended_at; replaced_by (the assignment of a newer version) | trainee | relationship members (program_assignments_read) | pending O08 |
| `public.trainee_bonuses` | Trainee-specific extra prescriptions | relationship_id; prescription jsonb (training data) | trainee | relationship members, when the exercise is readable (trainee_bonuses_read) | pending O08 |
| `public.calendar_workouts` | Scheduled workouts | relationship_id; scheduled_at, time_zone, state (training schedule); booking_policy_version_id; series_id (links a weekly booking); kind (with the coach or alone), duration_minutes, has_time; fixed_day (the weekday of the program that put the workout in the calendar); missed_at (the coach's mark that a workout without a program did not take place); move_state, move_from, move_asked_at (a move that the trainee asked for and the coach has not answered, or did not approve) | trainee | relationship members (calendar_read); owner via RPC (scheduled_at, state in recent sessions) | pending O08 |
| `public.workout_sessions` | Workout session log | relationship_id; started_at, finished_at, state (training activity) | trainee | relationship members (workout_sessions_read); owner via RPC (finished_at, state) | pending O08 |
| `public.workout_items` | Exercises performed in a session | display_name, instructions, exercise_id (training) | trainee | relationship members via session (workout_items_read) | pending O08 |
| `public.workout_sets` | Set results | weight_kg, reps, seconds, rpe, rir, notes (free text; verify health content) | trainee | relationship members via session (workout_sets_read) | pending O08 |
| `or_private.workout_receipts` | Sync idempotency receipts | command jsonb (includes set results) | system | service only (revoked; definer) | pending O08 |
| `public.checkin_schedules` | Check-in schedule per coach, tier or relationship | coach_id, relationship_id; timezone; cadence | coach | coach owner (checkin_schedule_owner) | pending O08 |
| `public.checkins` | Periodic check-in answers | **SENSITIVE-HEALTH**: weight_kg, average_steps, protein_grams, scores (energy, sleep, load, recovery, hunger, fullness, habits), pain, pain_notes, worked, challenge (free text) | trainee | relationship members, including the coach (checkin_relationship_reads); owner via RPC only for counts (verify) | pending O08 |
| `or_private.checkin_receipts` | Submit idempotency digest | request_digest (hash of answers) | system | service only | pending O08 |
| `public.pain_reports` | Pain reports | **SENSITIVE-HEALTH**: notes (free text); calendar_workout_id | trainee | relationship members, including the coach (pain_relationship_reads) | pending O08 |
| `public.exercise_notes` | What a trainee writes to the coach about one exercise of a workout | body (free text, may include health content), exercise_name, session_id, item_id | trainee | relationship members (exercise_notes_read); written by the trainee through `or_private.write_exercise_note`; part of the subject access export | pending O08 |
| `public.inactivity_rules` | Coach inactivity setting | coach_id; lookback_days | coach | coach owner (inactivity_owner) | pending O08 |
| `public.chat_messages` | Coach-trainee messages | sender_id; body (free text; verify health content) | trainee / coach | relationship members (chat_members_read) | pending O08 |
| `public.chat_mentions` | Chat references to exercises, workouts or exercise notes | exercise_id, calendar_workout_id, note_id | trainee / coach | relationship members; mention visible when its target is readable (chat_available_mentions) | pending O08 |
| `or_private.chat_message_receipts` | Send idempotency receipts | mentions jsonb | system | service only | pending O08 |
| `public.group_sessions` | Shared group session slot | coach_id; label; scheduled_at, duration_minutes, time_zone, state | coach | coach owner; trainee participants (can_read_group_session) | pending O08 |
| `public.group_session_participants` | Trainee enrolment in a group slot | relationship_id, calendar_workout_id, removed_at | trainee | coach owner of the session; the trainee participant (group_participant_read) | pending O08 |
| `or_private.owner_grants` | Owner capability grants | profile_id; granted_at, revoked_at (staff identity) | owner | service only (no grants; is_owner definer) | pending O08 |
| `public.plans` | Plan catalog entries | code, tier, title (a published version carries its own title) | owner | no direct read; owner sees all, coach sees published via list_plans_v1 | pending O08 |
| `public.plan_versions` | Immutable plan price and term versions | price_minor, currency (FINANCIAL); change_reason, published_by (staff) | owner | no direct read; owner sees all, coach sees published offered versions via list_plans_v1 (change_reason hidden from coach) | pending O08 |
| `public.payment_records` | Manual payment ledger | amount_minor, currency, method, external_reference, received_on, note, recorded_by (FINANCIAL) | trainee (payer) | no direct read; owner via RPC (customer_detail, financial_report) | pending O08 |
| `public.payment_refunds` | Refund ledger | amount_minor, refunded_on, reason, recorded_by (FINANCIAL) | trainee (payer) | no direct read; owner via RPC (financial_report) | pending O08 |
| `public.membership_charges` | Expected charge of each membership period | relationship_id, membership_id, period and due dates, agreed_minor, amount_minor, currency (FINANCIAL) | trainee (payer) | no direct read; owner via or_private.charges_page and the business reports; the trainee's own data copy | pending O08 |
| `public.charge_changes` | Owner's decisions on an expected amount | previous and new amount, reason, changed_by (FINANCIAL) | owner / trainee (payer) | no direct read; owner writes via or_private.adjust_charge (step-up) and or_private.dismiss_charge (a period from before payments were followed, no step-up) | pending O08 |
| `public.business_setting_versions` | Versioned business settings | business_name, contact_email, contact_phone (business contact; verify if personal); booking and notification settings | owner | no direct read; owner sees full history; coach and trainee see current profile and booking version via business_settings_v1 (notifications owner only) | pending O08 |
| `public.booking_restrictions` | Scoped booking restrictions | relationship_id; reason (internal free text; verify health or medical content); actions, starts_at, ends_at; created_by, lifted_by (staff) | trainee | no direct read; owner via RPC (full list); trainee sees own active scope without reason via booking_restrictions_v1 | pending O08 |
| `or_private.export_jobs` | Owner export jobs and temporary file | owner_id; filters; file (XLSX: customer names, plan, status, financial summary) | owner | owner only via claim_export_v1 (step-up); service writes | pending O08 |
| `or_private.processing_purposes` | Processing purpose catalog | none | system | service only (definer; used by may_contact_for) | pending O08 |
| `public.purpose_consents` | Consent decisions per purpose | profile_id; purpose; decision; notice_version_id; recorded_at | trainee / coach (profile) | no direct read; own decisions via my_consents_v1 | pending O08 |
| `or_private.contact_suppressions` | Marketing contact suppression | profile_id; channel | trainee / coach (profile) | service only (definer) | pending O08 |
| `public.notice_receipts` | Collection-notice acknowledgements | profile_id; content_version_id; collection_point | trainee | no direct read; written via acknowledge_notice_v1; read by triggers only | pending O08 |
| `public.privacy_requests` | Privacy rights requests (E04) | requester_id; details (free text, may contain personal data) | trainee / any user | requester (own, via RPC); owner via RPC queue | pending O08 |
| `or_private.legal_holds` | Legal holds blocking retention deletion | profile_id, reason | trainee | service only | until released |
| `or_private.retention_policies` | Approved retention rules per dataset (none approved) | — | system | service only | n/a |
| `or_private.retention_runs` | Retention run log (counts only) | — | system | service only | pending O08 |
| `or_private.medical_policies` | Reviewed medical certificate policy (none approved, O02/O04) | — | system | service only | n/a |
| `or_private.minor_policies` | Reviewed minors policy (none approved, O04) | — | system | service only | n/a |
| `or_private.guardian_consents` | Guardian consent record for an approved minor | guardian_name, guardian_relation (**SENSITIVE**: identifies a minor) | trainee (minor) | service only | pending O08 |
| `or_private.statutory_rules` | Reviewed statutory consumer rules (none approved, O02/O03) | — | system | service only | n/a |
| `or_private.pi_event_types` | Allowlisted UX event vocabulary (EOS registry subset) | — | system | service only | n/a |
| `or_private.pi_settings` | Product Intelligence switches and approvals (default off) | — | system | owner via RPC | n/a |
| `or_private.pi_events` | Optional local UX events (only with approval + user opt-in) | subject_id (pseudonymous local), coarse enums only; no free text | trainee / coach | service only | pending O08 |
| `or_private.pi_reports` | Aggregate k-suppressed reports for EOS (no identifiers, no money) | — | system | owner preview via RPC | pending O08 |
| `or_private.package_renewals` | Renewed three/six-month package windows | membership id, starts_on, months | trainee | service only (RLS enabled, all grants revoked; written by definer change_membership) | pending O08 |
| `or_private.personal_reservations` | Per-booking policy snapshot for individual bookings under a signed V2 policy | workout id, membership id, policy id | trainee | service only (RLS enabled, all grants revoked; written by definer trigger) | pending O08 |
| `or_private.late_changes` | Late-change receipts for personal reservations | workout id, scheduled_at, moved_to, recorded_at, returned_at | trainee | service only (RLS enabled, all grants revoked; written by definer RPC) | pending O08 |
| `public.landing_drafts` | LP03 landing page draft (single owner draft) | public business text and contact details intended for publication | owner | no direct read; owner via landing_admin_v1 / preview_landing_v1 | until replaced; history in versions |
| `public.landing_versions` | LP04 immutable published landing snapshots | published business text, owner-approved plan projection (price only when opted in); published_by (staff) | owner | no direct read; visitors read only the live snapshot via landing_page_v1 | append-only; pending O08 |
| `public.landing_state` | LP04 live version pointer and revision | changed_by (staff) | owner | no direct read; owner via landing_admin_v1 | singleton |
| `public.landing_leads` | LP05 public contact inquiries | name, phone or email, optional plan and message (CONTACT); source_hash = server HMAC of client address, no raw IP | visitor | owner only via landing_leads_v1; service role inserts via the /api/v1/leads route | pending O08 (lead retention policy) |

## Storage and files

| Object | Purpose | Personal / sensitive fields | Who can read | Retention |
|---|---|---|---|---|
| bucket `landing-media` (private, 5 MB, jpeg, png, webp) | LP03/LP06 owner-approved public landing photos; object `landing/<uuid>.<ext>` | photos of Or approved for publication (no trainee media) | owner insert/read/delete (not while live); visitors only via the server route after confirming the object is referenced by the live snapshot | pending O08 |
| bucket `or-progress-photos` (private, 10 MB, jpeg, png, webp, heic, heif) | Progress photos; object name = `private_media.id` | **SENSITIVE-HEALTH**: body images | trainee uploads only through a reservation (media_insert_reserved_object); read via private_media_download_v1 and a server-issued signed URL (owner trainee, or coach if shared); no direct SELECT policy | pending O08 |
| bucket `or-technique-videos` (private, 50 MB, mp4, quicktime, webm) | Technique videos; object name = `private_media.id` | personal video of trainee | same pattern; coach only if shared | pending O08 |
| bucket `or-medical-documents` (private, 12 MB, pdf, jpeg, png) | Medical clearance documents; object name = `private_media.id` | **SENSITIVE-HEALTH** | trainee only; never shared to coach | pending O08 |
| `or_private.export_jobs.file` | Temporary XLSX export (ZIP container) | customer names, plan, status, financial summary; excludes email, phone, health, media and chat | owner only, one-time download via claim_export_v1 (step-up); file set to null on claim, or on expiry (ready plus 10 minutes) by the next claim or purge_exports_v1; the job row remains | pending O08 |

## Kept on the trainee's device

Nothing here is sent anywhere. Removed at sign-out and when another trainee signs in on the device (`src/lib/device.ts`), except where noted.

| Key | Purpose | Personal / sensitive fields | Kept until |
|---|---|---|---|
| localStorage `or.workout.open` | Opens the running workout again without a connection | account id, exercises, sets, weights of the running and the previous workout | the workout is finished, the sign-in would have ended (8 hours), any sign-in screen is opened |
| localStorage `or.checkin.<account>.<check-in>` | Draft of a check-in | **SENSITIVE-HEALTH**: the answers typed so far | the check-in is sent |
| localStorage `or.workout.queue.<session>` | Sets that did not reach the server yet | random ids, weights, repetitions; no name or account | the server confirms them; also kept after sign-out, so that sets are not lost |
| cache `or-offline-*` (`public/workout-sw.js`) | The offline screen and its static files, the same for everyone | none | the next workout that is opened online replaces it |

## Public RPC contracts

| Function | Data category touched | Caller |
|---|---|---|
| `create_invitation_v1` | contact (invitee email digest) | coach |
| `accept_invitation_v1` | contact (verified email match) | trainee |
| `close_relationship_v1` | relationship | trainee or coach |
| `set_display_name_v1` | contact (display name) | any signed-in user |
| `mark_notification_read_v1` | system (notification) | trainee or coach |
| `my_capabilities_v1` | system (role flags) | any signed-in user |
| `grant_owner_v1` | system (owner grant) | service |
| `revoke_owner_v1` | system (owner grant) | service |
| `record_job_run_v1` | system (job heartbeat) | service |
| `published_content_v1` | none (published notices) | anon, trainee, coach |
| `set_purpose_consent_v1` | consent | any signed-in user |
| `my_consents_v1` | consent | any signed-in user |
| `acknowledge_notice_v1` | consent (collection notice) | trainee |
| `save_onboarding_v1` | contact, personal profile | trainee |
| `accept_terms_v1` | consent (terms) | trainee |
| `submit_health_v1` | health | trainee |
| `submit_medical_clearance_v1` | health | trainee |
| `health_status_v1` | health | trainee |
| `review_medical_clearance_v1` | health | service (operator review) |
| `start_membership_v1` | membership | coach |
| `start_membership_from_plan_v1` | membership, financial (price and term snapshot) | coach |
| `change_membership_v1` | membership | coach; trainee for cancellation request or withdrawal |
| `membership_summary_v1` | membership | trainee or coach |
| `record_progress_metrics_v1` | health (body measurements) | trainee |
| `record_progress_metrics_v2` | health (body measurements + free-text "general feeling" note) | trainee |
| `progress_period_summary_v1` | health (body measurements) | trainee or coach |
| `set_nutrition_preferences_v1` | health (nutrition target) | coach |
| `nutrition_settings_v1` | health (nutrition settings) | trainee or coach |
| `record_protein_v1` | health (protein intake) | trainee |
| `suggest_menu_v1` | health (weight-based menu) | trainee or coach |
| `reserve_private_media_v1` | health (progress photos, medical documents, technique videos) | trainee |
| `finalize_private_media_v1` | health (media) | trainee |
| `fail_private_media_upload_v1` | health (media) | trainee |
| `set_private_media_sharing_v1` | health (sharing with coach) | trainee |
| `request_private_media_deletion_v1` | health (media) | trainee |
| `private_media_download_v1` | health (media locator) | trainee; coach for shared items |
| `approve_private_media_deletion_v1` | health (media deletion approval) | service |
| `private_media_deletion_queue_v1` | health (media deletion queue) | service |
| `confirm_private_media_deletion_v1` | health (media deletion) | service |
| `save_exercise_v1` | training (catalog) | coach |
| `save_exercise_v2` | training (catalog: English name, key points, common mistakes) | coach |
| `save_exercise_v3` | training (catalog: optimistic revision-checked exercise updates) | coach |
| `set_exercise_archived_v1` | training (catalog) | coach |
| `set_exercise_alternative_v1` | training (catalog) | coach |
| `add_exercise_video_v1` | training (external video link) | coach |
| `approve_exercise_video_v1` | training (video review) | coach |
| `set_trainee_bonus_v1` | training (prescription) | coach |
| `set_trainee_bonus_v2` | training (prescription, revision-checked against the coach's observed activation) | coach |
| `publish_program_v1` | training (program) | coach |
| `clone_program_v1` | training (program) | coach |
| `assign_program_v1` | training (assignment) | coach |
| `end_program_assignment_v1` | training (assignment) | coach |
| `replace_program_assignment_v1` | training (assignment, newer version; returns planned workout names and times) | coach |
| `set_program_archived_v1` | training (program) | coach |
| `prior_exercise_performance_v2` | training (results of the previous workout, in repetitions or seconds) | trainee or coach |
| `or_private.exercise_history` | training (the sets of the last time and the most ever, per exercise of the trainee) | trainee or coach |
| `schedule_workout_v1` | training (schedule) | coach |
| `move_workout_v1` | training (schedule) | trainee or coach |
| `cancel_workout_v1` | training (schedule) | coach |
| `schedule_series_v1` | training (schedule, weekly booking) | coach |
| `move_series_v1` | training (schedule, weekly booking) | coach |
| `cancel_series_v1` | training (schedule, weekly booking) | coach |
| `trainee_cancel_workout_v1` | training (schedule) | trainee |
| `open_workout_v1` | training (session) | trainee |
| `sync_workout_v1` | training (set results: weight, reps) | trainee |
| `prior_exercise_performance_v1` | training (past results) | trainee or coach |
| `workout_progress_v1` | training (progress by exercise) | trainee or coach |
| `create_group_session_v1` | training (group schedule) | coach |
| `enroll_group_session_v1` | training (group enrolment) | coach |
| `remove_group_session_participant_v1` | training (group enrolment) | coach |
| `move_group_session_v1` | training (group schedule) | coach |
| `cancel_group_session_v1` | training (group schedule) | coach |
| `configure_checkin_v1` | health (check-in schedule) | coach |
| `configure_inactivity_v1` | training (inactivity rule) | coach |
| `submit_checkin_v1` | health (weight, pain, scores) | trainee |
| `report_pain_v1` | health (pain notes) | trainee |
| `send_chat_message_v1` | communication | trainee or coach |
| `coach_weekly_summary_v1` | training, membership tier | coach |
| `run_engagement_jobs` | health (check-in due and overdue), communication (notifications) | service |
| `run_membership_jobs` | membership, health (declaration expiry) | service |
| `create_plan_v1` | financial (catalog) | owner |
| `save_plan_draft_v1` | financial (price and terms) | owner |
| `publish_plan_version_v1` | financial (published price) | owner |
| `retire_plan_version_v1` | financial (price history) | owner |
| `list_plans_v1` | financial (prices) | owner; coach for published plans |
| `record_payment_v1` | financial | owner+step-up |
| `record_refund_v1` | financial | owner+step-up |
| `reverse_ledger_entry_v1` | financial | owner+step-up |
| `save_business_setting_draft_v1` | contact (business profile), booking | owner |
| `preview_business_setting_v1` | booking | owner |
| `publish_business_setting_v1` | contact (business profile), booking | owner |
| `or_private.open_privacy_requests` | operational (count only) | owner |
| `business_settings_v1` | contact (business profile), booking | owner; coach and trainee (current profile and booking only) |
| `restrict_bookings_v1` | booking (restriction, internal reason) | owner |
| `lift_booking_restriction_v1` | booking | owner |
| `booking_restrictions_v1` | booking | owner; trainee (own active scope) |
| `owner_customers_v1` | contact (names, email, phone), financial (balances), membership | owner |
| `owner_customers_count_v1` | operational (filtered customer count for export preview) | owner |
| `owner_customer_detail_v1` | contact, financial, training (recent sessions) | owner |
| `membership_dashboard_v1` | membership, contact (names) | owner |
| `business_report_v1` | membership, training (aggregates) | owner |
| `financial_report_v1` | financial | owner |
| `request_export_v1` | contact and financial (export scope) | owner+step-up |
| `claim_export_v1` | contact and financial (file download) | owner+step-up |
| `export_status_v1` | export status | owner |
| `export_payload_v1` | contact and financial (export source) | service |
| `complete_export_v1` | contact and financial (export file) | service |
| `fail_export_v1` | system (export failure code) | service |
| `purge_exports_v1` | system (export file purge) | service |
| `submit_privacy_request_v1` | privacy rights | any signed-in user (no consent/membership needed) |
| `my_privacy_requests_v1` | privacy rights | requester |
| `withdraw_privacy_request_v1` | privacy rights | requester |
| `privacy_request_queue_v1` | privacy rights, contact | owner |
| `decide_privacy_request_v1` | privacy rights | owner+step-up |
| `run_retention_v1` | retention | service |
| `membership_rights_v1` | membership, consumer rights | trainee / relationship coach / owner |
| `pi_controls_v1` | product intelligence controls | owner |
| `set_pi_controls_v1` | product intelligence controls | owner+step-up |
| `record_ux_event_v1` | UX telemetry (opt-in) | trainee / coach |
| `pi_preview_v1` | aggregate report preview | owner |
| `pi_build_report_v1` | aggregate report build | service |
| `pi_next_report_v1` | export queue | service |
| `pi_record_delivery_v1` | export receipt | service |
| `pi_confirm_claim_v1` | export queue (confirms a live claim is still sendable) | service |
| `pi_record_delivery_v2` | export receipt (claim-checked, allowlisted receiver codes) | service |
| `release_legal_hold_v1` | privacy rights, legal hold | owner+step-up |
| `record_guardian_consent_v1` | minors, guardian identity | relationship coach |
| `request_subject_export_v1` | all of the requester's own data incl. health answers (delivered only to the requester) | requester with approved access/export request |
| `pi_build_due_v1` | aggregate report build (scheduled) | service |
| `change_membership_to_plan_v1` | membership, price snapshot | relationship coach |
| `landing_admin_v1` | public content draft, lead count | owner |
| `save_landing_draft_v1` | public content draft | owner |
| `preview_landing_v1` | public content draft, plan projection | owner |
| `publish_landing_v1` | public content, approved plan projection | owner |
| `unpublish_landing_v1` | publication state | owner |
| `restore_landing_version_v1` | public content history | owner |
| `landing_leads_v1` | contact (lead name, phone/email, message) | owner |
| `set_lead_status_v1` | contact lead status | owner |
| `landing_page_v1` | published public content only | anyone (anon) |
| `submit_lead_v1` | contact (lead) | service role via server route only |
| `service_access_v1` | relationship origin, membership tier, onboarding completion (no health data) | trainee or coach of the relationship |

## Other flows

- **audit_events**: stores action names, actor_id, relationship_id, subject_id, timestamps, and details (jsonb, at most 2 KB, keys and counts only: for example kind, filter_keys, columns, row_count, outcome). No payload or free text.
- **notifications**: in-app only. No external dispatch appears in the migrations (verify). No body text. `kind` and `dedupe_key` reveal that an event happened, for example a pain report or a clearance requirement, and the dedupe keys contain record ids.
- **logs**: no log table is defined in the migrations. Errors use SQLSTATE codes and short fixed messages. `job_runs` stores outcome only. Export `failure_code` is limited to lower-case letters and underscores. Application logs outside the migrations: verify.
- **backups**: not defined in the migrations. backend.md requires encrypted, isolated backups that include Storage objects, verified against synthetic fixtures. No production backup is evidenced here (verify).
- **offline client cache**: not implemented. The frontend is pending. The only offline support in the migrations is server-side idempotency for workout sync and check-in submission (`or_private.workout_receipts`, `or_private.checkin_receipts`), not client storage.

### P1 review (2026-12-12)
- `auth.totp_factors` (13.12.2026): the owner's authenticator secret, stored only AES-256-GCM sealed with a key derived from `SESSION_SECRET` and bound to the account ID. Never returned after enrolment; deleted with the account (cascade) or by the operator `reset-factor` action.
- `auth.email_outbox` (13.12.2026): transactional authentication email queue (`idempotency_key`, `kind`, `recipient_email`, `user_id`, `token_id`, `subject`, `body_text`, delivery state/error codes without exposing tokens in logs). Retained for operational audit/retry; deleted with `user_id` cascade.
- `auth.passkeys` (25.12.2026): public key, credential ID, counter and transports of a device on which the person turned on quick sign-in. No fingerprint or face data: those stay on the device. Deleted when the person turns it off, or with the account (cascade). Purpose: sign-in.
- `auth.passkey_challenges` (25.12.2026): random one-use sign-in challenges with a short expiry; expired rows are deleted when the next one is made.
- `auth.email_changes` (13.12.2026): pending sign-in email changes (new address, SHA-256 digest of a single-use link, 30-minute expiry). Superseded and used rows are voided; the address takes effect only after confirmation from the new mailbox. Purpose: account security. Retention: purge with expired recovery records.
- `auth.registrations` (13.12.2026, self-registration): pending public sign-ups: normalized email, display name, scrypt password digest, SHA-256 digest of the single-use verification link (24 h), acknowledged privacy-notice version, coach id. Not readable by any client role; the server identity may read only id, email, name and delivery/expiry state. Grants nothing until verified. Purpose: account creation with proven mailbox ownership. Retention: unused rows deleted 7 days after expiry, completed rows after 30 days (opportunistically on each registration). Collected only while the registration gate is open (PUBLIC_REGISTRATION=on, email delivery configured, one owner, approved privacy notice).
- `public.coach_trainees.origin` (13.12.2026): `invitation` or `self_registration`. Determines service entitlement together with `public.memberships`; no new personal data.
- `public.notice_receipts` collection point `registration` (13.12.2026): the privacy-notice version a self-registered trainee acknowledged.
- `auth.users.password_expires_at` (13.12.2026): expiry of an operator-issued temporary password (72 h); cleared when the account sets its own password.
- Account-security emails (13.12.2026): password changed, authenticator removed, registration attempt on an existing address. Sent only to the account's own address through the configured provider; contain no access link except login/reset pages.
- `or_private.release_landing` (13.12.2026): operator-only publication of approved landing content; processes no personal data.
- `auth.or_credentials`, `auth.or_recovery`, `auth.or_throttle` are restricted to the identity role. Password digests, single-use recovery IDs and keyed attempt counters never go to the client. Expire recovery after 20 minutes, counters after 10 minutes. Purge expired records with the maintenance job.
- `public.declaration_details` contains private limitations and conditional notes, keyed to the signed declaration. Only the declaring trainee can read or insert the table. The trainee's own coach reads `details` through `or_private.client_declaration` once the declaration is shared. No analytics projection.
- `or_private.shared_declarations` (25.12.2026): which signed declarations are open to the coach, and since when. A row is added when the trainee signs a form that says Or reads the answers, or shares an earlier declaration from the account page. Deleted with the declaration (cascade).
- `or_private.certificates` (25.12.2026): **SENSITIVE-HEALTH**. A medical certificate the trainee attaches to a declaration with a "yes": the file (picture or PDF, up to 10 MB, five per declaration), its issue date and when it was added. Kept in the database, not in file storage, so each environment holds only its own. Read by the trainee and the trainee's own coach through `or_private.certificate_state` and `or_private.certificate_file`; removed by the trainee, or with the declaration (cascade). No owner, export or analytics projection. Retention pending O08.
- `or_private.amend_measurement` and `or_private.remove_measurement` (26.12.2026): the trainee corrects or deletes one day of `public.progress_metrics`. A deletion removes the row at once, for the coach too, and is refused while a legal hold is open. The audit records that it happened, never the values or the date. A check-in that was already sent keeps the numbers it was sent with.
- `or_private.set_measurement_side` (26.12.2026): changes the fixed arm or leg in `public.trainee_preferences`. No new data.
- Progress photos (26.12.2026): the trainee can add a photo to an earlier month and change `share_with_coach` after the upload. HEIC pictures are converted to JPEG in the browser; the original is not sent.
- `or_private.strength_months` and `or_private.strength_days` (1.1.2027): the heaviest weight per exercise, computed at reading time from the sets that are already saved. Nothing new is stored. Read by the trainee and the trainee's own coach.
- `public.trainee_preferences.hide_weight` (1.1.2027): the trainee's choice not to see the weight on their own progress page (`or_private.set_weight_hidden`). A yes or no only. The coach still sees the weight, and the schedule of measuring does not change. Kept and deleted with the rest of the row.
- An unfinished round of measuring is kept on the trainee's own device until it is saved, for the same day: which measures were skipped and a number that was typed and not saved yet. It is under the account, and removed when it is saved, at sign-out or when another account signs in.
- `public.trainee_preferences` stores walkthrough state, measurement sides and the choice to hide the weight for the relationship. Trainee write, related read. Onboarding priority, goals, success and exercise preferences and check-in answers follow existing relationship access. GCS receipts contain MIME, size, checksum and generation. Private media deletion retains the approval gate. No real collection before L24.

### Coach program preferences
- `or_private.training_drafts` holds coach-authored workout snapshots, revisions, classification and the approval timestamp and actor. Access is restricted to the originating coach via scoped functions. No trainee relationship is stored. Review retention with program history.
- `or_private.program_drafts` (27.12.2026) holds the unfinished program of one trainee so that it opens on every device of the coach: `or_private.read_program_draft`, `or_private.program_draft_list`, `or_private.save_program_draft`, `or_private.discard_program_draft` and `or_private.send_program_draft`. It is not part of a trainee's data export, like the programs themselves (review with O08). `or_private.set_program_reusable` keeps a program for other trainees; no personal data.
- `or_private.measurement_cadence` holds versioned reminder intervals with plan or relationship identifiers. Coach access is limited to owned schedules. The engagement worker uses these preferences when evaluating due reminders. Include relationship overrides in privacy review.
- `public.training_defaults` stores coach-only prescription defaults and the optional Deload interval.
- `public.template_tags` classifies the coach's own reusable programs. These tags describe templates and do not classify trainees.
- `public.deload_approvals` records the approving coach, time and immutable program version. Approval and publication commit together. Retain with the associated program subject to the existing retention review.

P05/P06 catalog corrections (Q08). `edit_exercise_v1`, `set_exercise_archived_v2`,
`approve_exercise_video_v2` and `set_exercise_alternative_v2` require the owning coach's live session.
The catalog revision and alternative applicability flag follow the exercise retention policy.
Legacy v1/v2 saves are create-only. Unversioned archive, review, muscle and alternative changes are revoked.

### Reminders to trainees (29.12.2026)
- `auth.email_outbox` kinds `reminder` and `workout_change`: a message about the trainee's own workouts, questionnaire or measurements that wait. The row is queued without a text. The text is written when it is sent and holds days, hours and links to the account only: no answers, weights, measurements, notes or names of other people. It is deleted with the account (cascade).
- `or_private.reminder_settings`: which reminders the coach sends, one row per coach. Coach read and write through `my_reminder_settings` and `save_reminders` (`save_reminder_settings` serves the previous version of the application).
- `or_private.trainee_reminders` (31.12.2026): how long before a workout one trainee is reminded, when the coach chose something else than for everyone. Times only. Coach read and write through the function of the same name, for a trainee of that coach. Deleted with the relationship.
- `auth.email_outbox` kind `move_request`: a message to the coach about trainees who moved a workout and wait for an answer. The text is written when it is sent and holds the trainee's name, the earlier and the new time and a link to the calendar. `or_private.move_mails` keeps which workout and time a message was about (service only, RLS enabled, no grants), and is deleted with the workout.
- `or_private.group_requests` (1.1.2027): a trainee's request, waiting-list entry or offered place for a group workout: who, which workout, the state and its times. A trainee reads only their own state and numbers of places (`my_group_sessions`), never who else signed up. The coach of the workout reads the list (`group_requests_of`). Changed by `group_sign_up`, `group_accept`, `group_leave` and `group_answer`, and by the job when an offer runs out. RLS enabled, no grants. Deleted with the workout or the relationship; retention pending O08.
- `auth.email_outbox` kind `group_notice`: a message to a trainee about an offered place, a request that was not approved or a cancelled workout, or to the coach about a request. The text is written when it is sent; the trainee's name is only in the message to the coach. `or_private.group_mails` keeps which request a message was about (service only, RLS enabled, no grants), and is deleted with the request or the message.
- `or_private.reminder_choices`: the trainee's own choice to stop reminders, and when it was made. Changed in the account page (`my_reminders`) or by the signed link in a message (`auth.set_reminders`), which changes this choice only and signs nobody in. Deleted with the account.
- `or_private.workout_changes`: a workout that the coach moved or cancelled, with the previous time, until the message about it is queued (five minutes after the last change). Not readable by application roles. Deleted with the workout or the relationship.
- `or_private.side_changes`: that something in a coach and trainee connection was saved, by which account and when, so that an open screen of the other side shows it at once. Never what was saved. Not readable by application roles. Kept about a day, and deleted with the relationship.
- `or_private.mail_items`: which workout, questionnaire or measurement a message was about, so that nothing is mentioned twice. Identifiers, times and kinds only. Not readable by application roles. Deleted with the message or the account.
- `or_private.measurement_rhythm`: versioned intervals (days, weeks or months) for weight, circumferences and photos, as the coach's default or for one trainee. Replaces new entries in `or_private.measurement_cadence`, whose rows still hold until a newer choice is saved.
- `public.checkin_schedules.any_plan` and `public.checkins.requested_at`: a weekly questionnaire chosen for one trainee outside PREMIUM, and the moment the coach sent a questionnaire by hand. No new personal data.

### Measurement worker position

`or_private.measurement_cursor` contains one internal scan position, a relationship UUID or null. It moves with the committed batch and resets at the end of a sweep. It contains no measurement values. It is unavailable to application roles and is excluded from user-facing analytics and exports.

### Customer administration

`or_private.membership_end_notes` links a cancellation receipt to the responsible owner and a limited business reason. Only the owner coaching the relationship may record the note through the cancellation transaction. No direct runtime table access, log output or analytics. Include these notes in restricted rights reviews, holds and the retention decision for contracts. No automated destruction is enabled. Contact corrections change the four existing onboarding contact fields under the owner's active relationship. They do not modify authentication, signatures, consent or health answers.
