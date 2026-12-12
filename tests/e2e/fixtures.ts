import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { test, type Page } from "@playwright/test";

// Synthetic, per-test identities through the Admin API (like tests/integration/backend.mjs).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const secret = process.env.SUPABASE_SECRET_KEY!;
const db = process.env.OR_REVIEW_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
export const admin = createClient(url, secret, opts);
export const TZ = "Asia/Jerusalem";

export function sql(statement: string) {
  return execFileSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", db, "-c", statement], { encoding: "utf8" }).trim();
}
const q = (s: string) => `'${s.replaceAll("'", "''")}'`;

export type Account = { id: string; email: string; password: string; client: SupabaseClient; name: string };

export async function createAccount(label: string, name: string, coach = false): Promise<Account> {
  const email = `${label}.${randomUUID().slice(0, 8)}@e2e.or.test`;
  const password = `E2e-${randomUUID()}!`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  if (coach) sql(`update public.profiles set role='coach' where id=${q(data.user.id)}`);
  const client = createClient(url, key, opts);
  const s = await client.auth.signInWithPassword({ email, password });
  if (s.error) throw s.error;
  await rpc(client, "set_display_name_v1", { p_name: name });
  return { id: data.user.id, email, password, client, name };
}

export async function rpc<T = unknown>(client: SupabaseClient, name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await client.rpc(name, args);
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
  await page.goto("/login");
  await page.getByLabel("אימייל").fill(a.email);
  await page.getByLabel("סיסמה").fill(a.password);
  await page.getByRole("button", { name: "כניסה" }).click();
  await page.waitForURL(/\/(app|coach)(\/|$)/);
}
