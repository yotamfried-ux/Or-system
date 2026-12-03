# Figma screens to backend action map (V4 review candidate)

> **DRAFT — NOT REVIEWED.** Partial output of an agent run that was cut off by a usage limit. Screen codes predate the 2026-12-01 Wellness Fusion redesign. Verify every row against `docs/architecture/backend-requirements-map.md` and the migrations before relying on it.

Generated from figma-handoff-manifest.json and workspace-v4-manifest.json; design is a review candidate, not approved (no frontend authorization). Contract names verified against migrations.

Scope and method:
- Screen ids are the `code` values of the 198 entries in the `screens` array of figma-handoff-manifest.json. Each id appears once in exactly one table.
- workspace-v4-manifest.json stores `primaryDestinations` (6), `secondarySettings` (1) and `newFrames` (53) as counts only. Destination names below are inferred from the navigation keys in its `frames` array (home, customers, programs, calendar, messages, reports; settings as secondary). Trainee screens are grouped under Other because the manifest states the trainee canvas was not redesigned in this pass.
- RPC names come from the `create function public.*` grep over supabase/migrations. HTTP routes come from `find src/app/api -name route.ts`. Route paths are shown as file-derived paths.
- Role is the caller named in the backend map or contract doc. Items marked as unconfirmed need a decision.

## Home

| Screen id | Screen / action (short) | Backend contract(s) | Role | Notes |
|---|---|---|---|---|
| C01 | Coach home, morning summary | `coach_weekly_summary_v1` | coach | Today's schedule via calendar_workouts read |
| CM01 | Coach home (mobile) | `coach_weekly_summary_v1` | coach |  |
| AD02 | Coach home (tablet) | `coach_weekly_summary_v1` | coach | Adaptive coach home |
| CM04 | Full coach navigation (mobile) | none (presentation) | coach | Navigation map |
| C25 | Alert queue | `mark_notification_read_v1` | coach | Reads notifications table |
| CM17 | Alert queue (mobile) | `mark_notification_read_v1` | coach |  |

## Customers

| Screen id | Screen / action (short) | Backend contract(s) | Role | Notes |
|---|---|---|---|---|
| C02 | My trainees list | `membership_summary_v1` | coach | Roster via coach_trainees read; no roster RPC |
| C03 | Trainee detail overview | `coach_weekly_summary_v1`<br>`workout_progress_v1` | coach | Coach view excludes health data |
| C07 | Follow-up questionnaires list | `configure_checkin_v1`<br>`coach_weekly_summary_v1` | coach |  |
| C10 | Memberships and subscriptions | `membership_summary_v1`<br>`start_membership_v1`<br>`change_membership_v1` | coach |  |
| CM02 | My trainees (mobile) | `membership_summary_v1` | coach |  |
| C12 | Invite trainee | `create_invitation_v1` | coach | Token delivered out of band; never logged |
| C13 | Edit trainee profile | GAP: coach edit of trainee profile fields (no RPC) | coach |  |
| C14 | Pain report review (Noa) | `report_pain_v1` | trainee writes, coach reads | Coach view from pain_reports read |
| C18 | Follow-up questionnaire review (Noa) | `coach_weekly_summary_v1`<br>`submit_checkin_v1` | coach | Submit is trainee side |
| C19 | Set up follow-up questionnaire | `configure_checkin_v1`<br>`configure_inactivity_v1` | coach |  |
| C21 | Membership management (Noa) | `membership_summary_v1`<br>`change_membership_v1` | coach |  |
| C22 | Medical document review | `review_medical_clearance_v1`<br>`/api/v1/media/[mediaId]/download` | coach | Reviewed clearance needs finalized file; no answer text by default |
| C23 | Set protein target | `set_nutrition_preferences_v1` | trainee / coach (unconfirmed) | Confirm which role may set targets |
| CM05 | Pain report (Noa, mobile) | `report_pain_v1` | trainee writes, coach reads |  |
| CM06 | Trainee profile (mobile) | `membership_summary_v1` | coach | No health data |
| CM07 | Invite trainee (mobile) | `create_invitation_v1` | coach |  |
| CM08 | Follow-up questionnaire (mobile) | `coach_weekly_summary_v1` | coach |  |
| CM12 | Memberships and subscriptions (mobile) | `membership_summary_v1`<br>`change_membership_v1` | coach |  |
| CM16 | Medical document review (mobile) | `review_medical_clearance_v1`<br>`/api/v1/media/[mediaId]/download` | coach |  |
| CM18 | Measurement and data sharing | `progress_period_summary_v1`<br>`set_private_media_sharing_v1` | coach / trainee |  |
| KC12 | Invite trainee | `create_invitation_v1` | coach | Width variant of C12 |
| KC02 | My trainees list | `membership_summary_v1` | coach | Width variant of C02 |
| C37 | Search and filter customers | `owner_customers_v1` | owner |  |
| C39 | Manage customers | `owner_customers_v1` | owner |  |
| C40 | Customer detail (Noa) | `owner_customer_detail_v1` | owner | No health data or free text |
| C47 | No customers match filter | `owner_customers_v1` | owner |  |
| C48 | Filter and sort customers | `owner_customers_v1` | owner | Page max 100 |
| CM30 | Manage customers (mobile) | `owner_customers_v1` | owner |  |
| CM31 | Customer detail (mobile) | `owner_customer_detail_v1` | owner |  |
| CM38 | No customers match filter (mobile) | `owner_customers_v1` | owner |  |
| CM39 | Filter and sort customers (mobile) | `owner_customers_v1` | owner |  |
| K39 | Manage customers | `owner_customers_v1` | owner | Width variant of C39 |
| K40 | Customer detail (Noa) | `owner_customer_detail_v1` | owner | Width variant of C40 |
| K47 | No customers match filter | `owner_customers_v1` | owner | Width variant of C47 |
| K48 | Filter and sort customers | `owner_customers_v1` | owner | Width variant of C48 |

