"use server";
import { revalidatePath } from "next/cache";
import { requestDb } from "@/lib/db/server";
import { toActionError, type ActionResult } from "@/lib/rpc";
import { asUser } from "@/server/trainee";
import { isUuid } from "@/lib/uuid";
import type { Mention } from "./mentions";

/** Idempotent send: the client generates the message id once per draft, so a retry never duplicates. */
export async function sendMessage(relationshipId: string, clientMessageId: string, body: string, mentions: Pick<Mention, "kind" | "id">[] = []): Promise<ActionResult<null>> {
  const text = body.trim();
  if (!text || text.length > 4000) return { ok: false, code: "invalid_message", message: "ההודעה ריקה או ארוכה מדי (עד 4000 תווים)." };
  if (!/^[0-9a-f-]{36}$/.test(relationshipId) || !/^[0-9a-f-]{36}$/.test(clientMessageId)) return { ok: false, code: "invalid", message: "בקשה לא תקינה." };
  if (mentions.length > 10) return toActionError({ message: "too_many_mentions" });
  const storeDb = await requestDb();
  const { error } = await storeDb.rpc("send_chat_message_v1", { p_relationship_id: relationshipId, p_client_message_id: clientMessageId, p_body: text, p_mentions: mentions.map(({ kind, id }) => ({ kind, id })) });
  if (error) return toActionError(error);
  revalidatePath("/coach/messages");
  revalidatePath(`/coach/messages/${relationshipId}`);
  revalidatePath("/app/messages");
  return { ok: true, data: null };
}

/** What was written about exercises lately, workouts of the last and the coming two weeks, and the exercises this conversation may point to. */
export async function mentionOptions(relationshipId: string): Promise<ActionResult<Mention[]>> {
  if (!isUuid(relationshipId)) return toActionError({ message: "relationship_unavailable" });
  try {
    const { rows } = await asUser((db) => db.query<Mention>(`
      (select 'note' kind,n.id,n.exercise_name title,to_char(n.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') "at",n.body "text"
       from exercise_notes n where n.relationship_id=$1 order by n.created_at desc,n.id limit 30)
      union all
      (select 'workout',w.id,coalesce(t.item->>'name','אימון '||w.workout_key,'אימון פרונטלי'),
         to_char(w.scheduled_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),null
       from calendar_workouts w left join program_assignments a on a.id=w.assignment_id
       left join program_versions v on (v.program_id,v.version)=(a.program_id,a.program_version)
       left join lateral (select item from jsonb_array_elements(v.workouts) item where item->>'key'=w.workout_key limit 1) t on true
       where w.relationship_id=$1 and w.state<>'cancelled' and w.scheduled_at between now()-interval '14 days' and now()+interval '14 days'
       order by abs(extract(epoch from w.scheduled_at-now())),w.id limit 30)
      union all
      (select 'exercise',e.id,e.name,null,null from exercises e
       where or_private.relationship_can_mention_exercise($1,e.id) order by e.name,e.id limit 400)`, [relationshipId]));
    return { ok: true, data: rows };
  } catch (error) { return toActionError(error as { code?: string; message?: string }); }
}

/** The same private message to each chosen client. The batch id makes a repeated request safe. */
export async function sendToMany(batch: string, relationshipIds: string[], body: string): Promise<ActionResult<number>> {
  const text = body.trim();
  if (!text || text.length > 4000) return toActionError({ message: "invalid_message" });
  if (!isUuid(batch) || !relationshipIds.length || !relationshipIds.every(isUuid)) return toActionError({ message: "invalid_recipients" });
  try {
    const sent = await asUser(async (db) => (await db.query<{ sent: number }>("select or_private.send_chat_to_many($1,$2::uuid[],$3) sent", [batch, relationshipIds, text])).rows[0].sent);
    revalidatePath("/coach/messages", "layout");
    revalidatePath("/app/messages");
    return { ok: true, data: sent };
  } catch (error) { return toActionError(error as { code?: string; message?: string }); }
}
