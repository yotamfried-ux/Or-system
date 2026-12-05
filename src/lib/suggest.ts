/** Rule-based workout-edit suggestions for the coach (Or's feedback: "suggest a workout edit from the chat when the
 *  trainee reports pain or difficulty"). Deterministic keyword rules, no external AI: health text never leaves the system.
 *  The coach decides; nothing is changed automatically. */
export type Signal = { kind: "pain" | "difficulty"; area: string | null; quote: string; at: string; source: "chat" | "pain_report" };
export type Source = { body: string; at: string; source: "chat" | "pain_report" };

// Body area words -> exercise library categories (the "אזור בגוף" field).
export const AREAS: { area: string; words: RegExp; categories: string[] }[] = [
  { area: "ברך", words: /ברכ(?:י|יים|ה)?|ברך/, categories: ["רגליים"] },
  { area: "גב תחתון", words: /גב תחתון|גב התחתון|מותני/, categories: ["גב תחתון וירך אחורית", "גב"] },
  { area: "גב", words: /(?:^|[^א-ת])(?:ה?גב)(?:[^א-ת]|$)/, categories: ["גב", "גב תחתון וירך אחורית"] },
  { area: "כתף", words: /כתפ(?:יים|י|ה)?|כתף/, categories: ["כתפיים", "חזה"] },
  { area: "ירך", words: /ירכ(?:יים|י|ה)?|ירך|מפשע/, categories: ["רגליים", "ישבן"] },
  { area: "מרפק / שורש כף היד", words: /מרפק|שורש כף|פרק כף|אמה/, categories: ["חזה", "כתפיים", "גב"] },
  { area: "צוואר", words: /צוואר|עורף/, categories: ["כתפיים", "גב"] },
];
const PAIN = /כא(?:ב|בים)|כוא(?:ב|בת|בים)|כאוב|נתפס|נתפסה|נתקע|דוקר|צורב|נפוח|לוחץ\s+לי|פציעה|נפצע/;
const HARD = /קשה\s+(?:לי|מדי|מאוד)|כבד\s+מדי|לא\s+מצליח(?:ה)?|לא\s+הצלחתי|לא\s+סוגר(?:ת)?|תשוש(?:ה)?|גמור(?:ה)?\s+מה/;

export function detectSignals(sources: Source[]): Signal[] {
  const out: Signal[] = [];
  for (const s of sources) {
    const text = s.body.replace(/\s+/g, " ").trim(); if (!text) continue;
    const pain = s.source === "pain_report" || PAIN.test(text); const hard = !pain && HARD.test(text);
    if (!pain && !hard) continue;
    const area = AREAS.find((a) => a.words.test(text))?.area ?? null;
    out.push({ kind: pain ? "pain" : "difficulty", area, quote: text.length > 160 ? text.slice(0, 157) + "…" : text, at: s.at, source: s.source });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

export type LibraryExercise = { id: string; name: string; category: string; alternatives: { id: string; name: string }[] };
export type Suggestion = { signal: Signal; swaps: { from: string; to: string }[]; advice: string };

export function suggestEdits(signals: Signal[], library: LibraryExercise[]): Suggestion[] {
  const seen = new Set<string>();
  return signals.filter((s) => { const k = `${s.kind}|${s.area}`; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 3).map((signal) => {
    const cats = AREAS.find((a) => a.area === signal.area)?.categories ?? [];
    const swaps = library.filter((e) => cats.includes(e.category) && e.alternatives.length).flatMap((e) => e.alternatives.map((a) => ({ from: e.name, to: a.name }))).slice(0, 3);
    const where = signal.area ? ` באזור ה${signal.area}` : "";
    const advice = signal.kind === "pain"
      ? `לבדוק מול המתאמן/ת את הכאב${where} לפני האימון הבא. אפשר להחליף תרגילים שמעמיסים על האזור, להקטין טווח או משקל, ואם הכאב חד או נמשך — להפנות לבדיקה.`
      : `התרגול מרגיש קשה מדי${where}. אפשר להוריד משקל או מספר חזרות בתרגילים הרלוונטיים, להוסיף מנוחה, או לבחור גרסה קלה יותר.`;
    return { signal, swaps, advice };
  });
}
