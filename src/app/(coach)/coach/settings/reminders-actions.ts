"use server";
import { revalidatePath } from "next/cache";
import { requireCoach } from "@/lib/session";
import { asUser } from "@/server/trainee";
import { toActionError, type ActionResult } from "@/lib/rpc";
import type { ReminderSettings } from "./reminders-form";

export async function saveReminders(revision: number, next: ReminderSettings): Promise<ActionResult<ReminderSettings>> {
  await requireCoach();
  try {
    const data = await asUser(async (db) => (await db.query<{ v: ReminderSettings }>("select or_private.save_reminder_settings($1,$2,$3,$4,$5) v",
      [revision, next.workout_lead, next.workout_changes, next.followup, next.measurements])).rows[0].v);
    revalidatePath("/coach/settings", "layout");
    return { ok: true, data };
  } catch (e) { return toActionError(e as { code?: string; message?: string }); }
}
