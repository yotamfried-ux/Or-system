"use server";
import { asUser } from "@/server/trainee";
import { revalidatePath } from "next/cache";
import { toActionError, type ActionResult } from "@/lib/rpc";
import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { addDaysIso, formatDate, formatTime, localInstant, TZ } from "@/lib/dates";
import { isUuid } from "@/lib/uuid";
import { workoutName } from "@/server/coach-training";

type Failure = { code?: string; message?: string };

/** Database reasons that need other words for the coach than for a trainee. */
function calendarError(error: Failure) {
  const result = toActionError(error);
  if (error.message === "reschedule_notice_required") return { ...result, message: "נשארו פחות מ-24 שעות לאימון, ובמסלול אישי אי אפשר להזיז אותו יותר. אפשר לבטל אותו." };
  if (error.message === "group_membership_required") return { ...result, message: "למתאמנת אין מסלול קבוצתי פעיל במועד הזה." };
  return result;
}

const refresh = () => { revalidatePath("/coach/calendar"); revalidatePath("/coach"); revalidatePath("/coach/clients", "layout"); };

/** Another workout of the same trainee at one of these moments. The coach is told, and may still book. */
async function clash(db: PoolClient, assignmentId: string, instants: string[], own: string[]) {
  const { rows } = await db.query<{ name: string; at: Date }>(`
    select ${workoutName("a", "c")} as name,c.scheduled_at as at
    from public.program_assignments target join public.calendar_workouts c on c.relationship_id=target.relationship_id
    join public.program_assignments a on a.id=c.assignment_id
    where target.id=$1 and c.state<>'cancelled' and c.scheduled_at=any($2::timestamptz[]) and c.id<>all($3::uuid[])
    order by c.scheduled_at,c.id limit 1`, [assignmentId, instants, own]);
  return rows[0] ? { ok: false as const, code: "duplicate", message: `כבר יש לה אימון באותו מועד: ${rows[0].name}, ${formatDate(rows[0].at, { weekday: "long", day: "numeric", month: "numeric" })} בשעה ${formatTime(rows[0].at)}. לשבץ בכל זאת?` } : null;
}

