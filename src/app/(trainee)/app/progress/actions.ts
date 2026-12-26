"use server";
import { revalidatePath } from "next/cache";
import { requireService } from "@/lib/session";
import { requestDb } from "@/lib/db/server";
import { asUser } from "@/server/trainee";
import { localDate } from "@/lib/dates";
import { toActionError, type ActionResult } from "@/lib/rpc";

export type MetricsInput = { date: string; weight: number | null; steps: number | null; bodyFat: number | null; circumferences: Record<string, number>; note?: string };
type Failed = Exclude<ActionResult<never>, { ok: true }>;

const notConnected: Failed = { ok: false, code: "relationship_unavailable", message: "החשבון לא מחובר לאור." };

function checked(m: MetricsInput): { circ: Record<string, number>; note: string | null } | Failed {
  const note = (m.note ?? "").trim() || null;
  const circ = Object.fromEntries(Object.entries(m.circumferences).filter(([, v]) => Number.isFinite(v)));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(m.date) || m.date > localDate(new Date())) return toActionError({ message: "invalid_measurement_date" });
  const bad = (m.weight !== null && !(m.weight >= 0.01 && m.weight < 9999.995)) || (m.steps !== null && (!Number.isInteger(m.steps) || m.steps < 0))
    || (m.bodyFat !== null && !(m.bodyFat >= 0 && m.bodyFat <= 100)) || Object.values(circ).some((v) => !(v > 0 && v < 10000))
    || (note !== null && note.length > 1000)
    || (m.weight === null && m.steps === null && m.bodyFat === null && !Object.keys(circ).length && note === null);
  if (bad) return { ok: false, code: "invalid_measurement", message: note !== null && note.length > 1000 ? "התחושה הכללית ארוכה מדי (עד 1000 תווים)." : "צריך לפחות מדד אחד או תחושה כללית, בערכים חיוביים ותקינים." };
  return { circ, note };
}

/** U08: record (merge) one day's measurements; mirrors record_progress_metrics_v2 validation (adds the free "general feeling" note). */
export async function recordMetrics(m: MetricsInput): Promise<ActionResult<null>> {
  const s = await requireService();
  if (!s.relationshipId) return notConnected;
  const v = checked(m);
  if ("ok" in v) return v;
  const storeDb = await requestDb();
  const { error } = await storeDb.rpc("record_progress_metrics_v2", { p_relationship_id: s.relationshipId, p_measured_on: m.date, ...(m.weight !== null ? { p_weight_kg: m.weight } : {}), ...(m.steps !== null ? { p_steps: m.steps } : {}), ...(m.bodyFat !== null ? { p_body_fat_percent: m.bodyFat } : {}), p_circumferences_cm: v.circ, ...(v.note !== null ? { p_note: v.note } : {}), p_replace: false });
  if (error) return toActionError(error);
  revalidatePath("/app/progress"); revalidatePath("/app");
  return { ok: true, data: null };
}

async function change(run: (relationshipId: string) => Promise<unknown>): Promise<ActionResult<null>> {
  const s = await requireService();
  if (!s.relationshipId) return notConnected;
  try { await run(s.relationshipId); }
  catch (error) { return toActionError(error as { message: string; code?: string }); }
  revalidatePath("/app/progress"); revalidatePath("/app");
  return { ok: true, data: null };
}

/** Replaces one day's measurement with what the row now holds. `seen` is the row's updated_at as it was shown.
 *  `keepWeight`: the form did not show the weight, because the trainee hides it, so the one that is saved stays. */
export async function amendMetrics(on: string, seen: string, m: MetricsInput, keepWeight = false): Promise<ActionResult<null>> {
  // A row that holds only a weight may lose everything else. The database refuses a row without any value.
  const v = checked(keepWeight ? { ...m, weight: 1 } : m);
  if ("ok" in v) return v;
  return change((id) => asUser(async (db) => {
    const weight = keepWeight ? (await db.query<{ weight_kg: string | null }>("select weight_kg from public.progress_metrics where relationship_id=$1 and measured_on=$2", [id, on])).rows[0]?.weight_kg ?? null : m.weight;
    await db.query("select or_private.amend_measurement($1,$2,$3,$4,$5,$6,$7,$8,$9)", [id, on, seen, m.date, weight, m.steps, m.bodyFat, JSON.stringify(v.circ), v.note]);
  }));
}

/** Only what the trainee sees on the progress page. Or still sees the weight. */
export async function setWeightHidden(hidden: boolean): Promise<ActionResult<null>> {
  if (typeof hidden !== "boolean") return toActionError(null);
  return change((id) => asUser((db) => db.query("select or_private.set_weight_hidden($1,$2)", [id, hidden])));
}

export async function removeMetrics(on: string, seen: string): Promise<ActionResult<null>> {
  return change((id) => asUser((db) => db.query("select or_private.remove_measurement($1,$2,$3)", [id, on, seen])));
}

export async function setSide(limb: "arm" | "leg", side: "right" | "left"): Promise<ActionResult<null>> {
  if (!["arm", "leg"].includes(limb) || !["right", "left"].includes(side)) return toActionError(null);
  return change((id) => asUser((db) => db.query("select or_private.set_measurement_side($1,$2,$3)", [id, limb, side])));
}
