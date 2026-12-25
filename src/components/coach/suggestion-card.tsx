import Link from "next/link";
import type { Suggestion } from "@/lib/suggest";
import { formatShortDate } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import "./suggestion-card.css";

/** Coach-only card. The rules suggest; the coach decides and edits the program herself. */
export function SuggestionCard({ items, relationshipId }: { items: Suggestion[]; relationshipId: string }) {
  if (!items.length) return null;
  return (
    <details className="sg fold">
      <summary><span className="sg__icon" aria-hidden="true"><Icon name="info" size={18} /></span><span className="fold__t">הצעה לעריכת אימון</span><span className="fold__v">לפי {items[0].signal.source === "pain_report" ? "דיווח כאב" : "הודעה בצ׳אט"}{items[0].signal.area ? ` · ${items[0].signal.area}` : ""}</span></summary>
      <div className="fold__in stack-sm">
      <p className="meta">ההצעה מבוססת על מילות מפתח בעד 60 הודעות ו־20 דיווחים אחרונים מ־14 הימים האחרונים. ההחלטה שלך.</p>
      <ul className="sg__list">{items.map((s, i) => (
        <li key={i} className={`sg__item sg__item--${s.signal.kind === "pain" ? "alert" : "note"}`}>
          <p className="sg__quote"><span className="sg__kind">{s.signal.kind === "pain" ? "כאב" : "קושי"}{s.signal.area ? ` · ${s.signal.area}` : ""}</span> “{s.signal.quote}” <span className="meta">· {s.signal.source === "pain_report" ? "דיווח כאב" : "בצ׳אט"} · <bdi className="num">{formatShortDate(s.signal.at)}</bdi></span></p>
          <p>{s.advice}</p>
          {s.swaps.length > 0 && <p className="sg__swaps">חלופות מהמאגר לבדיקה · {s.swaps.map((w, j) => <span key={j} className="sg__swap"><b>{w.from}</b> ← <b>{w.to}</b></span>)}</p>}
        </li>))}</ul>
      <div className="row"><Link className="btn btn--sm btn--quiet" href={`/coach/clients/${relationshipId}?tab=training`}><Icon name="edit" size={16} />לאימונים של המתאמן/ת</Link><Link className="btn btn--sm btn--ghost" href={`/coach/programs/for/${relationshipId}`}>לתוכנית</Link></div>
      </div>
    </details>
  );
}
