import "server-only";
import { clampLimit, DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT } from "./coach";
import { requestDb } from "./db/server";
import { must } from "./db/must";

export type ChatMessage = { id: string; body: string; createdAt: string; mine: boolean };

/** Last N messages of one relationship (RLS: only the two parties), oldest first for display. */
export async function loadThread(
  relationshipId: string,
  userId: string,
  limit = DEFAULT_PAGE_LIMIT,
  opts?: { before?: string },
): Promise<ChatMessage[]> {
  const safeLimit = clampLimit(limit, DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT);
  const storeDb = await requestDb();
  let query = storeDb
    .from("chat_messages")
    .select("id, body, created_at, sender_id")
    .eq("relationship_id", relationshipId);
  if (opts?.before) {
    query = query.lt("created_at", opts.before);
  }
  const rows = must(await query.order("created_at", { ascending: false }).limit(safeLimit), true) ?? [];
  return rows.reverse().map((r) => ({ id: r.id, body: r.body, createdAt: r.created_at, mine: r.sender_id === userId }));
}

/** Coach inbox: latest message per relationship, capped to MAX_PAGE_LIMIT. */
export async function loadInbox(relationshipIds: string[], userId: string, limit = MAX_PAGE_LIMIT) {
  if (!relationshipIds.length) return new Map<string, ChatMessage>();
  const safeLimit = clampLimit(limit, MAX_PAGE_LIMIT, MAX_PAGE_LIMIT);
  const scopedIds = relationshipIds.slice(0, MAX_PAGE_LIMIT);
  const storeDb = await requestDb();
  const rows = must(
    await storeDb
      .from("chat_messages")
      .select("id, body, created_at, sender_id, relationship_id")
      .in("relationship_id", scopedIds)
      .order("created_at", { ascending: false })
      .limit(safeLimit),
    true,
  ) ?? [];
  const m = new Map<string, ChatMessage>();
  for (const r of rows) if (!m.has(r.relationship_id)) m.set(r.relationship_id, { id: r.id, body: r.body, createdAt: r.created_at, mine: r.sender_id === userId });
  return m;
}
