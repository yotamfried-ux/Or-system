"use server";
import { asUser } from "@/server/trainee";
import { isUuid } from "@/lib/uuid";
import { toActionError, type ActionResult } from "@/lib/rpc";

// One statement for the whole group. A failed authorization rolls all of it back.
async function change(ids: string[], sql: string): Promise<ActionResult<null>> {
  if (!Array.isArray(ids) || !ids.length || ids.length > 50 || !ids.every(isUuid)) return toActionError({ message: "invalid_notifications" });
  try {
    await asUser((db) => db.query(sql, [ids]));
    return { ok: true, data: null };
  } catch (error) { return toActionError(error as { code?: string; message?: string }); }
}
export const markHandled = async (ids: string[]) => change(ids, "select public.mark_notification_read_v1(id) from unnest($1::uuid[]) as n(id)");
export const reopen = async (ids: string[]) => change(ids, "select or_private.reopen_notifications($1::uuid[])");
export const waitUntilTomorrow = async (ids: string[]) => change(ids, "select or_private.snooze_notifications($1::uuid[])");
