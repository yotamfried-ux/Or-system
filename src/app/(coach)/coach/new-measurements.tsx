import Link from "next/link";
import { Icon } from "@/components/ui/icons";
import { timeAgo } from "@/lib/dates";
import { METRICS, seriesOf, withUnit } from "@/lib/measurements";
import type { Measured } from "@/server/coach-progress";

/** Who measured in the last seven days, with the numbers themselves. A press opens the whole progress. */
export function NewMeasurements({ items }: { items: Measured[] }) {
  if (!items.length) return null;
  return <section className="panel ct-new" aria-labelledby="new-t">
    <div className="panel-title"><h2 id="new-t">מדידות חדשות</h2><Link href="/coach/progress" className="ct-go">להתקדמות</Link></div>
    <ul>{items.map((m) => {
      const said = METRICS.flatMap((k) => { const v = seriesOf([m], k.key).at(-1)?.value; return v === undefined ? [] : [`${k.label} ${withUnit(k.key, v)}`]; });
      return <li key={m.id}><Link href={`/coach/progress?c=${m.id}`}><b><bdi>{m.name}</bdi> <span className="meta">{timeAgo(m.at)}</span></b><Icon name="arrow" size={18} />
        <span>{said.slice(0, 3).join(" · ") || "הערה בלי מספרים"}{said.length > 3 && ` ועוד ${said.length - 3}`}</span></Link></li>;
    })}</ul>
  </section>;
}