## Programs

| Screen id | Screen / action (short) | Backend contract(s) | Role | Notes |
|---|---|---|---|---|
| C04 | Training programs list | `clone_program_v1`<br>`assign_program_v1` | coach | List read from programs table |
| C05 | Build training program | `publish_program_v1`<br>GAP: program draft save (no draft RPC) | coach | Publish is versioned via p_expected_version |
| C06 | Exercise library | `save_exercise_v1`<br>`set_exercise_archived_v1` | coach |  |
| C15 | Edit exercise in program | `publish_program_v1` | coach | Creates new program version |
| C16 | Assign program to trainee | `assign_program_v1` | coach |  |
| C17 | Edit exercise in library | `save_exercise_v1` | coach |  |
| CM10 | Training programs (mobile) | `clone_program_v1`<br>`assign_program_v1` | coach |  |
| CM11 | Edit program (mobile) | `publish_program_v1` | coach |  |
| CM14 | Exercise library (mobile) | `save_exercise_v1`<br>`set_exercise_archived_v1` | coach |  |
| C38 | Exercise search | GAP: exercise search (no search RPC; table read only) | coach |  |

## Calendar

| Screen id | Screen / action (short) | Backend contract(s) | Role | Notes |
|---|---|---|---|---|
| C08 | Coach calendar | `schedule_workout_v1`<br>`move_workout_v1`<br>`cancel_workout_v1`<br>`create_group_session_v1`<br>`move_group_session_v1`<br>`cancel_group_session_v1` | coach | Group changes need expected revision |
| CM03 | Day panel | none (table read: calendar_workouts) | coach |  |
| C20 | Plan training in calendar | `schedule_workout_v1`<br>`create_group_session_v1` | coach |  |
| CM13 | Change session date (mobile) | `move_workout_v1`<br>`move_group_session_v1` | coach |  |
| KC08 | Coach calendar | `schedule_workout_v1`<br>`move_workout_v1`<br>`cancel_workout_v1`<br>`create_group_session_v1`<br>`move_group_session_v1`<br>`cancel_group_session_v1` | coach | Width variant of C08 |

## Messages

| Screen id | Screen / action (short) | Backend contract(s) | Role | Notes |
|---|---|---|---|---|
| C09 | Messages inbox | `send_chat_message_v1` | coach | Reads chat_messages |
| CM09 | Messages (mobile) | `send_chat_message_v1` | coach |  |
| C26 | Message sent confirmation | `send_chat_message_v1` | coach |  |

