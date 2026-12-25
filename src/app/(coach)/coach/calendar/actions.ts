"use server";
import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import type { PoolClient } from "pg";
import { asUser } from "@/server/trainee";
import { requireCoach } from "@/lib/session";
import { toActionError, type ActionResult } from "@/lib/rpc";
import { minuteOf, span, type Kind } from "@/lib/calendar";
import { addDaysIso, formatDate, formatTime, localDate, localInstant } from "@/lib/dates";
import { isUuid } from "@/lib/uuid";
import { findPeople, loadGroup, type GroupDetails, type Person } from "./data";

export type Scope = "one" | "following" | "all";
/** What the database needs to put back the rows that one step changed. */
export type UndoRow = Record<string, unknown>;
/** Refused only because something else stands at that hour. The coach may still go on. */
export type Busy = { ok: false; code: "busy"; message: string; next: { date: string; time: string } | null };
export type Done = { ok: true; data: { id: string; undo: UndoRow[] } };
export type Outcome = Done | Busy | { ok: false; code: string; message: string };
type Answer = { undo?: UndoRow[] | null; busy?: { own: boolean; at: string; minutes: number; name: string; next: string | null } };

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

/** Runs one command. The command itself is one transaction, so a refusal leaves nothing half done. */
async function command(id: string, run: (db: PoolClient) => Promise<{ rows: { r: Answer }[] }>): Promise<Outcome> {
  if (!isUuid(id)) return invalid("האימון לא נמצא. רענני את העמוד.");
  try {
    const { rows: [{ r }] } = await asUser(run);
    if (r.busy) return busy(r.busy);
    for (const path of ["/coach/calendar", "/coach"]) revalidatePath(path);
    revalidatePath("/coach/clients", "layout");
    return { ok: true, data: { id, undo: r.undo ?? [] } };
  } catch (error) {
    return calendarError(error as { code?: string; message?: string });
  }
}

/** The same id for the same request and week, so that a repeated attempt never books a workout twice. */
function weekId(requestId: string, week: number) {
  if (!week) return requestId;
  const h = createHash("sha256").update(`${requestId.toLowerCase()}:${week}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** The moment to store: without an hour, the end of that day. */
const instant = (date: string, time: string | null) => localInstant(date, time ?? "23:59");

export async function bookWorkout(input: { requestId: string; assignmentId: string; workoutKey: string; date: string; time: string | null; kind: Kind; minutes: number; weeks?: number; force?: boolean }): Promise<Outcome> {
  const weeks = input.weeks ?? 1;
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > 12) return invalid("אפשר לחזור על אימון עד 12 שבועות.");
  if (!input.workoutKey || !isUuid(input.assignmentId)) return invalid("צריך לבחור עם מי ואיזה אימון.");
  const at: string[] = [];
  for (let week = 0; week < weeks; week++) {
    const next = instant(week ? addDaysIso(input.date, week * 7) : input.date, input.time);
    if ("problem" in next) return invalid(next.problem);
    at.push(next.at);
  }
  return command(input.requestId, (db) => db.query("select or_private.calendar_book($1::uuid[],$2,$3,$4::timestamptz[],$5,$6,$7,$8) as r",
    [at.map((_, week) => weekId(input.requestId, week)), input.assignmentId, input.workoutKey, at, input.kind, input.minutes, input.time !== null, input.force === true]));
}

export async function changeWorkout(input: { id: string; revision: number; scope: Scope; date: string; time: string | null; kind: Kind; minutes: number; force?: boolean }): Promise<Outcome> {
  const when = instant(input.date, input.time);
  if ("problem" in when) return invalid(when.problem);
  return command(input.id, (db) => db.query("select or_private.calendar_change($1,$2,$3,$4,$5,$6,$7,$8) as r",
    [input.id, input.revision, input.scope, input.date, input.time, input.kind, input.minutes, input.force === true]));
}

export async function cancelWorkout(id: string, revision: number, scope: Scope): Promise<Outcome> {
  return command(id, (db) => db.query("select or_private.calendar_cancel($1,$2,$3) as r", [id, revision, scope]));
}

export async function restoreWorkout(id: string, revision: number, force = false): Promise<Outcome> {
  return command(id, (db) => db.query("select or_private.calendar_restore($1,$2,$3) as r", [id, revision, force]));
}

/** T30: a shared slot. Each participant gets her own workout from her own program. */
export async function bookGroup(input: { requestId: string; label: string; date: string; time: string; minutes: number; force?: boolean }): Promise<Outcome> {
  const label = input.label.trim(), when = instant(input.date, input.time);
  if (!label || label.length > 160) return invalid("צריך לתת לקבוצה שם.");
  if ("problem" in when) return invalid(when.problem);
  return command(input.requestId, (db) => db.query("select or_private.calendar_book_group($1,$2,$3,$4,$5) as r", [input.requestId, label, when.at, input.minutes, input.force === true]));
}

export async function changeGroup(input: { id: string; revision: number; date: string; time: string; minutes: number; force?: boolean }): Promise<Outcome> {
  const when = instant(input.date, input.time);
  if ("problem" in when) return invalid(when.problem);
  return command(input.id, (db) => db.query("select or_private.calendar_change_group($1,$2,$3,$4,$5) as r", [input.id, input.revision, when.at, input.minutes, input.force === true]));
}

export async function cancelGroup(id: string, revision: number): Promise<Outcome> {
  return command(id, (db) => db.query("select or_private.calendar_cancel_group($1,$2) as r", [id, revision]));
}

export async function joinGroup(input: { requestId: string; groupId: string; assignmentId: string; workoutKey: string; force?: boolean }): Promise<Outcome> {
  if (![input.requestId, input.assignmentId].every(isUuid) || !input.workoutKey) return invalid("צריך לבחור עם מי ואיזה אימון.");
  return command(input.groupId, async (db) => {
    if (!input.force) {
      const { rows: [other] } = await db.query<{ name: string; at: Date; minutes: number }>(`
        select coalesce(w->>'name','אימון') as name,c.scheduled_at as at,c.duration_minutes as minutes
        from group_sessions g join program_assignments target on target.id=$2 join calendar_workouts c on c.relationship_id=target.relationship_id
        join program_assignments a on a.id=c.assignment_id join program_versions v on v.program_id=a.program_id and v.version=a.program_version
        left join lateral jsonb_array_elements(v.workouts) w on w->>'key'=c.workout_key
        where g.id=$1 and c.state<>'cancelled' and c.has_time and c.scheduled_at<g.scheduled_at+make_interval(mins=>g.duration_minutes)
          and c.scheduled_at+make_interval(mins=>c.duration_minutes)>g.scheduled_at
          and not exists(select 1 from group_session_participants gp where gp.group_session_id=g.id and gp.request_id=$3 and gp.calendar_workout_id=c.id)
        order by c.scheduled_at,c.id limit 1`, [input.groupId, input.assignmentId, input.requestId]);
      if (other) return { rows: [{ r: { busy: { own: true, at: other.at.toISOString(), minutes: other.minutes, name: other.name, next: null } } }] };
    }
    await db.query("select * from enroll_group_session_v1($1,$2,$3,$4)", [input.groupId, input.assignmentId, input.workoutKey, input.requestId]);
    return { rows: [{ r: {} }] };
  });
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
