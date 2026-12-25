"use server";
import { revalidatePath } from "next/cache";
import { asUser } from "@/server/trainee";
import { isUuid } from "@/lib/uuid";
import { RULES, type Rule } from "@/lib/contact-rules";
import { toActionError, type ActionResult } from "@/lib/rpc";

/** Puts reasons off until a day, or brings them back with no day. */
export async function contactLater(relationshipId: string, rules: Rule[], until: string | null): Promise<ActionResult<null>> {
  if (!isUuid(relationshipId) || !Array.isArray(rules) || !rules.length || !rules.every((r) => RULES.includes(r)) || (until !== null && !/^\d{4}-\d{2}-\d{2}$/.test(until))) return toActionError({ message: "invalid_put_off" });
  try {
    await asUser((db) => db.query("select or_private.contact_later($1,$2,$3)", [relationshipId, rules, until]));
    revalidatePath("/coach/reports"); revalidatePath("/coach");
    return { ok: true, data: null };
  } catch (error) { return toActionError(error as { code?: string; message?: string }); }
}