## Reports

| Screen id | Screen / action (short) | Backend contract(s) | Role | Notes |
|---|---|---|---|---|
| C31 | Business reports | `business_report_v1` | owner | Period max 366 days |
| CM23 | Business reports (mobile) | `business_report_v1` | owner |  |
| C32 | Payments and clearing prep | `record_payment_v1`<br>`financial_report_v1` | owner | Step-up aal2; provider/tax docs BLOCKED (O14) |
| CM24 | Payments and clearing prep (mobile) | `record_payment_v1`<br>`financial_report_v1` | owner |  |
| C35 | Packages ending soon | `membership_dashboard_v1` | owner |  |
| CM27 | Packages ending soon (mobile) | `membership_dashboard_v1` | owner |  |
| C36 | Record external payment | `record_payment_v1`<br>`record_refund_v1` | owner | Step-up aal2; duplicate receipt rejected |
| CM28 | Record external payment (mobile) | `record_payment_v1` | owner |  |
| C41 | Financial reports | `financial_report_v1` | owner |  |
| C42 | Export customers to Excel | `/api/v1/exports` | owner | Step-up; allowlisted columns |
| C43 | Export financial to Excel | `/api/v1/exports` | owner | Step-up; allowlisted sheets |
| C44 | Customer report ready (example) | `/api/v1/exports/[jobId]/download` | owner | One-use token, 10-min TTL |
| C45 | Financial report ready (example) | `/api/v1/exports/[jobId]/download` | owner | One-use token, 10-min TTL |
| C46 | Could not prepare file | `/api/v1/exports/[jobId]` | owner | State failed |
| CM32 | Financial reports (mobile) | `financial_report_v1` | owner |  |
| CM33 | Export customers (mobile) | `/api/v1/exports` | owner |  |
| CM34 | Export financial (mobile) | `/api/v1/exports` | owner |  |
| CM35 | Customer report ready (example) | `/api/v1/exports/[jobId]/download` | owner |  |
| CM36 | Financial report ready (example) | `/api/v1/exports/[jobId]/download` | owner |  |
| CM37 | Could not prepare file (mobile) | `/api/v1/exports/[jobId]` | owner |  |
| K41 | Financial reports | `financial_report_v1` | owner | Width variant of C41 |
| K42 | Export customers to Excel | `/api/v1/exports` | owner | Width variant of C42 |
| K43 | Export financial to Excel | `/api/v1/exports` | owner | Width variant of C43 |
| K44 | Customer report ready (example) | `/api/v1/exports/[jobId]/download` | owner | Width variant of C44 |
| K45 | Financial report ready (example) | `/api/v1/exports/[jobId]/download` | owner | Width variant of C45 |
| K46 | Could not prepare file | `/api/v1/exports/[jobId]` | owner | Width variant of C46 |
| C49 | Excel download (example) | `/api/v1/exports/[jobId]/download` | owner |  |
| C50 | Excel download (example) | `/api/v1/exports/[jobId]/download` | owner |  |
| CM40 | Excel download (example, mobile) | `/api/v1/exports/[jobId]/download` | owner |  |
| CM41 | Excel download (example, mobile) | `/api/v1/exports/[jobId]/download` | owner |  |
| K49 | Excel download (example) | `/api/v1/exports/[jobId]/download` | owner | Width variant of C49 |
| K50 | Excel download (example) | `/api/v1/exports/[jobId]/download` | owner | Width variant of C50 |

## Settings (secondary)

