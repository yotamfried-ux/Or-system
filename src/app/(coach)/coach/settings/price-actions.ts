"use server";
import { revalidatePath } from "next/cache";
import { requireCoach } from "@/lib/session";
import { asUser } from "@/server/trainee";
import { localDate } from "@/lib/dates";
import { priceEntry } from "@/lib/price";
import { toActionError, type ActionResult } from "@/lib/rpc";
import { isUuid } from "@/lib/uuid";
import type { FormAnswer } from "@/components/keep-form";

function refresh() {
  revalidatePath("/coach", "layout");
  revalidatePath("/");
}

export async function savePrice(form: FormData): Promise<FormAnswer> {
  await requireCoach();
  const today = localDate(new Date()), entry = priceEntry(form, today);
  if ("ok" in entry) return entry;
  const id = form.get("version"), plan = form.get("plan"), seen = String(form.get("seen") ?? "");
  if (!isUuid(id) || !isUuid(plan)) return { ok: false, text: "הטופס לא נשלח שלם. רעננו את העמוד ונסו שוב." };
  try {
    await asUser((db) => db.query("select or_private.save_price($1,$2,$3,$4)", [id, plan, seen ? Number(seen) : null, entry]));
  } catch (error) {
    const e = error as { code?: string; message?: string };
    if (e.code === "40001") return { ok: false, text: "המחירון השתנה בינתיים במקום אחר. מה שהקלדת עדיין כאן. מעתיקים מה שצריך ומרעננים את העמוד." };
    const failed = toActionError(e);
    return { ok: false, text: failed.message, field: e.message === "sessions_not_applicable" ? "sessions" : e.message === "no_retroactive_publication" ? "from" : undefined };
  }
  refresh();
  return { ok: true, text: entry.effective_from === today ? "נשמר ובתוקף מהיום." : "נשמר. המחיר ייכנס לתוקף לבד בתאריך שבחרת." };
}

export async function withdrawPrice(id: string): Promise<ActionResult<null>> {
  await requireCoach();
  if (!isUuid(id)) return toActionError({ message: "plan_unavailable" });
  try { await asUser((db) => db.query("select or_private.withdraw_price($1)", [id])); }
  catch (error) { return toActionError(error as { code?: string; message?: string }); }
  refresh();
  return { ok: true, data: null };
}
