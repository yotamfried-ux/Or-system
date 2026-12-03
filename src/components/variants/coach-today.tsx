import Link from "next/link";
import { HandledButton } from "@/app/(coach)/coach/handled-button";
import { Icon } from "@/components/ui/icons";
import { dayShort, formatDate, formatTime } from "@/lib/dates";
import type { QueueItem } from "@/lib/coach";
import type { ClientRow } from "@/lib/clients";
import "@fontsource-variable/frank-ruhl-libre";
import "@fontsource-variable/rubik";
import "@fontsource/suez-one";
import "@fontsource-variable/assistant";
import "./coach-today.css";

type Agenda = { id: string; at: string; title: string; kind: "individual" | "group"; state: string; href: string }[];
type Snap = { planned: number; completed: number; partial: number; active: number; days: { date: string; planned: number; completed: number; partial: number; isToday: boolean; isPast: boolean }[] };
const stateWord: Record<string, string> = { done: "בוצע", partial: "חלקי", planned: "מתוכנן", missed: "לא בוצע", rest: "אין אימון" };
const cellState = (d: ClientRow["weekDays"][number]) => d.planned === 0 ? "rest" : d.done === d.planned ? "done" : d.done + d.partial > 0 ? "partial" : d.past ? "missed" : "planned";

function Queue({ queue, className }: { queue: QueueItem[]; className: string }) {
  if (!queue.length) return <p className="vq-empty">אין כרגע משהו שמחכה לך. דיווחי כאב, שאלונים ומסגרות שמסתיימות יופיעו כאן.</p>;
  return (
    <ol className={className}>
      {queue.map((q) => (
        <li key={q.key} className={q.urgent ? "is-urgent" : ""}>
          <div className="vq-who">{q.urgent && <Icon name="alert" size={16} />}<b><bdi>{q.who}</bdi></b>{q.urgent && <span className="vq-tag">דחוף</span>}</div>
          <p className="vq-what">{q.what}</p>
          <div className="vq-act"><Link className={`btn btn--sm ${q.urgent ? "btn--strong" : "btn--quiet"}`} href={q.href}>{q.action}</Link>{q.notificationIds.length > 0 && !q.urgent && <HandledButton ids={q.notificationIds} />}</div>
        </li>
      ))}
    </ol>
  );
}

function Timeline({ agenda }: { agenda: Agenda }) {
  if (!agenda.length) return <p className="vq-empty">אין מפגשים מתוכננים להיום.</p>;
  return <ol className="vb-tl">{agenda.map((e) => <li key={e.id} className={`is-${e.state}`}><time className="num" dateTime={e.at}>{formatTime(e.at)}</time><Link href={e.href}>{e.title}</Link><span>{e.kind === "group" ? "קבוצתי" : "אישי"}{e.state === "completed" ? " · בוצע" : e.state === "in_progress" ? " · בביצוע" : ""}</span></li>)}</ol>;
}

/** Week chart: planned (sky) vs done (ink) vs partial (lilac) per day, RTL (Sunday on the right). Numbers are in the visible labels. */
function WeekChart({ days }: { days: Snap["days"] }) {
  const max = Math.max(1, ...days.map((d) => d.planned)); const W = 700, H = 150, T = 30, bw = 56, gap = (W - 7 * bw) / 6; // T: headroom so the tallest bar's label is not clipped
  return (
    <figure className="vb-chart">
      <svg viewBox={`0 ${-T} ${W} ${H + 40 + T}`} role="img" aria-label={days.map((d) => `${dayShort(d.date)}: ${d.planned} מתוכננים, ${d.completed} בוצעו${d.partial ? `, ${d.partial} חלקי` : ""}`).join("; ")}>
        {days.map((d, i) => { const x = W - bw - i * (bw + gap); const h = (d.planned / max) * H; const hd = (d.completed / max) * H; const hp = (d.partial / max) * H;
          return <g key={d.date}>
            {d.isToday && <rect x={x - 8} y={-T} width={bw + 16} height={H + 40 + T} rx="10" fill="rgba(255,200,58,.18)" />}
            <rect x={x} y={H - h} width={bw} height={Math.max(h, 2)} rx="6" fill="var(--sky)" />
            <rect x={x} y={H - hd} width={bw} height={hd} rx="6" fill="var(--ink)" />
            {hp > 0 && <rect x={x} y={H - hd - hp} width={bw} height={hp} fill="var(--lilac-2)" />}
            <text x={x + bw / 2} y={H - h - 8} textAnchor="middle" className="vb-chart__n">{d.planned ? `${d.completed}/${d.planned}` : ""}</text>
            <text x={x + bw / 2} y={H + 26} textAnchor="middle" className="vb-chart__d">{dayShort(d.date)}</text>
          </g>; })}
      </svg>
    </figure>
  );
}

