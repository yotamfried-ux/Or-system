"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { withRequestContext } from "@/lib/cloudsql-client";
import { getSession } from "@/lib/session";
import { toActionError, type ActionResult } from "@/lib/rpc";
import { localDateTimeUtc, TZ } from "@/lib/dates";

const okDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d), okTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

/** T29: schedule one workout of an active assignment at a local date/time. */
export async function scheduleWorkout(input: { assignmentId: string; workoutKey: string; date: string; time: string }): Promise<ActionResult<{ id: string }>> {
  if (!okDate(input.date) || !okTime(input.time) || !input.workoutKey) return { ok: false, code: "invalid", message: "יש לבחור מתאמנת, אימון, תאריך ושעה." };
  const id = randomUUID();
  const session = await getSession();
  try {
    await withRequestContext(
      { uid: session?.userId ?? null, role: session ? "authenticated" : "anon" },
      async (client) => {
        await client.query("select * from schedule_workout_v1($1,$2,$3,$4,$5)", [
          id,
          input.assignmentId,
          input.workoutKey,
          localDateTimeUtc(input.date, input.time).toISOString(),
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
  if (!okDate(date) || !okTime(time)) return { ok: false, code: "invalid", message: "תאריך או שעה לא תקינים." };
  const session = await getSession();
  try {
    await withRequestContext(
      { uid: session?.userId ?? null, role: session ? "authenticated" : "anon" },
      async (client) => {
        await client.query("select * from move_workout_v1($1,$2,$3)", [
          id,
          revision,
          localDateTimeUtc(date, time).toISOString(),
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
  const session = await getSession();
  try {
    await withRequestContext(
      { uid: session?.userId ?? null, role: session ? "authenticated" : "anon" },
      async (client) => {
        await client.query("select * from cancel_workout_v1($1,$2)", [id, revision]);
      },
    );
    revalidatePath("/coach/calendar");
    return { ok: true, data: null };
  } catch (err) {
    return toActionError(err as { code?: string; message?: string });
  }
}
