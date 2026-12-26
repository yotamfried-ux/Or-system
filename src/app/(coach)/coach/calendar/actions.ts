"use server";
import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import type { PoolClient } from "pg";
import { asUser } from "@/server/trainee";
import { requireCoach } from "@/lib/session";
import { toActionError, type ActionResult } from "@/lib/rpc";
import { minuteOf, span, validLength, type Kind } from "@/lib/calendar";
import { addDaysIso, formatDate, formatTime, localDate, localInstant } from "@/lib/dates";
import { isUuid } from "@/lib/uuid";
import { findPeople, loadGroup, loadJoiners, type GroupDetails, type Joiner, type Person, type SignUp } from "./data";

export type Scope = "one" | "following" | "all";
/** What the database needs to put back the rows that one step changed. */
export type UndoRow = Record<string, unknown>;
/** Refused only because something else stands at that hour. The coach may still go on. */
export type Busy = { ok: false; code: "busy"; message: string; next: { date: string; time: string } | null; force?: number };
export type Done = { ok: true; data: { id: string; undo: UndoRow[] } };
/** Somebody for a group: with a workout of her program, or without one. */
export type Joining = { rel: string; assignmentId: string | null; workoutKey: string | null; requestId: string };
export type Outcome = Done | Busy | { ok: false; code: string; message: string };
type Answer = { undo?: UndoRow[] | null; busy?: { own: boolean; at: string; minutes: number; name: string; next: string | null }; people?: string[]; past?: boolean };

const invalid = (message: string) => ({ ok: false as const, code: "invalid", message });

/** Database reasons that need other words for the coach than for a trainee. */
function calendarError(error: { code?: string; message?: string }) {
  const result = toActionError(error);
  if (error.message === "group_membership_required") return { ...result, message: "למתאמנת אין מסלול קבוצתי פעיל במועד הזה." };
  if (error.message === "invalid_workout_schedule") return { ...result, message: "המועד הזה כבר עבר. אפשר לבחור מועד מעכשיו והלאה." };
  return result;
}

function busy({ own, at, minutes, name, next }: NonNullable<Answer["busy"]>): Busy {
  const when = `${formatDate(at, { weekday: "long", day: "numeric", month: "numeric" })}, ${span(minuteOf(formatTime(at)), minutes)}`;
  return { ok: false, code: "busy", message: own ? `כבר יש לה אימון בזמן הזה: ${name}, ${when}.` : `הזמן הזה תפוס אצלך: ${name}, ${when}.`,
    next: next ? { date: localDate(next), time: formatTime(next) } : null };
}

/** Raised inside a command, so that everything it did until then is taken back. */
class Crowded extends Error { constructor(readonly people: string[]) { super("people_busy"); } }
const crowded = (people: string[], force?: number): Busy => ({ ok: false, code: "busy", next: null, force,
  message: `${people.length === 1 ? `ל${people[0]} כבר יש אימון` : `כבר יש אימון ל: ${people.join(", ")},`} בזמן הזה.` });
const wrongLength = () => invalid("אורך של אימון הוא בין 15 ל־240 דקות.");

/** Runs one command. The command itself is one transaction, so a refusal leaves nothing half done. */
async function command(id: string, run: (db: PoolClient) => Promise<{ rows: { r: Answer }[] }>): Promise<Outcome> {
  if (!isUuid(id)) return invalid("האימון לא נמצא. רענני את העמוד.");
  try {
    const { rows: [{ r }] } = await asUser(run);
    if (r.busy) return busy(r.busy);
    if (r.people) return crowded(r.people);
    if (r.past) return { ok: false, code: "past", message: "המועד הקודם כבר עבר, ולכן האימון לא יכול לחזור אליו. אפשר לבחור מועד אחר." };
    for (const path of ["/coach/calendar", "/coach"]) revalidatePath(path);
    revalidatePath("/coach/clients", "layout");
    return { ok: true, data: { id, undo: r.undo ?? [] } };
  } catch (error) {
    if (error instanceof Crowded) return crowded(error.people, 2);
    return calendarError(error as { code?: string; message?: string });
  }
}

