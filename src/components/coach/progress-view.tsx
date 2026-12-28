import Link from "next/link";
import { Icon } from "@/components/ui/icons";
import { Meter } from "@/components/ui/meter";
import { MetricView } from "@/components/ui/metric-view";
import { localDate } from "@/lib/dates";
import { changeText, dateText, METRICS, numberText, seriesOf, TAPE, withUnit, type MetricKey, type MetricRow } from "@/lib/measurements";
import { comparedWith, strengthOf, strengthText } from "@/lib/progress";
import { progressOf, type Note } from "@/server/coach-progress";
import { strengthMonths } from "@/server/strength";
import "./progress-view.css";

const OPEN = 4;

function Change({ rows, metric, label }: { rows: MetricRow[]; metric: MetricKey; label: string }) {
  const points = seriesOf(rows, metric), last = points.at(-1), then = comparedWith(points);
  return <div className="cpv-n"><dt>{label}</dt><dd>{last
    ? <><b className="num"><bdi>{numberText(last.value)}</bdi> <small>{METRICS.find((m) => m.key === metric)!.unit}</small></b>
      <span>{then ? <>{changeText(metric, last.value, then.value)} מאז {dateText(then.date)}</> : <>ב־{dateText(last.date)}</>}</span></>
    : <><b className="cpv-none">אין</b><span>עוד לא נרשם</span></>}</dd></div>;
}

const NoteList = ({ id, notes }: { id: string; notes: Note[] }) => <ul className="cpv-notes">{notes.map((n, i) => <li key={i} className={n.pain ? "is-urgent" : undefined}>
  <p>{n.text}</p><span className="meta">{n.pain && <Icon name="alert" size={14} />}{n.from} · {dateText(n.on)}</span>
  {n.note && <Link className="btn btn--sm btn--quiet" href={`/coach/messages/${id}?note=${n.note}`}>תשובה<span className="sr-only"> להערה על {n.from}</span></Link>}</li>)}</ul>;

/** The progress of one trainee in one screen: three numbers, the line over time, the tape, the weights, and what was written. */
export async function ProgressView({ id }: { id: string }) {
  const [{ rows, kept, notes }, months] = await Promise.all([progressOf(id), strengthMonths(id)]);
  const today = localDate(new Date()), strength = strengthOf(months);
  const tape = TAPE.filter((m) => seriesOf(rows, m.key).length > 0);
  return (
    <div className="cpv">
      <dl className="cpv-top" aria-label="המספרים החשובים">
        <Change rows={rows} metric="weight" label="משקל" />
        <Change rows={rows} metric="waist" label="היקף מותן" />
        <div className="cpv-n cpv-n--wide"><dt>התמדה בארבעה שבועות</dt><dd>{kept.due
          ? <><b className="num"><bdi>{Math.round(100 * kept.done / kept.due)}%</bdi></b><Meter {...kept} /><span><bdi className="num">{kept.done}</bdi> מתוך <bdi className="num">{kept.due}</bdi> אימונים</span></>
          : <><b className="cpv-none">אין</b><span>לא היו אימונים בארבעת השבועות האחרונים</span></>}</dd></div>
      </dl>
      <section className="panel cpv-line" aria-labelledby="cpv-l"><h2 id="cpv-l">לאורך זמן</h2>
        {rows.length ? <MetricView title="לאורך זמן" series={Object.fromEntries(METRICS.map((m) => [m.key, seriesOf(rows, m.key)]))} />
          : <p className="muted">עוד אין מדידות. כל מדידה שתירשם תופיע כאן.</p>}</section>
      <div className="cpv-side">
        <section className="panel" aria-labelledby="cpv-t"><h2 id="cpv-t">היקפים</h2>
          {tape.length === 0 ? <p className="muted">עוד לא נמדדו היקפים.</p> : <ul className="cpv-rows">{tape.map((m) => {
            const points = seriesOf(rows, m.key), last = points.at(-1)!, then = comparedWith(points);
            return <li key={m.key}><span>{m.label}</span><b><bdi>{withUnit(m.key, last.value)}</bdi></b><span className="meta">{then ? `${changeText(m.key, last.value, then.value)} מאז ${dateText(then.date)}` : `ב־${dateText(last.date)}`}</span></li>;
          })}</ul>}</section>
        <section className="panel" aria-labelledby="cpv-s"><h2 id="cpv-s">משקלים בתרגילים</h2>
          {strength.length === 0 ? <p className="muted">עוד לא נרשמו משקלים באימונים.</p> : <>
            <Strengths items={strength.slice(0, 6)} today={today} />
            {strength.length > 6 && <details className="ct-more"><summary>עוד <bdi className="num">{strength.length - 6}</bdi></summary><Strengths items={strength.slice(6)} today={today} /></details>}</>}</section>
      </div>
      <section className="panel cpv-said" aria-labelledby="cpv-w"><h2 id="cpv-w">מה נכתב לך</h2>
        {notes.length === 0 ? <p className="muted">הערות על תרגילים, ממדידות, משאלונים ומדיווחי כאב יופיעו כאן.</p> : <>
          <NoteList id={id} notes={notes.slice(0, OPEN)} />
          {notes.length > OPEN && <details className="ct-more"><summary>עוד <bdi className="num">{notes.length - OPEN}</bdi></summary><NoteList id={id} notes={notes.slice(OPEN)} /></details>}</>}</section>
    </div>
  );
}

const Strengths = ({ items, today }: { items: ReturnType<typeof strengthOf>; today: string }) => <ul className="cpv-rows">{items.map((s) =>
  <li key={s.id}><span>{s.name}</span><b><bdi>{numberText(s.weight)} ק״ג</bdi></b><span className="meta">{strengthText(s, today)}</span></li>)}</ul>;
