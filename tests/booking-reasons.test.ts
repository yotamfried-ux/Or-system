import { expect, test, vi } from "vitest";
import { messageOf } from "@/lib/rpc";

vi.mock("server-only", () => ({}));

// Every answer of the matrix in supabase/tests/database/q2_booking_matrix.sql that a trainee can meet.
const reasons = ["service_entitlement_required", "cancel_window_closed", "booking_restricted", "invalid_workout_schedule", "approval_required", "reschedule_window_closed", "reschedule_notice_required",
  "booking_date_unavailable", "booking_lead_time", "booking_horizon", "outside_availability", "booking_interval", "coach_time_taken", "session_balance_unavailable", "late_credit_confirmation_required",
  "group_moves_with_coach", "calendar_workout_not_planned"];
test("each refusal has its own words in Hebrew", () => {
  const texts = reasons.map(messageOf);
  expect(new Set(texts).size).toBe(reasons.length);
  for (const [i, text] of texts.entries()) { expect(text, reasons[i]).toMatch(/[א-ת]/); expect(text, reasons[i]).not.toBe(messageOf("no such reason")); }
});