/** The same id for the same request and week, so that a repeated attempt never books a workout twice. */
function weekId(requestId: string, week: number) {
  if (!week) return requestId;
  const h = createHash("sha256").update(`${requestId.toLowerCase()}:${week}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** An undo that is a command of its own. */
export async function unmarkWorkouts(list: { id: string; revision: number }[], before: boolean | null): Promise<ActionResult<null>> {
  const r = await markWorkouts(list, before);
  return r.ok ? { ok: true, data: null } : r;
}

/** The moment to store: without an hour, the end of that day. */
const instant = (date: string, time: string | null) => localInstant(date, time ?? "23:59");

export async function bookWorkout(input: { requestId: string; rel: string; assignmentId: string | null; workoutKey: string | null; date: string; time: string | null; kind: Kind; minutes: number; weeks?: number; force?: boolean }): Promise<Outcome> {
  const weeks = input.weeks ?? 1;
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > 12) return invalid("אפשר לחזור על אימון עד 12 שבועות.");
  if (!isUuid(input.rel) || (input.assignmentId && (!input.workoutKey || !isUuid(input.assignmentId)))) return invalid("צריך לבחור עם מי ואיזה אימון.");
  if (!input.assignmentId && (input.kind !== "coach" || !input.time)) return invalid("לאימון בלי תוכנית צריך לקבוע שעה.");
  if (!validLength(input.minutes)) return wrongLength();
  const at: string[] = [];
  for (let week = 0; week < weeks; week++) {
    const next = instant(week ? addDaysIso(input.date, week * 7) : input.date, input.time);
    if ("problem" in next) return invalid(next.problem);
    at.push(next.at);
  }
  const ids = at.map((_, week) => weekId(input.requestId, week));
  if (!input.assignmentId) return command(input.requestId, (db) => db.query("select or_private.calendar_book_open($1::uuid[],$2,$3::timestamptz[],$4,$5) as r",
    [ids, input.rel, at, input.minutes, input.force === true]));
  return command(input.requestId, (db) => db.query("select or_private.calendar_book($1::uuid[],$2,$3,$4::timestamptz[],$5,$6,$7,$8) as r",
    [ids, input.assignmentId, input.workoutKey, at, input.kind, input.minutes, input.time !== null, input.force === true]));
}

export async function changeWorkout(input: { id: string; revision: number; scope: Scope; date: string; time: string | null; kind: Kind; minutes: number; force?: boolean }): Promise<Outcome> {
  const when = instant(input.date, input.time);
  if ("problem" in when) return invalid(when.problem);
  if (!validLength(input.minutes)) return wrongLength();
  return command(input.id, (db) => db.query("select or_private.calendar_change($1,$2,$3,$4,$5,$6,$7,$8) as r",
    [input.id, input.revision, input.scope, input.date, input.time, input.kind, input.minutes, input.force === true]));
}

export async function cancelWorkout(id: string, revision: number, scope: Scope): Promise<Outcome> {
  return command(id, (db) => db.query("select or_private.calendar_cancel($1,$2,$3) as r", [id, revision, scope]));
}

export async function restoreWorkout(id: string, revision: number, force = false): Promise<Outcome> {
  return command(id, (db) => db.query("select or_private.calendar_restore($1,$2,$3) as r", [id, revision, force]));
}

const joining = (people: Joining[]) => Array.isArray(people) && people.length <= 40 && people.every((p) => isUuid(p.rel) && isUuid(p.requestId) && (!p.assignmentId || (isUuid(p.assignmentId) && !!p.workoutKey)));
const asRows = (people: Joining[]) => JSON.stringify(people.map((p) => ({ rel: p.rel, request: p.requestId, ...(p.assignmentId ? { assignment: p.assignmentId, key: p.workoutKey } : {}) })));

/** T30: a shared slot. Each participant gets her own workout, from her own program when she has one. The group and its
 *  people are booked together or not at all. force: 1 when the coach's own time was already asked about, 2 when theirs was too. */
export async function bookGroup(input: { requestId: string; label: string; date: string; time: string; minutes: number; people?: Joining[]; signUp?: SignUp; force?: number }): Promise<Outcome> {
  const label = input.label.trim(), when = instant(input.date, input.time);
  if (!label || label.length > 160) return invalid("צריך לתת לקבוצה שם.");
  if ("problem" in when) return invalid(when.problem);
  const people = input.people ?? [], force = input.force ?? 0;
  if (!validLength(input.minutes)) return wrongLength();
  if (!joining(people)) return invalid("אחת המשתתפות לא נמצאה. רענני את העמוד.");
  return command(input.requestId, async (db) => {
    const booked = await db.query("select or_private.calendar_book_group($1,$2,$3,$4,$5) as r", [input.requestId, label, when.at, input.minutes, force >= 1]);
    if (booked.rows[0].r.busy) return booked;
    if (input.signUp) await db.query(setSignUp, [input.requestId, null, input.signUp.signUp, input.signUp.capacity]);
    if (!people.length) return booked;
    const { rows: [{ r }] } = await db.query<{ r: Answer }>("select or_private.calendar_join_group($1,$2::jsonb,$3) as r", [input.requestId, asRows(people), force >= 2]);
    if (r.people) throw new Crowded(r.people);
    return booked;
  });
}

const setSignUp = "select or_private.calendar_group_sign_up($1,$2,$3,$4) as r";
/** Who may sign up for a group workout, and how many places it has. */
export async function changeSignUp(id: string, revision: number, to: SignUp): Promise<Outcome> {
  return command(id, (db) => db.query(setSignUp, [id, revision, to.signUp, to.capacity]));
}

/** The answer to a trainee who asked to join. Null takes a refusal back. */
export async function answerRequest(groupId: string, request: string, approve: boolean | null): Promise<Outcome> {
  if (!isUuid(request)) return invalid("הבקשה לא נמצאה. רענני את העמוד.");
  return command(groupId, async (db) => { await db.query("select or_private.group_answer($1,$2)", [request, approve]); return { rows: [{ r: {} }] }; });
}

export async function changeGroup(input: { id: string; revision: number; date: string; time: string; minutes: number; force?: boolean }): Promise<Outcome> {
  const when = instant(input.date, input.time);
  if ("problem" in when) return invalid(when.problem);
  if (!validLength(input.minutes)) return wrongLength();
  return command(input.id, (db) => db.query("select or_private.calendar_change_group($1,$2,$3,$4,$5) as r", [input.id, input.revision, when.at, input.minutes, input.force === true]));
}

export async function cancelGroup(id: string, revision: number): Promise<Outcome> {
  return command(id, (db) => db.query("select or_private.calendar_cancel_group($1,$2) as r", [id, revision]));
}

export async function joinGroup(groupId: string, people: Joining[], force = false): Promise<Outcome> {
  if (!people.length || !joining(people)) return invalid("צריך לבחור מי מצטרפת.");
  return command(groupId, (db) => db.query("select or_private.calendar_join_group($1,$2::jsonb,$3) as r", [groupId, asRows(people), force]));
}

/** Whether workouts without a program took place. Null takes the mark back. Several, for a group, are marked together. */
export async function markWorkouts(list: { id: string; revision: number }[], done: boolean | null): Promise<Outcome> {
  if (!Array.isArray(list) || !list.length || list.length > 40 || !list.every((x) => isUuid(x.id))) return invalid("האימון לא נמצא. רענני את העמוד.");
  return command(list[0].id, async (db) => {
    for (const x of [...list].sort((a, b) => a.id.localeCompare(b.id))) await db.query("select or_private.calendar_mark($1,$2,$3)", [x.id, x.revision, done]);
    return { rows: [{ r: {} }] };
  });
}

/** The answer to a trainee who moved her workout. Declined, it goes back to where it was. */
export async function answerMove(id: string, revision: number, approve: boolean, force = false): Promise<Outcome> {
  return command(id, (db) => db.query("select or_private.calendar_answer_move($1,$2,$3,$4) as r", [id, revision, approve, force]));
}

export async function leaveGroup(groupId: string, workoutId: string): Promise<Outcome> {
  if (!isUuid(workoutId)) return invalid("המשתתפת לא נמצאה. רענני את העמוד.");
  return command(groupId, (db) => db.query("select or_private.calendar_leave_group($1,$2) as r", [groupId, workoutId]));
}

export async function undoCalendar(rows: UndoRow[]): Promise<ActionResult<null>> {
  if (!Array.isArray(rows) || !rows.length || !isUuid(rows[0]?.id)) return invalid("אי אפשר לבטל את הפעולה. רענני את העמוד.");
  const r = await command(rows[0].id, async (db) => {
    await db.query("select or_private.calendar_undo($1::jsonb)", [JSON.stringify(rows)]);
    return { rows: [{ r: {} }] };
  });
  return r.ok ? { ok: true, data: null } : r;
}

/** Read when a panel opens, so that the calendar itself stays light. */
export async function people(q: string, rel?: string | null): Promise<ActionResult<Person[]>> {
  const coach = await requireCoach();
  try { return { ok: true, data: await asUser((db) => findPeople(db, coach.userId, String(q).trim().slice(0, 100), isUuid(rel) ? rel : null)) }; }
  catch (error) { return toActionError(error as { code?: string; message?: string }); }
}

export async function groupDetails(id: string): Promise<ActionResult<GroupDetails | null>> {
  const coach = await requireCoach();
  if (!isUuid(id)) return { ok: true, data: null };
  try { return { ok: true, data: await asUser((db) => loadGroup(db, id, coach.userId)) }; }
  catch (error) { return toActionError(error as { code?: string; message?: string }); }
}

/** Who may join a group at that time. */
export async function joiners(date: string, time: string): Promise<ActionResult<Joiner[]>> {
  const coach = await requireCoach(), when = instant(date, time);
  if ("problem" in when) return { ok: true, data: [] };
  try { return { ok: true, data: await asUser((db) => loadJoiners(db, coach.userId, when.at, null)) }; }
  catch (error) { return toActionError(error as { code?: string; message?: string }); }
}
