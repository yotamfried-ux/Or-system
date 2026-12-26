import Link from "next/link";
import { Icon } from "@/components/ui/icons";
import { dayShort } from "@/lib/dates";
import type { ClientRow } from "@/lib/clients";

type Day = { date: string; isToday: boolean };
type St = "done" | "partial" | "planned" | "missed" | "rest";
const word: Record<St, string> = { done: "בוצע", partial: "חלקי", planned: "מתוכנן", missed: "לא בוצע", rest: "אין אימון" };
const stateOf = (d: ClientRow["weekDays"][number]): St => d.planned === 0 ? "rest" : d.done === d.planned ? "done" : d.done + d.partial > 0 ? "partial" : d.past ? "missed" : "planned";

/** One status glyph: the shape carries the state (filled / half / outline / crossed / dash); the word sits next to it for screen readers. */
function Cell({ st }: { st: St }) {
  return (
    <svg className="wm-cell" viewBox="0 0 28 28" aria-hidden="true" focusable="false">
      {st === "done" && <rect x="2" y="2" width="24" height="24" rx="7" fill="var(--ink)" />}
      {st === "partial" && <><rect x="2.75" y="2.75" width="22.5" height="22.5" rx="6.5" fill="var(--surface)" stroke="var(--ink)" strokeWidth="1.5" /><path d="M14 2.75h4.75a6.5 6.5 0 0 1 6.5 6.5v9.5a6.5 6.5 0 0 1-6.5 6.5H14z" fill="var(--ink)" /></>}
      {st === "planned" && <rect x="3" y="3" width="22" height="22" rx="7" fill="var(--sky)" stroke="var(--sky-2)" strokeWidth="2" />}
      {st === "missed" && <><rect x="3" y="3" width="22" height="22" rx="7" fill="none" stroke="var(--line-strong)" strokeWidth="1.5" /><path d="M8 20 20 8" stroke="var(--ink-3)" strokeWidth="2" strokeLinecap="round" /></>}
      {st === "rest" && <path d="M10 14h8" stroke="var(--line-strong)" strokeWidth="2" strokeLinecap="round" />}
    </svg>
  );
}

/** Coach week matrix (Or's pick from design B): trainee × day, status per cell, the week total at the row end. */
export function WeekMatrix({ rows, days }: { rows: ClientRow[]; days: Day[] }) {
  if (!rows.length) return <p className="muted">אין עדיין מתאמנים/ות פעילים/ות השבוע.</p>;
  return (
    <>
      <div className="wm-scroll">
        <table className="wm">
          <caption className="sr-only">ביצוע אימונים השבוע לפי מתאמן/ת ויום</caption>
          <thead><tr><th scope="col">מתאמן/ת</th>{days.map((d) => <th key={d.date} scope="col" className={d.isToday ? "is-today" : ""}>{dayShort(d.date)}<small className="num">{Number(d.date.slice(8))}</small></th>)}<th scope="col">השבוע</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.relationshipId}>
              <th scope="row"><Link href={`/coach/clients/${r.relationshipId}`}><bdi>{r.name}</bdi></Link>{r.pain && <span className="wm-alert"><Icon name="alert" size={14} />כאב</span>}</th>
              {r.weekDays.map((d) => { const st = stateOf(d); return <td key={d.date} className={d.today ? "is-today" : ""}><Cell st={st} /><span className="sr-only">{word[st]}</span></td>; })}
              <td className="num wm-total">{r.weekPlanned ? `${r.weekDone}/${r.weekPlanned}` : <><span aria-hidden="true">–</span><span className="sr-only">אין אימונים</span></>}</td>
            </tr>))}</tbody>
        </table>
      </div>
      <p className="wm-legend" aria-hidden="true">{(["done", "partial", "planned", "missed", "rest"] as St[]).map((s) => <span key={s}><Cell st={s} />{word[s]}</span>)}</p>
    </>
  );
}
