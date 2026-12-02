import "server-only";
import { supabaseServer } from "./supabase/server";
import { must } from "./supabase/must";

export type HealthContent = { id: string; title: string; questions: { id: string; text: string }[] };
export type TermsContent = { id: string; title: string; text: string; disclaimer?: string };

/** Active (approved) health content; null when no approved version exists (then the declaration cannot be signed). */
export async function activeHealth(): Promise<HealthContent | null> {
  const supabase = await supabaseServer();
  const rows = must(await supabase.from("content_versions").select("id, content, approved_at, version").eq("kind", "health").is("tier", null).not("approved_at", "is", null).lte("approved_at", new Date().toISOString()).order("version", { ascending: false }).limit(1), true) ?? [];
  const r = rows[0]; if (!r) return null;
  const c = r.content as { title: string; questions: { id: string; text: string }[] };
  return { id: r.id, title: c.title, questions: c.questions };
}

export async function activeTerms(tier: string): Promise<TermsContent | null> {
  const supabase = await supabaseServer();
  const rows = must(await supabase.from("content_versions").select("id, content, version").eq("kind", "terms").eq("tier", tier).not("approved_at", "is", null).lte("approved_at", new Date().toISOString()).order("version", { ascending: false }).limit(1), true) ?? [];
  const r = rows[0]; if (!r) return null;
  const c = r.content as { title: string; text: string; disclaimer?: string };
  return { id: r.id, ...c };
}