/** The same id for the same request and week, so that a repeated attempt never books a workout twice. */
function weekId(requestId:string, week:number) {
  if (!week) return requestId;
  const h=createHash("sha256").update(`${requestId.toLowerCase()}:${week}`).digest("hex");
  return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-8${h.slice(17,20)}-${h.slice(20,32)}`;
}

/** T29: schedule a workout of an active assignment at a local date/time, once or on the same day in the following weeks as well. */
export async function scheduleWorkout(input: { requestId: string; assignmentId: string; workoutKey: string; date: string; time: string; weeks?: number; force?: boolean }): Promise<ActionResult<{ id: string }>> {
  const weeks = input.weeks ?? 1;
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > 12) return { ok: false, code: "invalid", message: "אפשר לחזור על אימון עד 12 שבועות." };
  const first = localInstant(input.date, input.time);
  if (!input.workoutKey || !isUuid(input.requestId) || !isUuid(input.assignmentId)) return { ok: false, code: "invalid", message: "יש לבחור מתאמנת, אימון, תאריך ושעה." };
  if ("problem" in first) return { ok: false, code: "invalid", message: first.problem };
  const instants: string[] = [];
  for (let week = 0; week < weeks; week++) {
    const next = localInstant(addDaysIso(input.date, week * 7), input.time);
    if ("problem" in next) return { ok: false, code: "invalid", message: next.problem };
    instants.push(next.at);
  }
  const id = input.requestId, ids = instants.map((_, week) => weekId(id, week));
  try {
    // One transaction: either every week is booked or none is.
    const taken = await asUser(async (client) => {
      const other = input.force ? null : await clash(client, input.assignmentId, instants, ids);
      if (other) return other;
      await client.query("select schedule_series_v1($1::uuid[],$2,$3,$4::timestamptz[],$5)", [ids, input.assignmentId, input.workoutKey, instants, TZ]);
      return null;
    });
    if (taken) return taken;
    refresh();
    return { ok: true, data: { id } };
  } catch (err) {
    return calendarError(err as Failure);
  }
}

export type Scope = "one" | "following" | "all";

export async function moveWorkout(id: string, revision: number, date: string, time: string, scope: Scope = "one"): Promise<ActionResult<null>> {
  const instant = localInstant(date, time);
  if ("problem" in instant) return { ok: false, code: "invalid", message: instant.problem };
  try {
    await asUser((client) => scope === "one"
      ? client.query("select * from move_workout_v1($1,$2,$3)", [id, revision, instant.at])
      : client.query("select move_series_v1($1,$2,$3,$4,$5)", [id, revision, date, time, scope]));
    refresh();
    return { ok: true, data: null };
  } catch (err) {
    return calendarError(err as Failure);
  }
}

export async function cancelWorkout(id: string, revision: number, scope: Scope = "one"): Promise<ActionResult<null>> {
  try {
    await asUser((client) => scope === "one"
      ? client.query("select * from cancel_workout_v1($1,$2)", [id, revision])
      : client.query("select cancel_series_v1($1,$2,$3)", [id, revision, scope]));
    refresh();
    return { ok: true, data: null };
  } catch (err) {
    return calendarError(err as Failure);
  }
}

/** T30: a shared slot. Each participant gets her own workout from her own program. */
export async function createGroup(input: { requestId: string; label: string; date: string; time: string }): Promise<ActionResult<{ id: string }>> {
  const label = input.label.trim(), instant = localInstant(input.date, input.time);
  if (!isUuid(input.requestId) || !label || label.length > 160) return { ok: false, code: "invalid", message: "יש לתת לאימון הקבוצתי שם." };
  if ("problem" in instant) return { ok: false, code: "invalid", message: instant.problem };
  return group(input.requestId, (db) => db.query("select id from create_group_session_v1($1,$2,$3,$4)", [input.requestId, label, instant.at, TZ]));
}

export async function enrollGroup(input: { requestId: string; groupId: string; assignmentId: string; workoutKey: string; force?: boolean }): Promise<ActionResult<{ id: string }>> {
  if (![input.requestId, input.groupId, input.assignmentId].every(isUuid) || !input.workoutKey) return { ok: false, code: "invalid", message: "יש לבחור מתאמנת ואימון." };
  return group(input.groupId, async (db) => {
    if (!input.force) {
      const { rows } = await db.query<{ at: Date }>("select scheduled_at as at from group_sessions where id=$1", [input.groupId]);
      const { rows: own } = await db.query<{ id: string }>("select calendar_workout_id as id from group_session_participants where group_session_id=$1 and request_id=$2", [input.groupId, input.requestId]);
      const other = rows[0] && await clash(db, input.assignmentId, [rows[0].at.toISOString()], own.map((x) => x.id));
      if (other) return other;
    }
    await db.query("select * from enroll_group_session_v1($1,$2,$3,$4)", [input.groupId, input.assignmentId, input.workoutKey, input.requestId]);
  });
}

export async function removeFromGroup(groupId: string, calendarId: string) {
  return group(groupId, (db) => db.query("select * from remove_group_session_participant_v1($1,$2)", [groupId, calendarId]));
}

export async function moveGroup(groupId: string, revision: number, date: string, time: string): Promise<ActionResult<{ id: string }>> {
  const instant = localInstant(date, time);
  if ("problem" in instant) return { ok: false, code: "invalid", message: instant.problem };
  return group(groupId, (db) => db.query("select * from move_group_session_v1($1,$2,$3)", [groupId, revision, instant.at]));
}

export async function cancelGroup(groupId: string, revision: number) {
  return group(groupId, (db) => db.query("select * from cancel_group_session_v1($1,$2)", [groupId, revision]));
}

async function group(id: string, run: (db: PoolClient) => Promise<unknown>): Promise<ActionResult<{ id: string }>> {
  if (!isUuid(id)) return { ok: false, code: "invalid", message: "האימון הקבוצתי לא נמצא. רענני את העמוד." };
  try {
    const refused = await asUser(run) as { ok?: false; code: string; message: string } | undefined;
    if (refused?.ok === false) return { ok: false, code: refused.code, message: refused.message };
    refresh();
    return { ok: true, data: { id } };
  } catch (err) {
    return calendarError(err as Failure);
  }
}
