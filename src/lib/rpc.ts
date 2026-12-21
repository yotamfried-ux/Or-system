import "server-only";

// Maps database/PostgREST errors to calm Hebrew copy. Stable codes come from the
// migrations (api-contracts.md); unknown failures stay generic and never echo
// provider text to the user.
const messages: Record<string, string> = {
  exercise_revision_conflict: "התרגיל השתנה מאז פתיחת הטופס. הטיוטה נשארה כאן. אפשר להעתיק ממנה לפני טעינת הגרסה העדכנית.",
  duplicate_external_receipt: "אסמכתא כזו כבר נרשמה באמצעי התשלום הזה. בדקו את היומן לפני רישום נוסף.",
  payment_request_conflict: "המזהה כבר שייך לתשלום עם פרטים אחרים. בדקו את היומן.",
  refund_request_conflict: "המזהה כבר שייך להחזר עם פרטים אחרים. בדקו את היומן.",
  refund_exceeds_payment: "סכום ההחזר גבוה מהיתרה שנותרה לתשלום הזה.",
  invalid_payment_input: "בדקו את פרטי התשלום ואת תאריך הקבלה.",
  invalid_refund_input: "בדקו את הסכום ואת תאריך ההחזר.",
  invalid_contact: "יש לבדוק את השם, האימייל, הטלפון והעיר. פרטי קשר בשאלון שהושלם נדרשים במלואם.",
  invalid_restriction: "בדקו את התאריך ואת אורך הסיבה. נדרשים 3 עד 500 תווים.",
  freeze_not_available: "הקפאה אינה זמינה בתנאי המסגרת הנוכחית.",
  invalid_settings: "בדקו את שם העסק, פרטי הקשר והשעות שהוזנו.",
  later_version_scheduled: "קיימת גרסה עתידית. יש לבדוק את מועד הפרסום לפני שמירה.",
  stale_revision: "הנתונים השתנו בינתיים. רעננו כדי לראות את הגרסה העדכנית.",
  calendar_revision_conflict: "האימון השתנה בינתיים. רעננו ונסו שוב.",
  owner_required: "הפעולה זמינה רק לבעלת העסק.",
  step_up_required: "לפעולה הזו נדרש אימות נוסף בקוד מהאפליקציה המאמתת.",
  membership_policy_unavailable: "טרם אושרו תנאי המסלול המתאימים. לא בוצע שינוי.",
  stale_membership_revision: "פרטי המסגרת השתנו. רעננו ובדקו את הנתונים לפני פעולה נוספת.",
  signed_terms_required: "לפני הפעלת המסלול נדרשת חתימה על התקנון המתאים.",
  late_credit_confirmation_required: "נותרו 48 שעות או פחות עד האימון. לפי התקנון החתום, השינוי ינכה מפגש אחד מהחבילה.",
  session_balance_unavailable: "אין יתרה זמינה בחבילה המקורית. פנו לאור כדי להסדיר את השינוי.",
  invalid_freeze_dates: "יש לבדוק את תאריכי ההקפאה, את ימי ההודעה מראש ואת יתרת ימי ההקפאה.",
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
  health_review_required: "לפני פתיחת אימון חדש יש לבדוק בחשבון את מצב הצהרת הבריאות והאישור הרפואי.",
  plan_required: "יש לבחור מסלול מהקטלוג.",
  plan_not_offered: "המסלול לא זמין בתאריך שנבחר.",
};

export type ActionResult<T = unknown> = { ok: true; data: T } | { ok: false; code: string; message: string };

export function toActionError(error: { code?: string; message?: string } | null | undefined): { ok: false; code: string; message: string } {
  const key = error?.message && messages[error.message] ? error.message : error?.code === "PT429" ? "rate_limited" : "unknown";
  return { ok: false, code: key === "unknown" ? (error?.code ?? "unknown") : key, message: messages[key] ?? "הפעולה לא הושלמה. נסו שוב; אם זה חוזר, פנו לאור." };
}
