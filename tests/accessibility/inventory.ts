// These paths are consumed by the browser suite. The unit test discovers
// unclassified pages before a new route can silently bypass that suite.
export const publicRoutes=["/","/online","/join","/accessibility","/login","/privacy","/terms","/reset","/register","/register/check","/reset/update","/offline","/reminders"];
export const coachRoutes=["/coach","/coach/account","/coach/calendar","/coach/clients","/coach/clients/[id]",
  "/coach/progress","/coach/messages","/coach/messages/[id]","/coach/more","/coach/programs","/coach/programs/[id]",
  "/coach/programs/exercises","/coach/programs/for/[id]","/coach/reports","/coach/settings","/coach/settings/[section]"];
export const traineeRoutes=["/app","/app/account","/app/account/health","/app/account/privacy","/app/groups","/app/program","/app/program?part=workouts","/app/program?part=history",
  "/app/checkin/[id]","/app/messages","/app/progress","/app/workout/[id]"];
/** Addresses that only lead to another page. tests/e2e/trainee-program.spec.ts follows them. */
export const moved=["/app/calendar"];
export const onboarding="/onboarding";
export const factor="/login/code";
export const transitions=[
  {path:"/auth/invitation",post:"/auth/invitation/open",failure:"/join?state=invalid"},
  {path:"/auth/callback",post:"/auth/exchange",failure:"/login?link=expired"},
  {path:"/auth/email",post:"/auth/email/confirm",failure:"/login?email=expired"},
  {path:"/auth/verify",post:"/auth/verify/confirm",failure:"/register/check?link=expired"},
];
export const widths=[320,375,390,430,768,1024,1440,1920];
export const tags=["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22a","wcag22aa"];
