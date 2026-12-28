// Review deployment (synthetic data): the screens that testing and AI tools can open directly. Shared by /review/map,
// /llms.txt, the screenshot gallery and the colour audit. Use authenticated role contexts.

export type ReviewScreen = { path: string; he: string; en: string; slug: string };
export type ReviewGroup = { as: "visitor" | "coach" | "trainee" | "newbie"; he: string; en: string; widths: number[]; items: ReviewScreen[] };

export const reviewScreens: ReviewGroup[] = [
  { as: "visitor", he: "מבקרת באתר", en: "Visitor (public site)", widths: [390, 1440], items: [
    { path: "/", he: "דף הנחיתה", en: "Landing page", slug: "landing" },
    { path: "/online", he: "ליווי אונליין (BASIC / PREMIUM)", en: "Online coaching details", slug: "online" },
    { path: "/privacy", he: "מדיניות פרטיות", en: "Privacy policy", slug: "privacy" },
    { path: "/terms", he: "תקנון", en: "Terms", slug: "terms" },
    { path: "/accessibility", he: "הצהרת נגישות", en: "Accessibility statement", slug: "accessibility" },
  ] },
  { as: "coach", he: "מאמנת (בעלת העסק)", en: "Coach / business owner (Or)", widths: [1440, 390], items: [
    { path: "/coach", he: "דשבורד", en: "Today dashboard", slug: "today" },
    { path: "/coach/clients", he: "מתאמנים", en: "Clients list", slug: "clients" },
    { path: "/coach/calendar", he: "יומן", en: "Calendar", slug: "calendar" },
    { path: "/coach/programs", he: "תוכניות", en: "Training programs", slug: "programs" },
    { path: "/coach/programs/exercises", he: "ספריית תרגילים", en: "Exercise library", slug: "exercises" },
    { path: "/coach/progress", he: "התקדמות", en: "Trainee progress", slug: "progress" },
    { path: "/coach/messages", he: "הודעות", en: "Messages", slug: "messages" },
    { path: "/coach/reports", he: "דוחות", en: "Business reports and Excel export", slug: "reports" },
    { path: "/coach/settings", he: "הגדרות", en: "Settings", slug: "settings" },
    { path: "/coach/more", he: "עוד", en: "More menu", slug: "more" },
  ] },
  { as: "trainee", he: "מתאמנת (נועה)", en: "Trainee (Noa)", widths: [390], items: [
    { path: "/app", he: "היום", en: "Today: next workout", slug: "today" },
    { path: "/app/program", he: "התוכנית", en: "Program", slug: "program" },
    { path: "/app/progress", he: "התקדמות", en: "Progress", slug: "progress" },
    { path: "/app/messages", he: "הודעות", en: "Messages with the coach", slug: "messages" },
    { path: "/app/account", he: "חשבון", en: "Account", slug: "account" },
    { path: "/app/account/privacy", he: "פרטיות והסכמות", en: "Privacy & consents", slug: "privacy" },
    { path: "/app/account/health", he: "הצהרת בריאות", en: "Health declaration", slug: "health" },
  ] },
  { as: "newbie", he: "מתאמנת חדשה", en: "New trainee (first login)", widths: [390], items: [
    { path: "/onboarding", he: "הצטרפות", en: "Onboarding: details, health declaration, terms", slug: "onboarding" },
  ] },
];

export const reviewLink = (path: string, _as: string) => path;
