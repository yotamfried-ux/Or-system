import "server-only";
import { supabaseServer } from "./supabase/server";
import { detectSignals, suggestEdits, type Suggestion } from "./suggest";

/** Last 14 days of the trainee's own chat messages + pain reports -> rule-based edit suggestions for the coach. */
export async function workoutSuggestions(relationshipId: string, coachId: string): Promise<Suggestion[]> {
  const supabase = await supabaseServer();
  const since = new Date(Date.now() - 14 * 86_400_000).toISOString();
  const [msgs, pains, exs, alts] = await Promise.all([
    supabase.from("chat_messages").select("body, created_at, sender_id").eq("relationship_id", relationshipId).neq("sender_id", coachId).gte("created_at", since).order("created_at", { ascending: false }).limit(60),
    supabase.from("pain_reports").select("notes, created_at").eq("relationship_id", relationshipId).gte("created_at", since).order("created_at", { ascending: false }).limit(20),
    supabase.from("exercises").select("id, name, category").is("archived_at", null),
    supabase.from("exercise_alternatives").select("exercise_id, alternative_id"),
  ]);
  if (msgs.error || pains.error || exs.error || alts.error) return [];
  const signals = detectSignals([
    ...(msgs.data ?? []).map((m) => ({ body: m.body, at: m.created_at, source: "chat" as const })),
    ...(pains.data ?? []).map((p) => ({ body: p.notes, at: p.created_at, source: "pain_report" as const })),
  ]);
  if (!signals.length) return [];
  const name = new Map((exs.data ?? []).map((e) => [e.id, e.name]));
  const library = (exs.data ?? []).map((e) => ({ id: e.id, name: e.name, category: e.category,
    alternatives: (alts.data ?? []).filter((a) => a.exercise_id === e.id && name.has(a.alternative_id)).map((a) => ({ id: a.alternative_id, name: name.get(a.alternative_id)! })) }));
  return suggestEdits(signals, library);
}
