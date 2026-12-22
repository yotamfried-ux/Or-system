"use server";

import {revalidatePath} from "next/cache";
import {z} from "zod";
import {requireTrainee} from "@/lib/session";
import {requestDb} from "@/lib/db/server";

const choice=z.object({
  purpose:z.enum(["local_measurement","product_research","marketing_email","marketing_sms","marketing_whatsapp","testimonial_media"]),
  request:z.uuid(),grant:z.boolean(),notice:z.uuid().optional(),
});

export async function decide(input:z.infer<typeof choice>) {
  await requireTrainee();
  const parsed=choice.safeParse(input);
  if(!parsed.success) return "invalid";
  const {purpose,request,grant,notice}=parsed.data;
  // Publication requires a separate asset-specific release.
  if(grant&&(!notice||purpose==="testimonial_media")) return "invalid";
  const db=await requestDb();
  const result=await db.rpc("set_purpose_consent_v1",{
    p_purpose:purpose,p_request_id:request,p_granted:grant,p_notice_version_id:grant?notice:undefined,
  });
  revalidatePath("/app/account/privacy");
  if(!result.error) return "saved";
  if(["purpose_not_active","stale_or_unknown_notice"].includes(result.error.message)) return "changed";
  return "unknown";
}
