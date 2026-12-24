import "server-only";
import { asUser } from "@/server/trainee";
import { requestDb } from "./db/server";
import { must } from "./db/must";

export type HealthContent = { id: string; title: string; instructions?: string; questions: { id: string; text: string }[] };
export type TermsContent = { id: string; title: string; text: string; disclaimer?: string; agreement?: string };

/** Active (approved) health content; null when no approved version exists (then the declaration cannot be signed). */
export async function activeHealth(): Promise<HealthContent | null> {
  const storeDb = await requestDb();
  const rows = must(await storeDb.from("content_versions").select("id, content, approved_at, version").eq("kind", "health").is("tier", null).not("approved_at", "is", null).lte("approved_at", new Date().toISOString()).order("version", { ascending: false }).limit(1), true) ?? [];
  const r = rows[0]; if (!r) return null;
  const c = r.content as { title: string; instructions?: string; questions: { id: string; text: string }[] };
  return { id: r.id, title: c.title, instructions: typeof c.instructions==="string"?c.instructions:undefined, questions: c.questions };
}

export async function activeTerms(tier: string): Promise<TermsContent | null> {
  const storeDb = await requestDb();
  const rows = must(await storeDb.from("content_versions").select("id, content, version").eq("kind", "terms").eq("tier", tier).not("approved_at", "is", null).lte("approved_at", new Date().toISOString()).order("version", { ascending: false }).limit(1), true) ?? [];
  const r = rows[0]; if (!r) return null;
  const c = r.content as Omit<TermsContent, "id">;
  return { ...c, id: r.id };
}

/** Published documents that the trainee still has to sign. Someone who joined before they existed signs them on the next visit. */
export async function missingDocuments(relationshipId: string): Promise<{ health: boolean; terms: boolean }> {
  return asUser(async (db) => (await db.query<{ data: { health: boolean; terms: boolean } }>("select or_private.my_missing_documents($1) data", [relationshipId])).rows[0].data);
}
