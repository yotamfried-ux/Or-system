// SYNTHETIC review fixtures for the three direction studies only. Not product
// data and not wired to the backend; the full app reads the seeded database.
export const coach = { name: "אור", greeting: "בוקר טוב, אור", date: "יום רביעי, 2 בדצמבר" };

export const attention = [
  { id: "a1", kind: "pain" as const, who: "נועה לוי", what: "דיווחה על כאב בברך באימון רגליים", when: "לפני שעה", action: "לצפייה בדיווח" },
  { id: "a2", kind: "checkin" as const, who: "דנה כהן", what: "ציוני שינה ואנרגיה 2 מתוך 5 בשאלון", when: "הבוקר", action: "לשאלון" },
  { id: "a3", kind: "membership" as const, who: "שחר מזרחי", what: "המסגרת מסתיימת בעוד 5 ימים · נותרו 2 אימונים", when: "", action: "לחידוש" },
  { id: "a4", kind: "health" as const, who: "מאיה אברהם", what: "הצהרת הבריאות פגה — נדרש חידוש", when: "", action: "לשליחת בקשה" },
];

export const agenda = [
  { time: "07:30", title: "אימון אישי · נועה לוי", place: "סטודיו", kind: "personal" as const },
  { time: "09:00", title: "קבוצת בוקר · כוח", place: "סטודיו · 6/8 משתתפות", kind: "group" as const },
  { time: "18:00", title: "אימון אישי · רוני בן דוד", place: "סטודיו", kind: "personal" as const },
];

export const week = { planned: 24, done: 17, activeClients: 23, checkinsDue: 4 };

export const clients = [
  { id: "c1", name: "נועה לוי", plan: "Premium", status: "attention" as const, statusLabel: "דיווח כאב", lastWorkout: "אתמול", adherence: "3/3", ends: "14.03.2027" },
  { id: "c2", name: "דנה כהן", plan: "Basic", status: "checkin" as const, statusLabel: "שאלון ממתין", lastWorkout: "לפני 3 ימים", adherence: "1/2", ends: "02.02.2027" },
  { id: "c3", name: "שחר מזרחי", plan: "אישי · 10 אימונים", status: "ending" as const, statusLabel: "מסתיימת בקרוב", lastWorkout: "שני", adherence: "2/2", ends: "07.12.2026" },
  { id: "c4", name: "מאיה אברהם", plan: "Premium", status: "health" as const, statusLabel: "הצהרה פגה", lastWorkout: "לפני שבוע", adherence: "0/3", ends: "30.04.2027" },
  { id: "c5", name: "רוני בן דוד", plan: "אישי · 6 חודשים", status: "ok" as const, statusLabel: "פעילה", lastWorkout: "היום", adherence: "2/2", ends: "01.06.2027" },
  { id: "c6", name: "ליאת שרון", plan: "Basic", status: "ok" as const, statusLabel: "פעילה", lastWorkout: "אתמול", adherence: "2/2", ends: "19.01.2027" },
  { id: "c7", name: "Yael Green", plan: "Premium", status: "invited" as const, statusLabel: "הוזמנה", lastWorkout: "—", adherence: "—", ends: "—" },
];

export const program = {
  name: "כוח · גוף מלא A",
  classification: "Full Body",
  version: 3,
  workouts: [
    {
      key: "A", name: "אימון A · רגליים וגב",
      groups: [
        { type: "regular" as const, exercises: [{ name: "סקוואט עם מוט", sets: 4, reps: "8", rest: 120, rpe: "7" }] },
        { type: "superset" as const, exercises: [{ name: "חתירה במשקולת", sets: 3, reps: "10", rest: 0, rpe: "" }, { name: "פשיטת ירך בכבל", sets: 3, reps: "12", rest: 90, rpe: "" }] },
        { type: "drop_set" as const, exercises: [{ name: "לחיצת רגליים", sets: 3, reps: "12→10→8", rest: 90, rpe: "8" }] },
      ],
    },
  ],
  library: ["סקוואט גביע", "דדליפט רומני", "מכרעים בהליכה", "פולאובר בכבל", "לחיצת חזה בשיפוע", "גשר עכוז", "פלאנק צידי"],
};

