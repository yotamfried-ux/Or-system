import "server-only";
import { withRequestContext } from "./cloudsql-client";
import { detectSignals, suggestEdits, type Suggestion } from "./suggest";

const toIso = (v: Date | string): string => (v instanceof Date ? v.toISOString() : v);

/** Last 14 days of the trainee's own chat messages + pain reports -> rule-based edit suggestions for the coach. */
export async function workoutSuggestions(relationshipId: string, coachId: string): Promise<Suggestion[]> {
  const since = new Date(Date.now() - 14 * 86_400_000).toISOString();
  return withRequestContext({ uid: coachId, role: "authenticated" }, async (client) => {
    const [msgs, pains, exs, alts] = await Promise.all([
      client.query<{ body: string; created_at: Date | string; sender_id: string }>(
        "select body, created_at, sender_id from chat_messages where relationship_id = $1 and sender_id != $2 and created_at >= $3 order by created_at desc limit 60",
        [relationshipId, coachId, since],
      ),
      client.query<{ notes: string; created_at: Date | string }>(
        "select notes, created_at from pain_reports where relationship_id = $1 and created_at >= $2 order by created_at desc limit 20",
        [relationshipId, since],
      ),
      client.query<{ id: string; name: string; category: string }>(
        "select id, name, category from exercises where archived_at is null",
      ),
      client.query<{ exercise_id: string; alternative_id: string }>(
        "select exercise_id, alternative_id from exercise_alternatives",
      ),
    ]);
    const signals = detectSignals([
      ...msgs.rows.map((m) => ({ body: m.body, at: toIso(m.created_at), source: "chat" as const })),
      ...pains.rows.map((p) => ({ body: p.notes, at: toIso(p.created_at), source: "pain_report" as const })),
    ]);
    if (!signals.length) return [];
    const name = new Map(exs.rows.map((e) => [e.id, e.name]));
    const library = exs.rows.map((e) => ({ id: e.id, name: e.name, category: e.category,
      alternatives: alts.rows.filter((a) => a.exercise_id === e.id && name.has(a.alternative_id)).map((a) => ({ id: a.alternative_id, name: name.get(a.alternative_id)! })) }));
    return suggestEdits(signals, library);
  });
}
