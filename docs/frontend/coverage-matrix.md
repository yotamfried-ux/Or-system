# Requirement → route → RPC → test coverage (generated 2026-12-02)

IMPLEMENTED_E2E_TESTED requires a Playwright test asserting authoritative DB/RPC state; BACKEND_ONLY means no UI by design.

| Status | Count |
|---|---:|
| IMPLEMENTED_UNTESTED | 21 |
| NOT_IMPLEMENTED | 88 |
| IMPLEMENTED_E2E_TESTED | 4 |
| BLOCKED | 7 |

| ID | Requirement | Route(s) | RPC/contract | Slice | Status | Tests |
|---|---|---|---|---|---|---|
| R01 | RTL, both roles on every device | /, /app, /coach | — | foundation | IMPLEMENTED_UNTESTED | — |
| R02 | Onboarding identity fields | /onboarding | save_onboarding_v1 | trainee-onboarding | NOT_IMPLEMENTED | — |
| R03 | Onboarding motivation | /onboarding | save_onboarding_v1 | trainee-onboarding | NOT_IMPLEMENTED | — |
| R04 | Level/frequency/duration/location/equipment | /onboarding | save_onboarding_v1 | trainee-onboarding | NOT_IMPLEMENTED | — |
| R05 | Goals and exercise preferences | /onboarding | save_onboarding_v1 | trainee-onboarding | NOT_IMPLEMENTED | — |
| R06 | Health declaration, signature, 2y validity, clearance | /onboarding, /app/account/health, /coach/clients/[id] | submit_health_v1, submit_medical_clearance_v1, review_medical_clearance_v1, health_status_v1 | trainee-onboarding | NOT_IMPLEMENTED | — |
| R07 | Online membership terms (Basic/Premium) | /app/account, /coach/clients/[id] | membership_summary_v1, membership_rights_v1 | membership | NOT_IMPLEMENTED | — |
| R08 | Personal training terms | /app/account, /coach/clients/[id] | membership_summary_v1 | membership | NOT_IMPLEMENTED | — |
| R09 | Tier terms + disclaimer acceptance | /onboarding | accept_terms_v1 | trainee-onboarding | NOT_IMPLEMENTED | — |
| R10 | Classification, templates, every program as template | /coach/programs | publish_program_v1, clone_program_v1 | coach-programs | NOT_IMPLEMENTED | — |
| R11 | Sets/reps/rest required; RPE/RIR/notes optional | /coach/programs/[id] | publish_program_v1 | coach-programs | NOT_IMPLEMENTED | — |
| R12 | Regular/superset/drop/giant grouping | /coach/programs/[id], /app/workout/[id] | publish_program_v1 | coach-programs | IMPLEMENTED_UNTESTED | — |
| R13 | Exercise demo videos + review | /coach/programs?tab=exercises | add_exercise_video_v1, approve_exercise_video_v1 | coach-programs | NOT_IMPLEMENTED | — |
| R14 | Vertical list of the whole workout | /app/workout/[id] | open_workout_v1 | trainee-workout | IMPLEMENTED_E2E_TESTED | tests/e2e/trainee-workout.spec.ts |
| R15 | Per-set kg/reps, previous values, quick done | /app/workout/[id] | sync_workout_v1, prior_exercise_performance_v1 | trainee-workout | IMPLEMENTED_E2E_TESTED | tests/e2e/trainee-workout.spec.ts |
| R16 | Manual persistent rest timer | /app/workout/[id] | — | trainee-workout | IMPLEMENTED_E2E_TESTED | tests/e2e/trainee-workout.spec.ts |
| R17 | Alternative and bonus exercises | /app/workout/[id] | sync_workout_v1 (swap, bonus) | trainee-workout | IMPLEMENTED_UNTESTED | — |
| R18 | Body metrics, optional body fat | /app/progress, /coach/clients/[id] | record_progress_metrics_v1, progress_period_summary_v1 | trainee-progress | NOT_IMPLEMENTED | — |
| R19 | Monthly 3-angle photos and comparison | /app/progress/photos | reserve_private_media_v1, finalize_private_media_v1, private_media_download_v1 | trainee-progress | NOT_IMPLEMENTED | — |
| R20 | Optional menu generator with disclaimer | /app/progress/nutrition | suggest_menu_v1, nutrition_settings_v1 | trainee-progress | NOT_IMPLEMENTED | — |
| R21 | Protein target and tracking (Premium mandatory) | /app/progress/nutrition | record_protein_v1, set_nutrition_preferences_v1 | trainee-progress | NOT_IMPLEMENTED | — |
| R22 | Check-in cadence per tier/person | /coach/clients/[id], /coach/settings | configure_checkin_v1 | coach-clients | NOT_IMPLEMENTED | — |
| R23 | Check-in metrics vs previous | /app/checkin/[id] | submit_checkin_v1 | trainee-checkin | NOT_IMPLEMENTED | — |
| R24 | 1–5 scores; 1–2 raises alert | /app/checkin/[id], /coach | submit_checkin_v1 | trainee-checkin | NOT_IMPLEMENTED | — |
| R25 | Pain report with immediate alert, technique video | /app/workout/[id], /coach | report_pain_v1 | trainee-workout | IMPLEMENTED_UNTESTED | — |
| R26 | Two open check-in questions | /app/checkin/[id] | submit_checkin_v1 | trainee-checkin | NOT_IMPLEMENTED | — |
| R27 | Calendar view and moving workouts | /app/calendar, /coach/calendar | schedule_workout_v1, move_workout_v1, cancel_workout_v1, trainee_cancel_workout_v1 | calendar | NOT_IMPLEMENTED | — |
| R28 | Chat with exercise/workout mentions | /app/messages, /coach/messages | send_chat_message_v1 | messages | NOT_IMPLEMENTED | — |
| R29 | Coach weekly dashboard and alerts | /coach | notifications, coach_weekly_summary_v1, mark_notification_read_v1 | coach-today | IMPLEMENTED_UNTESTED | — |
| R30 | Membership start/end, balance, freezes | /coach/clients/[id] | start_membership_from_plan_v1, change_membership_v1, membership_summary_v1 | membership | NOT_IMPLEMENTED | — |
| N01 | Task-oriented premium UX, human status, no yellow medical | all | — | foundation | IMPLEMENTED_UNTESTED | — |
| N02 | Adherence: path, rest not failure, partial shown partial | /app, /app/workout/[id] | — | trainee-home | IMPLEMENTED_UNTESTED | — |
| N03 | Reuse First + skills | — | — | foundation | IMPLEMENTED_UNTESTED | — |
| N04 | Supabase/RLS, cross-access blocked | all | RLS | foundation | IMPLEMENTED_UNTESTED | — |
| N05 | Offline, duplicates, versions, recovery | /app/workout/[id] | sync_workout_v1 | trainee-workout | IMPLEMENTED_E2E_TESTED | tests/e2e/trainee-workout.spec.ts |
| N06 | Private ENV, inventory | — | — | foundation | IMPLEMENTED_UNTESTED | — |
| N07 | Privacy, accessibility, measurement, handover | all | — | qualification | NOT_IMPLEMENTED | — |
| N08 | Design approval before production | — | — | gate | BLOCKED | — |
| P01 | Product principle (V1 §7) | all | — | qualification | IMPLEMENTED_UNTESTED | — |
| P02 | Product principle (V1 §7) | all | — | qualification | IMPLEMENTED_UNTESTED | — |
| P03 | Product principle (V1 §7) | all | — | qualification | IMPLEMENTED_UNTESTED | — |
| P04 | Product principle (V1 §7) | all | — | qualification | IMPLEMENTED_UNTESTED | — |
| P05 | Product principle (V1 §7) | all | — | qualification | IMPLEMENTED_UNTESTED | — |
| P06 | Product principle (V1 §7) | all | — | qualification | IMPLEMENTED_UNTESTED | — |
| P07 | Product principle (V1 §7) | all | — | qualification | IMPLEMENTED_UNTESTED | — |
| P08 | Product principle (V1 §7) | all | — | qualification | IMPLEMENTED_UNTESTED | — |
| B01 | Owner settings hub | /coach/settings | business_settings_v1 | owner-settings | NOT_IMPLEMENTED | — |
| B02 | Booking policy enforcement | /coach/settings/hours, /coach/settings/moves, /coach/settings/closed | save/preview/publish_business_setting_v1 | owner-settings | NOT_IMPLEMENTED | — |
| B03 | Versioned policy editor | /coach/settings/hours, /coach/settings/moves, /coach/settings/closed | preview_business_setting_v1, publish_business_setting_v1 | owner-settings | NOT_IMPLEMENTED | — |
| B04 | Restrict/restore customer bookings | /coach/clients/[id] | restrict_bookings_v1, lift_booking_restriction_v1 | coach-clients | NOT_IMPLEMENTED | — |
| B05 | Plan catalog with immutable versions | /coach/settings/plans | create_plan_v1, save_plan_draft_v1, publish_plan_version_v1, retire_plan_version_v1 | owner-settings | NOT_IMPLEMENTED | — |
| B06 | Membership dashboard | /coach/reports | membership_dashboard_v1 | owner-reports | NOT_IMPLEMENTED | — |
| B07 | Business reports route | /coach/reports | business_report_v1 | owner-reports | NOT_IMPLEMENTED | — |
| B08 | Financial reports | /coach/reports?tab=finance | financial_report_v1 | owner-reports | NOT_IMPLEMENTED | — |
| B09 | Manual payment ledger with step-up | /coach/clients/[id]?tab=membership | record_payment_v1, record_refund_v1, reverse_ledger_entry_v1 | owner-reports | NOT_IMPLEMENTED | — |
| B10 | Owner dashboard separate from EOS research | /coach/reports | pi_preview_v1 | owner-reports | NOT_IMPLEMENTED | — |
| B11 | Owner customer management | /coach/clients | owner_customers_v1 | coach-clients | NOT_IMPLEMENTED | — |
| B12 | Customer business detail | /coach/clients/[id] | owner_customer_detail_v1 | coach-clients | NOT_IMPLEMENTED | — |
| B13 | Customer XLSX export | /coach/clients | POST /api/v1/exports | coach-clients | NOT_IMPLEMENTED | — |
| B14 | Financial XLSX export | /coach/reports | POST /api/v1/exports | owner-reports | NOT_IMPLEMENTED | — |
| B15 | Export state flow with step-up | /coach/clients, /coach/reports | /api/v1/exports/** | owner-reports | NOT_IMPLEMENTED | — |
| A01 | Event registry | /coach/settings/measurement | pi_controls_v1, set_pi_controls_v1, record_ux_event_v1 | owner-settings | NOT_IMPLEMENTED | — |
| A02 | Measurement choices | /app/account/privacy, /coach/settings/measurement | set_purpose_consent_v1, pi_controls_v1 | owner-settings | NOT_IMPLEMENTED | — |
| A03 | Local event ingestion | /coach/settings/measurement | pi_controls_v1, set_pi_controls_v1, record_ux_event_v1 | owner-settings | NOT_IMPLEMENTED | — |
| A04 | Source-of-truth metrics | /coach/settings/measurement | pi_controls_v1, set_pi_controls_v1, record_ux_event_v1 | owner-settings | NOT_IMPLEMENTED | — |
| A05 | UX/perf instrumentation | /coach/settings/measurement | pi_controls_v1, set_pi_controls_v1, record_ux_event_v1 | owner-settings | NOT_IMPLEMENTED | — |
| A06 | Aggregate jobs | /coach/settings/measurement | pi_controls_v1, set_pi_controls_v1, record_ux_event_v1 | owner-settings | NOT_IMPLEMENTED | — |
| A07 | EOS export (off until O17) | /coach/settings/measurement | pi_controls_v1, set_pi_controls_v1, record_ux_event_v1 | owner-settings | BLOCKED | — |
| A08 | Marketing CRM (needs approval) | /coach/settings/measurement | pi_controls_v1, set_pi_controls_v1, record_ux_event_v1 | owner-settings | BLOCKED | — |
| A09 | Owner report/handover | /coach/settings/measurement | pi_controls_v1, set_pi_controls_v1, record_ux_event_v1 | owner-settings | NOT_IMPLEMENTED | — |
| A10 | Human UX studies | /coach/settings/measurement | pi_controls_v1, set_pi_controls_v1, record_ux_event_v1 | owner-settings | BLOCKED | — |
| L01 | Business identity, consumer, tax | /privacy, /terms, /accessibility, /app/account/privacy | published_content_v1, my_consents_v1, submit_privacy_request_v1 | legal-privacy | NOT_IMPLEMENTED | — |
| L02 | Privacy notice §11 | /privacy, /terms, /accessibility, /app/account/privacy | published_content_v1, my_consents_v1, submit_privacy_request_v1 | legal-privacy | NOT_IMPLEMENTED | — |
| L03 | Amendment 13 classification | /privacy, /terms, /accessibility, /app/account/privacy | published_content_v1, my_consents_v1, submit_privacy_request_v1 | legal-privacy | NOT_IMPLEMENTED | — |
| L04 | Health/sensitive data | /privacy, /terms, /accessibility, /app/account/privacy | published_content_v1, my_consents_v1, submit_privacy_request_v1 | legal-privacy | NOT_IMPLEMENTED | — |
| L05 | Versions and consents | /privacy, /terms, /accessibility, /app/account/privacy | published_content_v1, my_consents_v1, submit_privacy_request_v1 | legal-privacy | NOT_IMPLEMENTED | — |
| L06 | Data subject rights | /privacy, /terms, /accessibility, /app/account/privacy | published_content_v1, my_consents_v1, submit_privacy_request_v1 | legal-privacy | NOT_IMPLEMENTED | — |
| L07 | Retention and deletion | /privacy, /terms, /accessibility, /app/account/privacy | published_content_v1, my_consents_v1, submit_privacy_request_v1 | legal-privacy | NOT_IMPLEMENTED | — |
| L08 | Processors and transfers | /privacy, /terms, /accessibility, /app/account/privacy | published_content_v1, my_consents_v1, submit_privacy_request_v1 | legal-privacy | NOT_IMPLEMENTED | — |
| L09 | Security regulations | /privacy, /terms, /accessibility, /app/account/privacy | published_content_v1, my_consents_v1, submit_privacy_request_v1 | legal-privacy | NOT_IMPLEMENTED | — |
| L10 | Security incidents | /privacy, /terms, /accessibility, /app/account/privacy | published_content_v1, my_consents_v1, submit_privacy_request_v1 | legal-privacy | NOT_IMPLEMENTED | — |
| L11 | Israeli accessibility | /privacy, /terms, /accessibility, /app/account/privacy | published_content_v1, my_consents_v1, submit_privacy_request_v1 | legal-privacy | NOT_IMPLEMENTED | — |
| L12 | Accessibility statement and service | /privacy, /terms, /accessibility, /app/account/privacy | published_content_v1, my_consents_v1, submit_privacy_request_v1 | legal-privacy | NOT_IMPLEMENTED | — |
| L13 | Consumer protection | /privacy, /terms, /accessibility, /app/account/privacy | published_content_v1, my_consents_v1, submit_privacy_request_v1 | legal-privacy | NOT_IMPLEMENTED | — |
| L14 | Terms, signature, contracting | /privacy, /terms, /accessibility, /app/account/privacy | published_content_v1, my_consents_v1, submit_privacy_request_v1 | legal-privacy | NOT_IMPLEMENTED | — |
| L15 | Medical fitness for sport | /privacy, /terms, /accessibility, /app/account/privacy | published_content_v1, my_consents_v1, submit_privacy_request_v1 | legal-privacy | NOT_IMPLEMENTED | — |
| L16 | Minors | /privacy, /terms, /accessibility, /app/account/privacy | published_content_v1, my_consents_v1, submit_privacy_request_v1 | legal-privacy | NOT_IMPLEMENTED | — |
| L17 | Nutrition professional limits | /privacy, /terms, /accessibility, /app/account/privacy | published_content_v1, my_consents_v1, submit_privacy_request_v1 | legal-privacy | NOT_IMPLEMENTED | — |
| L18 | Cookies and device privacy | /privacy, /terms, /accessibility, /app/account/privacy | published_content_v1, my_consents_v1, submit_privacy_request_v1 | legal-privacy | NOT_IMPLEMENTED | — |
| L19 | Marketing | /privacy, /terms, /accessibility, /app/account/privacy | published_content_v1, my_consents_v1, submit_privacy_request_v1 | legal-privacy | NOT_IMPLEMENTED | — |
| L20 | Copyright and AI | /privacy, /terms, /accessibility, /app/account/privacy | published_content_v1, my_consents_v1, submit_privacy_request_v1 | legal-privacy | NOT_IMPLEMENTED | — |
| L21 | Payments and tax | /privacy, /terms, /accessibility, /app/account/privacy | published_content_v1, my_consents_v1, submit_privacy_request_v1 | legal-privacy | NOT_IMPLEMENTED | — |
| L22 | Delivery and service | /privacy, /terms, /accessibility, /app/account/privacy | published_content_v1, my_consents_v1, submit_privacy_request_v1 | legal-privacy | NOT_IMPLEMENTED | — |
| L23 | Truthful marketing and safe use | /privacy, /terms, /accessibility, /app/account/privacy | published_content_v1, my_consents_v1, submit_privacy_request_v1 | legal-privacy | NOT_IMPLEMENTED | — |
| L24 | Release gate | /privacy, /terms, /accessibility, /app/account/privacy | published_content_v1, my_consents_v1, submit_privacy_request_v1 | legal-privacy | BLOCKED | — |
| LP01 | Public RTL landing, mobile-first | / | landing_page_v1 | landing | NOT_IMPLEMENTED | — |
| LP02 | Approved plan projection | / | landing_page_v1 | landing | NOT_IMPLEMENTED | — |
| LP03 | Owner landing editor under settings | /coach/settings/landing | landing_admin_v1, save_landing_draft_v1, preview_landing_v1 | landing | NOT_IMPLEMENTED | — |
| LP04 | Draft→publish/unpublish/restore | /coach/settings/landing | publish_landing_v1, unpublish_landing_v1, restore_landing_version_v1 | landing | NOT_IMPLEMENTED | — |
| LP05 | Inquiry without account + owner inbox | /, /coach/settings/landing/leads | POST /api/v1/leads, landing_leads_v1, set_lead_status_v1 | landing | NOT_IMPLEMENTED | — |
| LP06 | Legal/consent/content on public page | /privacy, /terms, /accessibility | published_content_v1 | landing | NOT_IMPLEMENTED | — |
| LP07 | SEO and sharing | /, /sitemap.xml, /robots.txt | landing_page_v1 | landing | NOT_IMPLEMENTED | — |
| LP08 | Isolated public projection, RLS/storage | /api/v1/landing/media/[name] | landing_page_v1 | landing | IMPLEMENTED_UNTESTED | — |
| SEC01 | Threat model | all | — | qualification | NOT_IMPLEMENTED | — |
| SEC02 | Static checks | all | — | qualification | NOT_IMPLEMENTED | — |
| SEC03 | Auth/session/MFA | all | — | qualification | NOT_IMPLEMENTED | — |
| SEC04 | RLS/object isolation | all | — | qualification | NOT_IMPLEMENTED | — |
| SEC05 | Input/output web attacks | all | — | qualification | NOT_IMPLEMENTED | — |
| SEC06 | Business-logic abuse | all | — | qualification | NOT_IMPLEMENTED | — |
| SEC07 | Privacy/export/telemetry boundaries | all | — | qualification | NOT_IMPLEMENTED | — |
| SEC08 | Infra/ops security | all | — | qualification | NOT_IMPLEMENTED | — |
| SEC09 | Independent adversarial campaign | all | — | qualification | BLOCKED | — |
| SEC10 | Release decision | all | — | qualification | BLOCKED | — |
| SUX01 | Six coach destinations + settings | /coach/** | — | qualification | IMPLEMENTED_UNTESTED | — |
| SUX02 | Common tasks in 1–2 transitions | /coach/** | — | qualification | NOT_IMPLEMENTED | — |
| SUX03 | Canonical profile/list, context kept | /coach/** | — | qualification | NOT_IMPLEMENTED | — |
| SUX04 | Local search/filter/export states | /coach/** | — | qualification | NOT_IMPLEMENTED | — |
| SUX05 | Prioritized deduped queue | /coach/** | — | coach-today | IMPLEMENTED_UNTESTED | — |
| SUX06 | Progressive disclosure, a11y, widths | /coach/** | — | qualification | NOT_IMPLEMENTED | — |
| SUX07 | Route justification | /coach/** | — | qualification | NOT_IMPLEMENTED | — |