| Screen id | Screen / action (short) | Backend contract(s) | Role | Notes |
|---|---|---|---|---|
| C11 | Settings | `my_capabilities_v1`<br>`set_display_name_v1` | coach |  |
| C24 | Privacy and service requests queue | `privacy_request_queue_v1`<br>`decide_privacy_request_v1`<br>`release_legal_hold_v1` | owner | Decisions need step-up |
| CM15 | Account and privacy (coach) | `my_consents_v1`<br>`set_display_name_v1` | coach |  |
| C27 | General training and cancellation rules | `business_settings_v1`<br>`save_business_setting_draft_v1`<br>`publish_business_setting_v1` | owner | Hard-coded 24h/10/14 examples still active (decision needed) |
| CM19 | General rules and cancellation (mobile) | `business_settings_v1` | owner |  |
| C28 | Limit client bookings | `restrict_bookings_v1`<br>`booking_restrictions_v1` | owner |  |
| CM20 | Limit client bookings (mobile) | `restrict_bookings_v1` | owner |  |
| C29 | Packages and prices | `list_plans_v1`<br>`create_plan_v1`<br>`save_plan_draft_v1`<br>`publish_plan_version_v1`<br>`retire_plan_version_v1` | owner | Published prices immutable |
| CM21 | Packages and prices (mobile) | `list_plans_v1`<br>`publish_plan_version_v1` | owner |  |
| C30 | Hours and availability | `business_settings_v1`<br>`save_business_setting_draft_v1`<br>`publish_business_setting_v1` | owner |  |
| CM22 | Hours and availability (mobile) | `business_settings_v1`<br>`save_business_setting_draft_v1` | owner |  |
| C33 | Settings change review | `preview_business_setting_v1` | owner |  |
| CM25 | Settings change review (mobile) | `preview_business_setting_v1` | owner |  |
| C34 | Confirm booking limit | `restrict_bookings_v1`<br>`lift_booking_restriction_v1` | owner |  |
| CM26 | Confirm booking limit (mobile) | `restrict_bookings_v1`<br>`lift_booking_restriction_v1` | owner |  |
| CM29 | Business settings (mobile) | `business_settings_v1` | owner |  |
| KCM04 | Business settings (mobile) | `business_settings_v1` | owner | Width variant of CM29 |

## Other

