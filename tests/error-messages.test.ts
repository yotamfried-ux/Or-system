import {readdirSync,readFileSync} from "node:fs";
import {expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
import {toActionError} from "../src/lib/rpc";
import {cleanPhone,validPhone} from "../src/lib/phone";

// A reason the database gives and nobody translated reaches people as "the action was not completed", with no hint
// of what to correct. A new reason belongs in src/lib/rpc.ts. Only what no screen can cause belongs here.
const technical=new Set(`
  already_activated append_only assignment_id_conflict calendar_id_conflict clearance_request_conflict
  coach_account_required coach_not_found coach_required conflict_of_interest consent_request_conflict
  consent_signature_conflict customer_unavailable exercise_forbidden export_disabled export_not_approved
  export_request_conflict export_requires_partition group_calendar_requires_group_command
  group_enrollment_request_id_required group_session_id_conflict idempotency_conflict invalid_archive_state
  invalid_clock invalid_consent_purpose invalid_decision invalid_deletion_approval invalid_digest
  invalid_email_limit invalid_event_property invalid_export_file invalid_filter invalid_guardian_consent
  invalid_hash invalid_health_content invalid_job_batch_size invalid_landing_request invalid_lead_plan
  invalid_lead_status invalid_ledger_kind invalid_measurement_period invalid_media_reservation
  invalid_medical_decision invalid_membership_policy invalid_notice_content invalid_offset
  invalid_onboarding_options invalid_page invalid_program_revision invalid_progress_range
  invalid_replacement_enrollment invalid_scope invalid_terms_content invalid_transition invalid_video_review
  invalid_workout_bonus_command invalid_workout_command invalid_workout_command_id invalid_workout_command_type
  invalid_workout_outcome invalid_workout_set_command invalid_workout_swap_command landing_request_conflict
  ledger_immutable measurement_not_approved media_deletion_unavailable media_object_still_present
  media_reservation_closed media_reservation_conflict membership_mismatch membership_request_conflict
  notification_unavailable overlapping_window plan_request_conflict privacy_request_conflict profile_unavailable
  program_id_conflict published_content_immutable published_landing_immutable published_program_is_immutable
  published_setting_immutable report_requires_pagination request_conflict research_window_changed
  reservation_required restriction_request_conflict setting_unavailable trainee_profile_required unknown_event
  unknown_retention_dataset video_id_conflict window_not_closed workout_operation_limit
`.trim().split(/\s+/));

const read=(dir:string):string=>readdirSync(dir,{withFileTypes:true}).map(e=>
  e.isDirectory()?read(dir+"/"+e.name):/\.(ts|tsx|mjs)$/.test(e.name)&&e.name!=="database.ts"?readFileSync(dir+"/"+e.name,"utf8"):"").join("\n");

it("translates every reason a person can meet",()=>{
  const dir="supabase/migrations/", source=read("src");
  const raised=new Set<string>();
  for(const file of readdirSync(dir)) for(const m of readFileSync(dir+file,"utf8").matchAll(/message\s*=\s*'([a-z_0-9]+)'/gi)) raised.add(m[1]);
  expect(raised.size).toBeGreaterThan(100);
  expect([...raised].filter(k=>!technical.has(k)&&!new RegExp(`\\b${k}\\b`).test(source)).sort()).toEqual([]);
});
it("says that an entry is wrong when a column refuses it",()=>{
  expect(toActionError({code:"23514",message:"database_error"}).message).toMatch(/לא תקין/);
  expect(toActionError({code:"22023",message:"minor_policy_not_approved"}).message).toMatch(/18/);
  expect(toActionError({code:"XX000",message:"database_error"}).message).toMatch(/לא הושלמה/);
});
it("accepts a phone number as phones and contacts paste it",()=>{
  for(const raw of ["\u200e050-123-4567\u200f","\u202a+972 50\u2011123\u20114567\u202c","050\u00a0123\u00a04567","050\u05be1234567"]) expect(validPhone(cleanPhone(raw)),raw).toBe(true);
  for(const raw of ["050","טלפון","050-1234567 בבית"]) expect(validPhone(cleanPhone(raw)),raw).toBe(false);
});
