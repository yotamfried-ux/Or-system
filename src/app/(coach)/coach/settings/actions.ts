"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireCoach } from "@/lib/session";
import { requestDb } from "@/lib/db/server";
import { toActionError, type ActionResult } from "@/lib/rpc";
import { asUser } from "@/server/trainee";

export async function setDisplayName(name: string): Promise<ActionResult<null>> {
  if (!name.trim() || name.trim().length > 120) return { ok: false, code: "invalid", message: "שם לא תקין." };
  const storeDb = await requestDb();
  const { error } = await storeDb.rpc("set_display_name_v1", { p_name: name.trim() });
  if (error) return toActionError(error);
  revalidatePath("/coach", "layout");
  return { ok: true, data: null };
}

/** T33: lead lifecycle new → contacted → closed (close reason optional). */
export async function setLeadStatus(id:string,changed:string|null,status:"new"|"contacted"|"closed",reason?:string):Promise<ActionResult<null>> {
  try {
    await asUser(db=>db.query("select or_private.change_lead($1,$2,$3,$4)",
      [id,changed,status,status==="closed"?reason?.trim():null]));
    revalidatePath("/coach/settings", "layout");
    return {ok:true,data:null};
  } catch(error) {
    return toActionError(error as {code?:string;message?:string});
  }
}

export async function saveAndPublishBusinessSetting(
  category: "profile" | "notifications",
  settings: Record<string, unknown>,
  reason: string,
  currentId: string | null,
  draftId?: string,
  revision?: number,
): Promise<ActionResult<string>> {
  const s = await requireCoach();
  if (!s.caps.owner) return toActionError({message:"owner_required"});
  if (!["profile","notifications"].includes(category)) return toActionError({message:"invalid_settings"});
  const id = draftId ?? randomUUID();
  try {
    await asUser(async db => {
      // Match the catalog's category lock. A second browser opening an empty
      // draft must not silently publish over the first browser's changes.
      await db.query("select pg_advisory_xact_lock(hashtextextended('setting:' || $1::text, 0))", [category]);
      const {rows: [snapshot]} = await db.query<{current_id:string|null; draft_id:string|null}>(
        `select data->'current'->>'id' current_id,
          (select v->>'id' from jsonb_array_elements(data->'versions') v where v->>'state'='draft' limit 1) draft_id
         from (select or_private.setting_page($1,0) data) settings`, [category]);
      if (snapshot.current_id !== currentId || snapshot.draft_id !== (draftId ?? null)) throw Error("stale_revision");
      const draft = await db.query<{revision:number}>(
        "select (public.save_business_setting_draft_v1($1,$2,$3,$4)->>'revision')::int revision",
        [id,category,draftId ? revision : null,settings]);
      await db.query("select public.publish_business_setting_v1($1,$2,clock_timestamp(),$3)",
        [id,draft.rows[0].revision,reason.trim()]);
    });
  } catch (error) {
    return toActionError(error instanceof Error ? error : null);
  }
  revalidatePath("/coach/settings", "layout");
  return { ok: true, data: id };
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
  revalidatePath("/coach/settings", "layout");
  return { ok: true, data: null };
}

export async function buildPiReport(windowStart: string): Promise<ActionResult<unknown>> {
  const s = await requireCoach();
  if (!s.caps.owner) return { ok: false, code: "owner_required", message: "פעולה זו זמינה רק לבעלת העסק." };
  if (!/^\d{4}-\d{2}-01$/.test(windowStart)) return { ok: false, code: "invalid_window", message: "חלון חודשי לא תקין." };
  try {
    const data=await asUser(async db=>(await db.query(
      "select or_private.pi_owner_build($1::date) as result",[windowStart]
    )).rows[0].result);
    revalidatePath("/coach/settings", "layout");
    return {ok:true,data};
  } catch(error) {
    return toActionError(error as {code?:string;message?:string});
  }
}
