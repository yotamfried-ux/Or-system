"use server";
import { supabaseServer } from "@/lib/supabase/server";
import { toActionError, type ActionResult } from "@/lib/rpc";

export async function markHandled(ids: string[]): Promise<ActionResult<null>> {
  const supabase = await supabaseServer();
  for (const id of ids.slice(0, 50)) {
    const { error } = await supabase.rpc("mark_notification_read_v1", { p_notification_id: id } as never);
    if (error) return toActionError(error);
  }
  return { ok: true, data: null };
}