/** One heatmap glyph: shape carries the state (filled / half / ring / hatched / dash); the word is in the adjacent sr-only text. */
function Cell({ st }: { st: string }) {
  return (
    <svg className="vb-cellsvg" viewBox="0 0 28 28" aria-hidden="true" focusable="false">
      {st === "done" && <rect x="2" y="2" width="24" height="24" rx="6" fill="var(--ink)" />}
      {st === "partial" && <><rect x="2" y="2" width="24" height="24" rx="6" fill="var(--lilac)" /><path d="M14 2h6a6 6 0 0 1 6 6v12a6 6 0 0 1-6 6h-6z" fill="var(--ink)" /></>}
      {st === "planned" && <rect x="3" y="3" width="22" height="22" rx="6" fill="var(--sky)" stroke="var(--sky-2)" strokeWidth="2" />}
      {st === "missed" && <><rect x="3" y="3" width="22" height="22" rx="6" fill="none" stroke="var(--line-strong)" strokeWidth="1.5" /><path d="M7 21 21 7" stroke="var(--ink-3)" strokeWidth="2" /></>}
      {st === "rest" && <path d="M10 14h8" stroke="var(--line-strong)" strokeWidth="2" />}
    </svg>
  );
}

/** H-B work table: client × day heatmap. Each cell = shape + an accessible word; the row ends with the count. */
function Heatmap({ rows, days }: { rows: ClientRow[]; days: Snap["days"] }) {
  return (
    <table className="vb-heat">
      <caption className="sr-only">ביצוע אימונים השבוע לפי מתאמנת ויום</caption>
      <thead><tr><th scope="col">מתאמנת</th>{days.map((d) => <th key={d.date} scope="col" className={d.isToday ? "is-today" : ""}>{dayShort(d.date)}<small className="num">{Number(d.date.slice(8))}</small></th>)}<th scope="col">השבוע</th></tr>

      </thead>
      <tbody>{rows.map((r) => (
        <tr key={r.relationshipId}>
          <th scope="row"><Link href={`/coach/clients/${r.relationshipId}`}><bdi>{r.name}</bdi></Link>{r.signals.some((s) => s.key === "pain") && <span className="vb-flag"><Icon name="alert" size={14} />כאב</span>}</th>
          {r.weekDays.map((d) => { const st = cellState(d); return <td key={d.date} className={d.today ? "is-today" : ""}><Cell st={st} /><span className="sr-only">{stateWord[st]}</span></td>; })}
          <td className="num">{r.weekDone}/{r.weekPlanned}</td>
        </tr>))}</tbody>
    </table>
  );
}

