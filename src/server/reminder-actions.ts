"use server";
import { requireTrainee } from "@/lib/session";
import { asUser } from "@/server/trainee";
import { toActionError, type ActionResult } from "@/lib/rpc";

export async function chooseReminders(on: boolean): Promise<ActionResult<null>> {
  await requireTrainee();
  try {
    await asUser((db) => db.query("select or_private.my_reminders($1)", [on === true]));
    return { ok: true, data: null };
  } catch (e) { return toActionError(e as { code?: string; message?: string }); }
}
