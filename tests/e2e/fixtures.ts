import { randomBytes, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { synthetic, db, admin } from "../../scripts/verify/fixture.mjs";
export { admin };
import { test, type Page } from "@playwright/test";

export const TZ = "Asia/Jerusalem";

export function sql(statement: string) {
  if (!db) throw new Error("isolated database url required");
  return execFileSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", db, "-c", statement], { encoding: "utf8" }).trim();
}
const q = (s: string) => `'${s.replaceAll("'", "''")}'`;

export type Account = { id: string; email: string; password: string; client: import("@/lib/db/types").DataAccess; name: string };

export async function createAccount(label: string, name: string, coach = false): Promise<Account> {
  const email = `${label}.${randomUUID().slice(0, 8)}@e2e.or.test`;
  const password = `E2e-${randomUUID()}!`;
  const {id,client}=await synthetic(email,password,coach);
  await rpc(client, "set_display_name_v1", { p_name: name });
  return { id, email, password, client:client as unknown as Account["client"], name };
}

export async function rpc<T = unknown>(client: Pick<typeof admin,"rpc"> | Account["client"], name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await client.rpc(name as never, args as never);
  if (error) throw new Error(`${name}: ${error.code} ${error.message}`);
  return data as T;
}

export function ensureApprovedContent() {
  // Synthetic approved health/terms content (operator action). Idempotent per kind/tier.
  const exists = sql(`select count(*) from public.content_versions where kind='health' and approved_at is not null`);
  if (exists !== "0") return;
  sql(`insert into public.content_versions(kind,tier,version,content,approved_at) values
    ('health',null,1,'{"title":"הצהרת בריאות לבדיקה","questions":[{"id":"heart","text":"שאלה לדוגמה 1"},{"id":"bones","text":"שאלה לדוגמה 2"}]}',now()),
    ('terms','basic',1,'{"title":"תקנון בדיקה","text":"טקסט בדיקה","disclaimer":"אינו תחליף לייעוץ רפואי"}',now()),
    ('terms','premium',1,'{"title":"תקנון בדיקה","text":"טקסט בדיקה","disclaimer":"אינו תחליף לייעוץ רפואי"}',now()),
    ('terms','personal',1,'{"title":"תקנון בדיקה","text":"טקסט בדיקה","disclaimer":"אינו תחליף לייעוץ רפואי"}',now()),
    ('terms','group',1,'{"title":"תקנון בדיקה","text":"טקסט בדיקה","disclaimer":"אינו תחליף לייעוץ רפואי"}',now())
    on conflict do nothing`);
}

/** Coach + trainee with an accepted relationship; optionally onboarded. */
export async function coachAndTrainee(opts: { onboarded?: boolean; tier?: "basic" | "premium" | "personal" | "group" } = {}) {
  ensureApprovedContent();
  const coach = await createAccount("coach", "מאמנת בדיקה", true);
  const trainee = await createAccount("trainee", "מתאמנת בדיקה");
  const inv = await rpc<{ token: string }>(coach.client, "create_invitation_v1", { p_email: trainee.email });
  const relationshipId = await rpc<string>(trainee.client, "accept_invitation_v1", { p_token: inv.token });
  if (opts.onboarded !== false) await onboard(trainee, relationshipId, opts.tier ?? "basic");
  return { coach, trainee, relationshipId };
}

export async function onboard(t: Account, relationshipId: string, tier: string) {
  const health = sql(`select id from public.content_versions where kind='health' and approved_at is not null order by version desc limit 1`);
  const terms = sql(`select id from public.content_versions where kind='terms' and tier=${q(tier)} and approved_at is not null order by version desc limit 1`);
  const questions = JSON.parse(sql(`select content->'questions' from public.content_versions where id=${q(health)}`)) as { id: string }[];
  await rpc(t.client, "save_onboarding_v1", { p_relationship_id: relationshipId, p_expected_revision: 0, p_complete: false, p_patch: {
    full_name: t.name, age_years: 30, email: t.email, phone: "+972500000000", preferred_address: "את", city: "חיפה", tier,
    motivation: "בדיקה", daily_routine: "בדיקה", previous_experience: "בדיקה", training_levels: ["beginner"], workouts_per_week: 3,
    workout_minutes: 45, training_location: "gym", equipment: [], goals: ["strength"], exercise_preferences: "" } });
  await rpc(t.client, "submit_health_v1", { p_relationship_id: relationshipId, p_content_version_id: health, p_signed_name: t.name, p_answers: Object.fromEntries(questions.map((x) => [x.id, false])), p_request_id: randomUUID() });
  await rpc(t.client, "accept_terms_v1", { p_relationship_id: relationshipId, p_content_version_id: terms, p_signed_name: t.name });
  await rpc(t.client, "save_onboarding_v1", { p_relationship_id: relationshipId, p_expected_revision: 1, p_complete: true, p_patch: {} });
}

// "Later today" must stay on today's local date in TZ. The DB rejects past times (scheduled_at >= now())
// and the app derives today/week from the real clock, so near local midnight a fixed "+N minutes" lands on
// tomorrow — and after Saturday 23:00 on next week (weeks start Sunday). DAY_GUARD_MS covers the rest of a
// test (90 s timeout + margin) so the app's "today" cannot roll over mid-test either.
const DAY_GUARD_MS = 5 * 60000;
const LATER_TODAY_MAX_MIN = 60;

/** Milliseconds from `now` until the next local midnight in TZ (wall clock). */
export function msUntilLocalMidnight(now = Date.now()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(new Date(now)).map((x) => [x.type, Number(x.value)]));
  return 86400000 - (((p.hour * 60 + p.minute) * 60 + p.second) * 1000 + (now % 1000));
}

