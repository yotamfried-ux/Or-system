"use server";
import { revalidatePath } from "next/cache";
import { requireCoach } from "@/lib/session";
import { asUser } from "@/server/trainee";
import { readFollowup, type Followup } from "@/server/followup";
import { followupEntry } from "@/lib/followup-entry";
import { rhythmsFrom, type Rhythms, type RhythmVersion } from "@/lib/rhythm";
import { leadsFrom } from "@/lib/leads";
import type { TraineeReminders } from "./reminders-card";
import { toActionError, type ActionResult } from "@/lib/rpc";

const refused = (e: unknown) => toActionError(e as { code?: string; message?: string });
const invalid = (message: string) => ({ ok: false as const, code: "invalid", message });

/** `rel` null: the schedule for everyone. Otherwise a trainee's own, and mode "general" goes back to the one for everyone. */
export async function saveFollowup(rel: string | null, next: Followup): Promise<ActionResult<Followup>> {
  await requireCoach();
  try {
    if (rel && next.mode === "general") {
      await asUser((db) => db.query("select or_private.clear_followup_personal($1)", [rel]));
    } else {
      const form = new FormData();
      for (const key of ["date", "hour", "cadence"] as const) form.set(key, String(next[key]));
      if (rel ? next.mode === "own" : next.mode !== "off") form.set("enabled", "on");
      const entry = followupEntry(form);
      if ("field" in entry) return invalid(entry.text);
      await asUser((db) => rel
        ? db.query("select or_private.set_followup_personal($1,$2,$3,$4,$5)", [rel, entry.date, entry.hour, entry.cadence, entry.enabled])
        : db.query("select or_private.set_followup_rhythm($1,$2,$3,$4)", [entry.date, entry.hour, entry.cadence, entry.enabled]));
    }
    revalidatePath("/coach", "layout");
    return { ok: true, data: await readFollowup(rel) };
  } catch (e) { return refused(e); }
}

export async function sendFollowup(rel: string): Promise<ActionResult<null>> {
  await requireCoach();
  try {
    await asUser((db) => db.query("select or_private.send_followup_now($1)", [rel]));
    revalidatePath("/coach", "layout");
    return { ok: true, data: null };
  } catch (e) { return refused(e); }
}

export async function saveRhythm(rel: string | null, revision: number, next: Rhythms): Promise<ActionResult<RhythmVersion>> {
  await requireCoach();
  const rhythm = rhythmsFrom(next);
  if (!rhythm || !Number.isInteger(revision)) return invalid("בדקו את המספר: עד 365 ימים, 52 שבועות או 12 חודשים.");
  try {
    const data = await asUser(async (db) => (await db.query<{ v: RhythmVersion }>("select or_private.rhythm_version($1,$2,$3) v", [rel, revision, JSON.stringify(rhythm)])).rows[0].v);
    revalidatePath("/coach", "layout");
    return { ok: true, data };
  } catch (e) { return refused(e); }
}

/** `own` null: back to the reminders of everyone. */
export async function saveTraineeReminders(rel: string, revision: number, own: string[] | null): Promise<ActionResult<TraineeReminders>> {
  await requireCoach();
  const leads = own && leadsFrom(own);
  if ((own && !leads) || !Number.isInteger(revision)) return invalid("הבחירה לא נקלטה. רעננו את העמוד ובחרו שוב.");
  try {
    const data = await asUser(async (db) => (await db.query<{ v: TraineeReminders }>("select or_private.trainee_reminders($1,$2,$3::text[]) v", [rel, revision, leads])).rows[0].v);
    revalidatePath("/coach", "layout");
    return { ok: true, data };
  } catch (e) { return refused(e); }
}
