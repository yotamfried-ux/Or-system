"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireCoach } from "@/lib/session";
import { requestDb } from "@/lib/db/server";
import { jobClient } from "@/server/clients";
import { toActionError, type ActionResult } from "@/lib/rpc";
import type { Json } from "@/types/database";

export async function setDisplayName(name: string): Promise<ActionResult<null>> {
  if (!name.trim() || name.trim().length > 120) return { ok: false, code: "invalid", message: "שם לא תקין." };
  const storeDb = await requestDb();
  const { error } = await storeDb.rpc("set_display_name_v1", { p_name: name.trim() });
  if (error) return toActionError(error);
  revalidatePath("/coach", "layout");
  return { ok: true, data: null };
}

/** T33: lead lifecycle new → contacted → closed (close reason optional). */
export async function setLeadStatus(id: string, status: "new" | "contacted" | "closed", reason?: string): Promise<ActionResult<null>> {
  const storeDb = await requestDb();
  const { error } = await storeDb.rpc("set_lead_status_v1", { p_lead_id: id, p_status: status, ...(status === "closed" && reason?.trim() ? { p_close_reason: reason.trim() } : {}) });
  if (error) return toActionError(error);
  revalidatePath("/coach/settings");
  return { ok: true, data: null };
}

export async function saveAndPublishBusinessSetting(
  category: "profile" | "notifications",
  settings: Record<string, unknown>,
  reason: string,
  draftId?: string,
  revision?: number,
): Promise<ActionResult<null>> {
  const s = await requireCoach();
  if (!s.caps.owner) return { ok: false, code: "owner_required", message: "פעולה זו זמינה רק לבעלת העסק." };
  const db = await requestDb();
  const id = draftId || randomUUID();
  const draftRes = await db.rpc("save_business_setting_draft_v1", {
    p_version_id: id,
    p_category: category,
    p_expected_revision: revision ?? 0,
    p_settings: settings as Json,
  });
  if (draftRes.error) return toActionError(draftRes.error);
  const nextRev = ((draftRes.data as { revision?: number } | null)?.revision) ?? ((revision ?? 0) + 1);
  const pubRes = await db.rpc("publish_business_setting_v1", {
    p_version_id: id,
    p_expected_revision: nextRev,
    p_effective_from: new Date().toISOString(),
    p_reason: reason.trim() || "עדכון הגדרות עסק",
  });
  if (pubRes.error) return toActionError(pubRes.error);
  revalidatePath("/coach/settings");
  return { ok: true, data: null };
}

export async function updatePiControls(localMeasurement: boolean, researchExport: boolean): Promise<ActionResult<null>> {
  const s = await requireCoach();
  if (!s.caps.owner) return { ok: false, code: "owner_required", message: "פעולה זו זמינה רק לבעלת העסק." };
  const db = await requestDb();
  const { error } = await db.rpc("set_pi_controls_v1", {
    p_local_measurement: localMeasurement,
    p_research_export: researchExport,
  });
  if (error) return toActionError(error);
  revalidatePath("/coach/settings");
  return { ok: true, data: null };
}

export async function buildPiReport(windowStart: string): Promise<ActionResult<unknown>> {
  const s = await requireCoach();
  if (!s.caps.owner) return { ok: false, code: "owner_required", message: "פעולה זו זמינה רק לבעלת העסק." };
  if (!/^\d{4}-\d{2}-01$/.test(windowStart)) return { ok: false, code: "invalid_window", message: "חלון חודשי לא תקין." };
  const db = jobClient();
  if (!db) return { ok: false, code: "db_unavailable", message: "שירות בסיס הנתונים אינו זמין." };
  const { data, error } = await db.rpc("pi_build_report_v1", { p_window_start: windowStart });
  if (error) return toActionError(error);
  revalidatePath("/coach/settings");
  return { ok: true, data };
}
