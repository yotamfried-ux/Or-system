import { measurements, scales } from "./questions";

export type Submitted = {
  weight_kg: number | null; average_steps: number | null; protein_grams: number | null; measurements: unknown; scores: unknown;
  worked: string | null; challenge: string | null; outlook: string | null; protein_goal: string | null; preparation: string | null; pain: boolean | null; pain_notes: string | null;
};

/** What was sent, in the order of the form. Questions that were left empty are not listed. */
export function Answers({ c }: { c: Submitted }) {
  const sizes = (c.measurements ?? {}) as Record<string, number | null>, scores = (c.scores ?? {}) as Record<string, number>;
  const facts: [string, number | null, string][] = [["משקל בוקר בצום", c.weight_kg, "ק״ג"], ["ממוצע צעדים ביום", c.average_steps, ""], ["חלבון ממוצע ביום", c.protein_grams, "גרם"],
    ...measurements.map(([k, label]): [string, number | null, string] => [label.replace(" (לפי הצורך)", ""), sizes[k] ?? null, "ס״מ"])];
  const words: [string, string | null][] = [["מה עבד טוב?", c.worked], ["מה צריך שיפור?", c.challenge], ["מבט קדימה", c.outlook], ["חלבון יומי · האם עמדת ביעד?", c.protein_goal], ["הכנה למעקב", c.preparation],
    ["כאב חריג, אי־נוחות או פציעה", c.pain ? c.pain_notes || "כן" : "לא"]];
  return (
    <section className="panel stack" aria-labelledby="ck-sent">
      <h2 id="ck-sent">מה ענית</h2>
      <dl className="ck-sent">
        {facts.map(([label, value, unit]) => value !== null && <div key={label}><dt>{label}</dt><dd><bdi className="num">{new Intl.NumberFormat("he-IL", { maximumFractionDigits: 1 }).format(value)}</bdi> {unit}</dd></div>)}
        {scales.map(([k, label]) => scores[k] && <div key={k}><dt>{label}</dt><dd><bdi className="num">{scores[k]}</bdi> מתוך 5</dd></div>)}
      </dl>
      <dl className="stack-sm">{words.map(([label, text]) => text?.trim() && <div key={label}><dt className="ck-sent__q">{label}</dt><dd className="ck-sent__a" dir="auto">{text}</dd></div>)}</dl>
    </section>
  );
}
