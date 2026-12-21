"use server";
import { asUser } from "@/server/trainee";
import { toActionError, type ActionResult } from "@/lib/rpc";

export async function markHandled(ids: string[]): Promise<ActionResult<null>> {
  if (!Array.isArray(ids) || !ids.length || ids.length>50 || ids.some(id=>typeof id!=="string" ||
    !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))) {
    return { ok:false, code:"invalid", message:"רשימת ההתראות אינה תקינה." };
  }
  try {
    // One statement. A failed authorization must roll back the entire visible batch.
    await asUser(db=>db.query("select public.mark_notification_read_v1(id) from unnest($1::uuid[]) as n(id)",[ids]));
    return {ok:true,data:null};
  } catch(error) {
    return toActionError(error as {code?:string;message?:string});
  }
}