/** If today's local date in TZ is about to end, wait until just after midnight (extending the test timeout). */
export async function ensureLocalDayHeadroom() {
  const left = msUntilLocalMidnight();
  if (left >= DAY_GUARD_MS + 3 * 60000) return; // ≥ 2 min of scheduling room left for laterTodayIso calls
  const wait = left + 5000;
  test.info().setTimeout(test.info().timeout + wait);
  test.info().annotations.push({ type: "day-guard", description: `waited ${Math.round(wait / 1000)}s for local midnight in ${TZ}` });
  await new Promise((r) => setTimeout(r, wait));
}

/**
 * ISO time "offsetMin minutes later today" that is always in the future AND on today's local date in TZ.
 * Offsets (0–60] keep their order; when less than an hour (plus guard) is left in the day they are
 * compressed proportionally into what is left. Call after ensureLocalDayHeadroom().
 */
export function laterTodayIso(offsetMin: number, now = Date.now()) {
  if (!(offsetMin > 0 && offsetMin <= LATER_TODAY_MAX_MIN)) throw new Error(`laterTodayIso: offset ${offsetMin} outside (0, ${LATER_TODAY_MAX_MIN}]`);
  const room = msUntilLocalMidnight(now) - DAY_GUARD_MS; // usable future window today
  if (room <= 60000) throw new Error(`laterTodayIso: local day in ${TZ} is ending; call ensureLocalDayHeadroom() first`);
  const span = Math.min(room, LATER_TODAY_MAX_MIN * 60000);
  const at = now + 60000 + (offsetMin / LATER_TODAY_MAX_MIN) * (span - 60000);
  return new Date(at).toISOString();
}

/** Publishes a one-workout program (2 exercises × 2 sets), assigns it and schedules it later today. */
export async function workoutToday(coach: Account, relationshipId: string) {
  await ensureLocalDayHeadroom();
  const ex1 = randomUUID(), ex2 = randomUUID(), program = randomUUID(), assignment = randomUUID(), calendar = randomUUID();
  await rpc(coach.client, "save_exercise_v1", { p_id: ex1, p_name: "סקוואט בדיקה", p_category: "רגליים", p_equipment: [], p_instructions: "", p_notes: "" });
  await rpc(coach.client, "save_exercise_v1", { p_id: ex2, p_name: "חתירה בדיקה", p_category: "גב", p_equipment: [], p_instructions: "", p_notes: "" });
  await rpc(coach.client, "publish_program_v1", { p_id: program, p_name: "תוכנית בדיקה", p_expected_version: 0, p_workouts: [
    { key: "A", name: "אימון בדיקה A", classification: "full_body", groups: [
      { type: "regular", exercises: [{ exercise_id: ex1, sets: [{ reps: 8, rest_seconds: 90 }, { reps: 8, rest_seconds: 90 }] }] },
      { type: "regular", exercises: [{ exercise_id: ex2, sets: [{ reps: 10, rest_seconds: 60 }, { reps: 10, rest_seconds: 60 }] }] }] }] });
  await rpc(coach.client, "assign_program_v1", { p_id: assignment, p_program_id: program, p_program_version: 1, p_relationship_id: relationshipId });
  const at = laterTodayIso(30);
  await rpc(coach.client, "schedule_workout_v1", { p_id: calendar, p_assignment_id: assignment, p_workout_key: "A", p_scheduled_at: at, p_time_zone: TZ });
  return { calendarId: calendar, assignmentId: assignment, programId: program, exercises: [ex1, ex2] };
}

export async function login(page: Page, a: Account) {
  // People sign in from addresses of their own. One address may try 100 times in ten minutes (src/server/auth.ts),
  // and the whole suite together tries more than that.
  const [b, c, d] = randomBytes(3);
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": `10.${b}.${c}.${d}` });
  await page.goto("/login");
  await page.getByLabel("אימייל").fill(a.email);
  await page.getByLabel("סיסמה").fill(a.password);
  await page.getByRole("button", { name: "כניסה" }).click();
  await page.waitForURL(/\/(app|coach)(\/|$)/);
}

/** Bulk synthetic roster for paging tests, isolated by coach. */
export function extraRoster(coach: Account, count: number) {
  const people = Array.from({length: count}, (_, i) => ({
    id: randomUUID(), rel: randomUUID(), name: "Roster-" + String(i).padStart(3, "0"),
  }));
  sql(`insert into auth.users(id,email) values ${people.map(p => `('${p.id}','${p.id}@e2e.or.test')`).join(",")};
    update profiles p set display_name=v.name from (values
      ${people.map(p => `('${p.id}'::uuid,'${p.name}')`).join(",")}
    ) v(id,name) where p.id=v.id;
    insert into coach_trainees(id,coach_id,trainee_id) values
      ${people.map(p => `('${p.rel}','${coach.id}','${p.id}')`).join(",")};`);
  return people;
}

/** Holds back the page's code until the returned function is called, as on a slow connection. */
export async function slowCode(page: Page) {
  const held: (() => void)[] = [];
  let open = false;
  await page.route("**/_next/static/**/*.js*", async route => {
    if (!open) await new Promise<void>(resolve => held.push(resolve));
    await route.continue();
  });
  return () => { open = true; for (const release of held) release(); };
}