| Screen id | Screen / action (short) | Backend contract(s) | Role | Notes |
|---|---|---|---|---|
| M01 | Trainee home | `workout_progress_v1` | trainee | Today's workout from calendar_workouts read |
| M02 | Full-body workout execution | `open_workout_v1`<br>`sync_workout_v1`<br>`prior_exercise_performance_v1` | trainee |  |
| M03 | Swap exercise | `sync_workout_v1` | trainee | Swap command; alternatives from exercise_alternatives read |
| M04 | Welcome / intro (onboarding) | `save_onboarding_v1` | trainee |  |
| M05 | Goals and habits (onboarding) | `save_onboarding_v1` | trainee |  |
| M06 | Health and terms | `accept_terms_v1`<br>`submit_health_v1` | trainee |  |
| M07 | My progress | `progress_period_summary_v1` | trainee |  |
| M08 | Progress photos | `reserve_private_media_v1`<br>`finalize_private_media_v1`<br>`fail_private_media_upload_v1` | trainee |  |
| M09 | Nutrition and protein | `nutrition_settings_v1`<br>`record_protein_v1` | trainee |  |
| M10 | Weekly check-in | `submit_checkin_v1` | trainee |  |
| M11 | My calendar | `trainee_cancel_workout_v1` | trainee | Cancel window enforced |
| M12 | Messages with coach | `send_chat_message_v1`<br>`mark_notification_read_v1` | trainee |  |
| M13 | My track (membership) | `membership_summary_v1`<br>`membership_rights_v1` | trainee |  |
| M14 | Sign in | none (Supabase Auth SDK) | anon |  |
| M15 | Workout saved on device | `sync_workout_v1` | trainee | Local queue; replay with receipts |
| M16 | Well done (completion) | `sync_workout_v1` | trainee |  |
| M17 | Workout partly saved | `sync_workout_v1` | trainee | Partial outcome |
| M18 | Usage preferences | `set_purpose_consent_v1`<br>`my_consents_v1` | trainee |  |
| AD01 | Trainee home (desktop) | `workout_progress_v1` | trainee |  |
| AD03 | Trainee home (tablet) | `workout_progress_v1` | trainee |  |
| AD04 | Trainee home (320px) | `workout_progress_v1` | trainee |  |
| S01 | System states | none (presentation) | none | Maps to error codes in api-contracts |
| M19 | More | none (presentation) | trainee |  |
| M20 | Health declaration | `submit_health_v1` | trainee |  |
| M21 | Medical approval upload | `finalize_private_media_v1`<br>`submit_medical_clearance_v1` | trainee |  |
| M22 | Medical document received | `submit_medical_clearance_v1` | trainee |  |
| M23 | Join track | `accept_invitation_v1`<br>`start_membership_v1` | trainee |  |
| M24 | Welcome to track | none (presentation) | trainee |  |
| M25 | Add measurement | `record_progress_metrics_v1` | trainee |  |
| M26 | Measurement saved | `record_progress_metrics_v1` | trainee |  |
| M27 | Upload progress photos | `reserve_private_media_v1`<br>`finalize_private_media_v1` | trainee |  |
| M28 | Compare photos | `/api/v1/media/[mediaId]/download` | trainee | Signed link, 60 s |
| M29 | Meal suggestion | `suggest_menu_v1` | trainee |  |
| M30 | Change training day | `move_workout_v1` | trainee |  |
| M31 | Date updated | `move_workout_v1` | trainee |  |
| M32 | Mention a workout or exercise | `send_chat_message_v1` | trainee | Mention checked at write time |
| M33 | Questionnaire received | `submit_checkin_v1` | trainee |  |
| M34 | Request track change | `change_membership_v1` | trainee |  |
| M35 | Track change request received | `change_membership_v1` | trainee |  |
| M36 | Privacy and rights | `my_consents_v1`<br>`my_privacy_requests_v1` | trainee |  |
| M37 | Request about my data | `submit_privacy_request_v1` | trainee |  |
| M38 | Privacy request received | `submit_privacy_request_v1`<br>`my_privacy_requests_v1`<br>`/api/v1/privacy-requests/[requestId]/export` | trainee | Subject file only to requester |
| M39 | Privacy preferences | `set_purpose_consent_v1` | trainee |  |
| M40 | Squat demo | none (table read: exercise_videos, approved only) | trainee |  |
| M41 | Account recovery | none (Supabase Auth SDK) | anon |  |
| M42 | Check your email | none (Supabase Auth SDK) | anon |  |
| M43 | Workout completed | `sync_workout_v1` | trainee |  |
| M44 | Eligibility and guardian consent | `record_guardian_consent_v1`<br>`membership_rights_v1` | trainee | Minors blocked without policy |
| M45 | Could not save | `sync_workout_v1` | trainee | Retry same operation_id |
| M46 | Message sent | `send_chat_message_v1` | trainee |  |
| M47 | Training per program | `open_workout_v1`<br>`workout_progress_v1` | trainee |  |
| M48 | Save and sync check | `sync_workout_v1` | trainee |  |
| P01 | Privacy policy (public) | `published_content_v1` | anon |  |
| P02 | Terms of service (public) | `published_content_v1` | anon |  |
| P03 | Cookies and storage (public) | `published_content_v1` | anon |  |
| P04 | Accessibility statement (public) | `published_content_v1` | anon |  |
| P05 | Help and contact | GAP: help/contact submission (no RPC) | anon |  |
| P06 | Help request received | GAP: help/contact submission (no RPC) | anon |  |
| M49 | Rest timer | none (presentation) | trainee | Uses workout rest_seconds |
| M50 | Confirm finish | `sync_workout_v1` | trainee | Finish command |
| M51 | Questionnaire error | `submit_checkin_v1` | trainee |  |
| M52 | Protein (Basic) | `record_protein_v1` | trainee |  |
| M53 | Partial workout saved | `sync_workout_v1` | trainee |  |
| M54 | Coach sign in | none (Supabase Auth SDK) | anon |  |
| M55 | Equipment and preferences | GAP: equipment preferences (no RPC) | trainee |  |
| M56 | Add technique video | `add_exercise_video_v1` | trainee | Visible to trainees only after review |
| M57 | Protein saved report | `record_protein_v1` | trainee |  |
| DM47 | Training per program | `open_workout_v1`<br>`workout_progress_v1` | trainee | Width variant of M47 |
| DM07 | My progress | `progress_period_summary_v1` | trainee | Width variant of M07 |
| DM11 | My calendar | `trainee_cancel_workout_v1` | trainee | Width variant of M11 |
| DM12 | Messages with coach | `send_chat_message_v1`<br>`mark_notification_read_v1` | trainee | Width variant of M12 |
| DM18 | Usage preferences | `set_purpose_consent_v1`<br>`my_consents_v1` | trainee | Width variant of M18 |
| DM02 | Full-body workout execution | `open_workout_v1`<br>`sync_workout_v1`<br>`prior_exercise_performance_v1` | trainee | Width variant of M02 |
| DM10 | Weekly check-in | `submit_checkin_v1` | trainee | Width variant of M10 |
| TM02 | Full-body workout execution | `open_workout_v1`<br>`sync_workout_v1`<br>`prior_exercise_performance_v1` | trainee | Width variant of M02 |
| TM10 | Weekly check-in | `submit_checkin_v1` | trainee | Width variant of M10 |
| TM19 | More | none (presentation) | trainee | Width variant of M19 |
| TM07 | My progress | `progress_period_summary_v1` | trainee | Width variant of M07 |
| TM47 | Training per program | `open_workout_v1`<br>`workout_progress_v1` | trainee | Width variant of M47 |
| TM11 | My calendar | `trainee_cancel_workout_v1` | trainee | Width variant of M11 |
| TM12 | Messages with coach | `send_chat_message_v1`<br>`mark_notification_read_v1` | trainee | Width variant of M12 |
| TM18 | Usage preferences | `set_purpose_consent_v1`<br>`my_consents_v1` | trainee | Width variant of M18 |
| NM10 | Weekly check-in | `submit_checkin_v1` | trainee | Width variant of M10 |
| NM19 | More | none (presentation) | trainee | Width variant of M19 |
| NM07 | My progress | `progress_period_summary_v1` | trainee | Width variant of M07 |
| NM47 | Training per program | `open_workout_v1`<br>`workout_progress_v1` | trainee | Width variant of M47 |
| NM02 | Full-body workout execution | `open_workout_v1`<br>`sync_workout_v1`<br>`prior_exercise_performance_v1` | trainee | Width variant of M02 |
| NM11 | My calendar | `trainee_cancel_workout_v1` | trainee | Width variant of M11 |
| NM12 | Messages with coach | `send_chat_message_v1`<br>`mark_notification_read_v1` | trainee | Width variant of M12 |
| NM18 | Usage preferences | `set_purpose_consent_v1`<br>`my_consents_v1` | trainee | Width variant of M18 |