export const trainee = {
  name: "נועה", greeting: "היי נועה",
  weekDays: [
    { d: "א׳", state: "done" as const }, { d: "ב׳", state: "rest" as const }, { d: "ג׳", state: "done" as const },
    { d: "ד׳", state: "today" as const }, { d: "ה׳", state: "rest" as const }, { d: "ו׳", state: "planned" as const }, { d: "ש׳", state: "rest" as const },
  ],
  weekDone: 2, weekPlanned: 3,
  next: { title: "אימון A · רגליים וגב", meta: "50 דקות · 6 תרגילים", coachNote: "השבוע נעלה 2.5 ק״ג בסקוואט אם התנועה מרגישה יציבה." },
  tasks: [{ title: "שאלון מעקב שבועי", due: "עד יום חמישי", action: "למילוי" }, { title: "תמונות התקדמות לדצמבר", due: "3 זוויות", action: "להעלאה" }],
  consistency: "4 שבועות ברצף לפי התוכנית שלך",
};

export const workout = {
  title: "אימון A · רגליים וגב",
  progress: { done: 5, total: 16 },
  exercises: [
    {
      name: "סקוואט עם מוט", group: "regular" as const, rest: 120, previous: "בפעם הקודמת: 4×8 · 57.5 ק״ג",
      sets: [
        { n: 1, kg: "60", reps: "8", state: "done" as const }, { n: 2, kg: "60", reps: "8", state: "done" as const },
        { n: 3, kg: "60", reps: "8", state: "current" as const }, { n: 4, kg: "60", reps: "8", state: "todo" as const },
      ],
    },
    {
      name: "חתירה במשקולת", group: "superset" as const, rest: 0, previous: "בפעם הקודמת: 3×10 · 14 ק״ג",
      sets: [{ n: 1, kg: "14", reps: "10", state: "done" as const }, { n: 2, kg: "14", reps: "10", state: "todo" as const }, { n: 3, kg: "14", reps: "10", state: "todo" as const }],
    },
    {
      name: "פשיטת ירך בכבל", group: "superset" as const, rest: 90, previous: "בפעם הקודמת: 3×12 · 10 ק״ג",
      sets: [{ n: 1, kg: "10", reps: "12", state: "done" as const }, { n: 2, kg: "10", reps: "12", state: "todo" as const }, { n: 3, kg: "10", reps: "12", state: "todo" as const }],
    },
  ],
};

export const landing = {
  hero: { eyebrow: "אור · אימוני כוח וליווי אישי", title: "אימונים שמתאימים לחיים שלך", subtitle: "תוכנית אישית, ליווי אונליין ואימונים בסטודיו — עם מישהי שרואה אותך, את השגרה שלך ואת הגוף שלך.", cta: "לשיחת היכרות" },
  services: [
    { kind: "online", title: "ליווי אונליין", body: "תוכנית אימונים אישית באפליקציה, שאלון מעקב קבוע ותקשורת ישירה איתי." },
    { kind: "personal", title: "אימון אישי", body: "אימון בסטודיו, אחת על אחת, עם תשומת לב לטכניקה ולהתקדמות." },
    { kind: "group", title: "אימונים קבוצתיים", body: "קבוצות קטנות לכוח וכושר, בזמנים קבועים." },
  ],
  steps: ["משאירות פרטים — בלי חשבון ובלי שאלון בריאות", "שיחת היכרות קצרה על המטרות והשגרה", "מתחילות תוכנית שנבנית בשבילך"],
  plans: [
    { title: "ליווי Basic", terms: "3 או 6 חודשים · שאלון חודשי", price: null as string | null },
    { title: "ליווי Premium", terms: "3 או 6 חודשים · שאלון שבועי · מעקב חלבון", price: null as string | null },
  ],
  priceNote: "המחירים יפורסמו לאחר אישור אור",
};
