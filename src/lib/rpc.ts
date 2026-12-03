import "server-only";

// Maps database/PostgREST errors to calm Hebrew copy. Stable codes come from the
// migrations (api-contracts.md); unknown failures stay generic and never echo
// provider text to the user.
const messages: Record<string, string> = {
  stale_revision: "הנתונים השתנו בינתיים. רעננו כדי לראות את הגרסה העדכנית.",
  calendar_revision_conflict: "האימון השתנה בינתיים. רעננו ונסו שוב.",
  owner_required: "הפעולה זמינה רק לבעלת העסק.",
  step_up_required: "לפעולה הזו נדרש אימות נוסף בקוד מהאפליקציה המאמתת.",
  booking_restricted: "קביעת אימונים מוגבלת כרגע עבור החשבון הזה.",
  reschedule_window_closed: "כבר אי אפשר להזיז את האימון הזה לפי מדיניות הסטודיו.",
  cancel_window_closed: "כבר אי אפשר לבטל את האימון הזה לפי מדיניות הסטודיו.",
  booking_lead_time: "המועד קרוב מדי. בחרו מועד מאוחר יותר.",
  booking_horizon: "המועד רחוק מדי. בחרו מועד קרוב יותר.",
  group_capacity_reached: "הקבוצה מלאה.",
  rate_limited: "נשלחו יותר מדי בקשות. נסו שוב בעוד כמה דקות.",
  invalid_workout_schedule: "המועד שנבחר כבר עבר. בחרו תאריך ושעה עתידיים.",
  invalid_landing_content: "יש שדה עם תוכן לא תקין. בדקו שאין סימני < או > ושאורך הטקסט מתאים.",
  landing_incomplete: "כדי לפרסם צריך לפחות כותרת ראשית.",
  onboarding_consents_required: "כדי לסיים צריך לחתום על הצהרת הבריאות ולאשר את התקנון.",
  plan_required: "יש לבחור מסלול מהקטלוג.",
  plan_not_offered: "המסלול לא זמין בתאריך שנבחר.",
};

export type ActionResult<T = unknown> = { ok: true; data: T } | { ok: false; code: string; message: string };

export function toActionError(error: { code?: string; message?: string } | null | undefined): { ok: false; code: string; message: string } {
  const key = error?.message && messages[error.message] ? error.message : error?.code === "PT429" ? "rate_limited" : "unknown";
  return { ok: false, code: key === "unknown" ? (error?.code ?? "unknown") : key, message: messages[key] ?? "הפעולה לא הושלמה. נסו שוב; אם זה חוזר, פנו לאור." };
}