## Gaps

6 GAP rows across 6 screens.

| Screen id | Screen / action (short) | Gap |
|---|---|---|
| C05 | Build training program | program draft save (no draft RPC) |
| C13 | Edit trainee profile | coach edit of trainee profile fields (no RPC) |
| P05 | Help and contact | help/contact submission (no RPC) |
| P06 | Help request received | help/contact submission (no RPC) |
| M55 | Equipment and preferences | equipment preferences (no RPC) |
| C38 | Exercise search | exercise search (no search RPC; table read only) |

## Contracts not referenced by any screen

40 of 115 RPC names from the migration grep are not mapped to a screen:

`acknowledge_notice_v1`, `approve_exercise_video_v1`, `approve_private_media_deletion_v1`, `change_membership_to_plan_v1`, `claim_export_v1`, `close_relationship_v1`, `complete_export_v1`, `confirm_private_media_deletion_v1`, `end_program_assignment_v1`, `enroll_group_session_v1`, `export_payload_v1`, `export_status_v1`, `fail_export_v1`, `grant_owner_v1`, `health_status_v1`, `pi_build_due_v1`, `pi_build_report_v1`, `pi_controls_v1`, `pi_next_report_v1`, `pi_preview_v1`, `pi_record_delivery_v1`, `private_media_deletion_queue_v1`, `private_media_download_v1`, `purge_exports_v1`, `record_job_run_v1`, `record_ux_event_v1`, `remove_group_session_participant_v1`, `request_export_v1`, `request_private_media_deletion_v1`, `request_subject_export_v1`, `reverse_ledger_entry_v1`, `revoke_owner_v1`, `run_engagement_jobs`, `run_membership_jobs`, `run_retention_v1`, `set_exercise_alternative_v1`, `set_pi_controls_v1`, `set_trainee_bonus_v1`, `start_membership_from_plan_v1`, `withdraw_privacy_request_v1`

HTTP routes present in src/app/api but not mapped to a screen: `/api/v1/health` (liveness only), and `/api/internal/jobs` (server bearer job runner; not a /api/v1 route and not a screen action).
