"use server";
import { asUser } from "@/server/trainee";
import { revalidatePath } from "next/cache";
import { toActionError, type ActionResult } from "@/lib/rpc";
import { localDateTimeUtc, localDate, formatTime, TZ } from "@/lib/dates";

const okDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d), okTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

function scheduleInstant(date:string, time:string) {
  if (!okDate(date) || !okTime(time)) return null;
  if (!Number.isFinite(Date.parse(date+"T00:00:00Z"))) return null;
  const instant = localDateTimeUtc(date,time);
  // A nonexistent local time (including the spring DST gap) must not silently shift.
  return localDate(instant)===date && formatTime(instant)===time ? instant.toISOString() : null;
}

/** T29: schedule one workout of an active assignment at a local date/time. */
export async function scheduleWorkout(input: { requestId: string; assignmentId: string; workoutKey: string; date: string; time: string }): Promise<ActionResult<{ id: string }>> {
  const instant = scheduleInstant(input.date,input.time);
  if (!instant || !input.workoutKey || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(input.requestId)) return { ok: false, code: "invalid", message: "יש לבחור מתאמנת, אימון, תאריך ושעה." };
  const id = input.requestId;
  try {
    await asUser(async (client) => {
        await client.query("select * from schedule_workout_v1($1,$2,$3,$4,$5)", [
          id,
          input.assignmentId,
          input.workoutKey,
          instant,
          TZ,
        ]);
      },
    );
    revalidatePath("/coach/calendar"); revalidatePath("/coach");
    return { ok: true, data: { id } };
  } catch (err) {
    return toActionError(err as { code?: string; message?: string });
  }
}

export async function moveWorkout(id: string, revision: number, date: string, time: string): Promise<ActionResult<null>> {
  const instant = scheduleInstant(date,time);
  if (!instant) return { ok: false, code: "invalid", message: "תאריך או שעה לא תקינים." };
  try {
    await asUser(async (client) => {
        await client.query("select * from move_workout_v1($1,$2,$3)", [
          id,
          revision,
          instant,
        ]);
      },
    );
    revalidatePath("/coach/calendar");
    return { ok: true, data: null };
  } catch (err) {
    return toActionError(err as { code?: string; message?: string });
  }
}

export async function cancelWorkout(id: string, revision: number): Promise<ActionResult<null>> {
  try {
    await asUser(async (client) => {
        await client.query("select * from cancel_workout_v1($1,$2)", [id, revision]);
      },
    );
    revalidatePath("/coach/calendar");
    return { ok: true, data: null };
  } catch (err) {
    return toActionError(err as { code?: string; message?: string });
  }
}