export function CoachTodayAlt({ v, name, queue, agenda, snap, rows }: { v: "a" | "b" | "c"; name: string; queue: QueueItem[]; agenda: Agenda; snap: Snap; rows: ClientRow[] }) {
  const urgent = queue.filter((q) => q.urgent).length;
  if (v === "a" || v === "b") return (
    <div className="vb-desk">
      <header className="vb-desk__head">
        <div><p className="num">{formatDate(new Date())}</p><h1>בוקר טוב{name ? `, ${name}` : ""}</h1></div>
        <div className="row"><Link className="btn btn--quiet" href="/coach/clients?invite=1"><Icon name="plus" />הזמנת מתאמנת</Link><Link className="btn btn--primary" href="/coach/calendar?new=1"><Icon name="calendar" />שיבוץ אימון</Link></div>
      </header>
      <p className="vb-strip">
        <a href="#queue" className={urgent ? "is-urgent" : ""}><b className="num">{urgent}</b> דחוף לטיפול</a>
        <a href="#today"><b className="num">{agenda.length}</b> מפגשים היום</a>
        <a href="#week"><b className="num">{snap.completed}/{snap.planned}</b> אימונים בוצעו השבוע{snap.partial ? ` · ${snap.partial} חלקי` : ""}</a>
        <Link href="/coach/clients?f=all"><b className="num">{snap.active}</b> מתאמנות פעילות</Link>
      </p>
      <div className="vb-desk__grid">
        <section id="week" aria-labelledby="w-t" className="vb-desk__main"><div className="vt-sec__h"><h2 id="w-t">השבוע</h2><Link href="/coach/clients">לכל הלקוחות</Link></div><WeekChart days={snap.days} /><Heatmap rows={rows} days={snap.days} />
          <p className="vb-legend" aria-hidden="true"><span><i className="vb-cell is-done" />בוצע</span><span><i className="vb-cell is-partial" />חלקי</span><span><i className="vb-cell is-planned" />מתוכנן</span><span><i className="vb-cell is-missed" />לא בוצע</span><span><i className="vb-cell is-rest" />אין אימון</span></p></section>
        <aside className="vb-desk__side">
          <section id="queue" aria-labelledby="q-t"><div className="vt-sec__h"><h2 id="q-t">דורש את תשומת ליבך</h2><span className="num">{queue.length}</span></div><Queue queue={queue} className="vb-queue" /></section>
          <section id="today" aria-labelledby="a-t"><div className="vt-sec__h"><h2 id="a-t">היום</h2><Link href="/coach/calendar">ללוח השנה</Link></div><Timeline agenda={agenda} /></section>
        </aside>
      </div>
    </div>
  );
  return (
    <div className="vc-desk">
      <header className="vc-desk__head">
        <div><p className="num">{formatDate(new Date())}</p><h1>בוקר טוב{name ? `, ${name}` : ""}</h1></div>
        <div className="row"><Link className="btn btn--quiet" href="/coach/clients?invite=1"><Icon name="plus" />הזמנת מתאמנת</Link><Link className="btn btn--primary" href="/coach/calendar?new=1"><Icon name="calendar" />שיבוץ אימון</Link></div>
      </header>
      <div className="vc-desk__cols">
        <section id="queue" className="vc-col" aria-labelledby="q-t"><div className={`vc-band ${urgent ? "is-urgent" : "is-calm"}`}><h2 id="q-t">דורש טיפול</h2><span className="vc-band__n num">{queue.length}</span></div><Queue queue={queue} className="vc-queue" /></section>
        <section id="today" className="vc-col" aria-labelledby="a-t"><div className="vc-band is-sky"><h2 id="a-t">היום</h2><span className="vc-band__n num">{agenda.length}</span></div><Timeline agenda={agenda} /><Link className="vc-more" href="/coach/calendar">ללוח השנה</Link></section>
        <section id="week" className="vc-col" aria-labelledby="w-t"><div className="vc-band is-peri"><h2 id="w-t">השבוע</h2><span className="vc-band__n num">{snap.completed}/{snap.planned}</span></div>
          <ol className="vc-days">{snap.days.map((d) => <li key={d.date} className={d.isToday ? "is-today" : ""}><b>{dayShort(d.date)}</b><span>{d.planned === 0 ? "אין אימונים" : `${d.planned} ${d.planned === 1 ? "אימון" : "אימונים"}${d.completed ? ` · ${d.completed} בוצע` : ""}${d.partial ? ` · ${d.partial} חלקי` : ""}`}</span></li>)}</ol>
          <p className="vc-more"><Link href="/coach/clients?f=all">{snap.active} מתאמנות פעילות</Link></p></section>
      </div>
    </div>
  );
}
