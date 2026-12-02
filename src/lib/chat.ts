import "server-only";
import { supabaseServer } from "./supabase/server";
import { must } from "./supabase/must";

export type ChatMessage = { id: string; body: string; createdAt: string; mine: boolean };

/** Last N messages of one relationship (RLS: only the two parties), oldest first for display. */
export async function loadThread(relationshipId: string, userId: string, limit = 80): Promise<ChatMessage[]> {
  const supabase = await supabaseServer();
  const rows = must(await supabase.from("chat_messages").select("id, body, created_at, sender_id").eq("relationship_id", relationshipId).order("created_at", { ascending: false }).limit(limit), true) ?? [];
  return rows.reverse().map((r) => ({ id: r.id, body: r.body, createdAt: r.created_at, mine: r.sender_id === userId }));
}

/** Coach inbox: latest message per relationship. */
export async function loadInbox(relationshipIds: string[], userId: string) {
  if (!relationshipIds.length) return new Map<string, ChatMessage>();
  const supabase = await supabaseServer();
  const rows = must(await supabase.from("chat_messages").select("id, body, created_at, sender_id, relationship_id").in("relationship_id", relationshipIds).order("created_at", { ascending: false }).limit(500), true) ?? [];
  const m = new Map<string, ChatMessage>();
  for (const r of rows) if (!m.has(r.relationship_id)) m.set(r.relationship_id, { id: r.id, body: r.body, createdAt: r.created_at, mine: r.sender_id === userId });
  return m;
}
