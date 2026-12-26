"use server";
import { revalidatePath } from "next/cache";
import { asUser } from "@/server/trainee";
import { toActionError, type ActionResult } from "@/lib/rpc";
import type { GroupItem } from "@/lib/groups";
import { isUuid } from "@/lib/uuid";

async function run(id: string, sql: string, values: unknown[] = []): Promise<ActionResult<GroupItem["mine"]>> {
  if (!isUuid(id)) return toActionError(null);
  try {
    const { rows: [r] } = await asUser((db) => db.query<{ r: GroupItem["mine"] }>(sql, [id, ...values]));
    revalidatePath("/app", "layout");
    return { ok: true, data: r.r || null };
  } catch (error) { return toActionError(error as { code?: string; message?: string }); }
}

/** A place, a request, or the waiting list: the answer says which one it became. */
export async function signUp(id: string) { return run(id, "select or_private.group_sign_up($1) as r"); }
/** Takes the place that was offered. */
export async function takePlace(id: string) { return run(id, "select or_private.group_accept($1) as r"); }
/** Out of the workout, of a request or of the line. */
export async function leave(id: string, acceptCost = false) { return run(id, "select null::text as r from or_private.group_leave($1,$2)", [acceptCost === true]); }
