"use server";
import { revalidatePath } from "next/cache";
import { requireTrainee } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { toActionError, type ActionResult } from "@/lib/rpc";

export type MetricsInput = { date: string; weight: number | null; steps: number | null; bodyFat: number | null; circumferences: Record<string, number> };

/** U08: record (merge) one day's measurements; mirrors record_progress_metrics_v1 validation. */
export async function recordMetrics(m: MetricsInput): Promise<ActionResult<null>> {
  const s = await requireTrainee();
  if (!s.relationshipId) return { ok: false, code: "relationship_unavailable", message: "החשבון לא מחובר לאור." };
  const circ = Object.fromEntries(Object.entries(m.circumferences).filter(([, v]) => Number.isFinite(v)));
  const bad = !/^\d{4}-\d{2}-\d{2}$/.test(m.date) || (m.weight !== null && !(m.weight >= 0.01 && m.weight < 10000)) || (m.steps !== null && (!Number.isInteger(m.steps) || m.steps < 0))
    || (m.bodyFat !== null && !(m.bodyFat >= 0 && m.bodyFat <= 100)) || Object.values(circ).some((v) => !(v > 0 && v < 10000))
    || (m.weight === null && m.steps === null && m.bodyFat === null && !Object.keys(circ).length);
  if (bad) return { ok: false, code: "invalid_measurement", message: "צריך לפחות מדד אחד, בערכים חיוביים ותקינים." };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("record_progress_metrics_v1", { p_relationship_id: s.relationshipId, p_measured_on: m.date, ...(m.weight !== null ? { p_weight_kg: m.weight } : {}), ...(m.steps !== null ? { p_steps: m.steps } : {}), ...(m.bodyFat !== null ? { p_body_fat_percent: m.bodyFat } : {}), p_circumferences_cm: circ, p_replace: false });
  if (error) return toActionError(error);
  revalidatePath("/app/progress");
  return { ok: true, data: null };
}
