"use server";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { toActionError, type ActionResult } from "@/lib/rpc";

export async function setDisplayName(name: string): Promise<ActionResult<null>> {
  if (!name.trim() || name.trim().length > 120) return { ok: false, code: "invalid", message: "שם לא תקין." };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("set_display_name_v1", { p_name: name.trim() });
  if (error) return toActionError(error);
  revalidatePath("/coach", "layout");
  return { ok: true, data: null };
}

/** T33: lead lifecycle new → contacted → closed (close reason optional). */
export async function setLeadStatus(id: string, status: "new" | "contacted" | "closed", reason?: string): Promise<ActionResult<null>> {
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("set_lead_status_v1", { p_lead_id: id, p_status: status, ...(status === "closed" && reason?.trim() ? { p_close_reason: reason.trim() } : {}) });
  if (error) return toActionError(error);
  revalidatePath("/coach/settings");
  return { ok: true, data: null };
}
