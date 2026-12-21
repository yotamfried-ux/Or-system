"use server";
import { revalidatePath } from "next/cache";
import { requestDb } from "@/lib/db/server";
import { toActionError, type ActionResult } from "@/lib/rpc";

/** Idempotent send: the client generates the message id once per draft, so a retry never duplicates. */
export async function sendMessage(relationshipId: string, clientMessageId: string, body: string): Promise<ActionResult<null>> {
  const text = body.trim();
  if (!text || text.length > 4000) return { ok: false, code: "invalid_message", message: "ההודעה ריקה או ארוכה מדי (עד 4000 תווים)." };
  if (!/^[0-9a-f-]{36}$/.test(relationshipId) || !/^[0-9a-f-]{36}$/.test(clientMessageId)) return { ok: false, code: "invalid", message: "בקשה לא תקינה." };
  const storeDb = await requestDb();
  const { error } = await storeDb.rpc("send_chat_message_v1", { p_relationship_id: relationshipId, p_client_message_id: clientMessageId, p_body: text, p_mentions: [] });
  if (error) return toActionError(error);
  revalidatePath("/coach/messages");
  revalidatePath(`/coach/messages/${relationshipId}`);
  revalidatePath("/app/messages");
  return { ok: true, data: null };
}
