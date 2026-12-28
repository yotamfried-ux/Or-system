import Link from "next/link";
import type { RecordItem, WorkoutRecord } from "@/server/coach-training";
import { formatDate, formatTime, workoutTime } from "@/lib/dates";
import { groupLabels, type GroupType } from "@/lib/programs/model";
import { amount as done, sharedNote, target, unit } from "@/lib/workout/measure";
import { Icon } from "@/components/ui/icons";
import { workoutState } from "../../calendar/state";
import { WorkoutReply } from "./workout-reply";
import "./workout-record.css";

const amount = (s: { weight: string | null; reps: number | null; seconds: number | null }) => <><bdi className="num">{s.weight === null ? "" : `${s.weight} ק״ג × `}{done(s) ?? "—"}</bdi>{s.seconds !== null && " שנ׳"}</>;

function Exercise({ item, open, answer }: { item: RecordItem; open: boolean; /** Where a note is answered. Null when the relationship has ended. */ answer: string | null }) {
  const shared = sharedNote(item.sets), finished = item.sets.filter((s) => s.completed).length;
  return <div className="wr-item">
    <h3>{item.name}</h3>
    <p className="meta">{finished === item.sets.length ? "כל הסטים בוצעו" : <><bdi className="num">{finished}</bdi> מתוך <bdi className="num">{item.sets.length}</bdi> סטים בוצעו</>}
      {item.instead && <> · במקום <bdi>{item.instead}</bdi></>}{item.bonus && " · תוספת אישית"}{item.groupType !== "regular" && ` · ${groupLabels[item.groupType as GroupType]}`}</p>
    {shared && <p className="meta wr-pain">בתוכנית: {shared}</p>}
    <table className="wr-sets"><caption className="sr-only">{item.name}: מתוכנן מול ביצוע</caption>
      <thead><tr><th scope="col">סט</th><th scope="col">תוכנן</th><th scope="col">בוצע</th><th scope="col">פעם קודמת{item.previous && <span className="meta"> <bdi className="num">{formatDate(item.previous.at, { day: "numeric", month: "numeric" })}</bdi></span>}</th></tr></thead>
      <tbody>{item.sets.map((s) => { const before = item.previous?.sets.find((x) => x.ordinal === s.ordinal);
        return <tr key={s.ordinal} className={s.completed ? "" : "is-open"}>
          <th scope="row"><bdi className="num">{s.ordinal}</bdi></th>
          <td><bdi className="num">{target(s)}</bdi> {unit(s)}{s.rpe && <span className="meta"> RPE <bdi className="num">{Number(s.rpe)}</bdi></span>}{s.rir !== null && <span className="meta"> RIR <bdi className="num">{s.rir}</bdi></span>}{s.notes && !shared && <span className="meta wr-note">{s.notes}</span>}</td>
          <td>{s.completed ? <b>{amount(s)}</b> : <span className="meta">{open ? "עוד לא" : "לא בוצע"}</span>}</td>
          <td>{before ? amount(before) : <span className="meta">—</span>}</td></tr>; })}</tbody></table>
    {item.notes.map((n) => <div className="wr-said" key={n.id}><p>{n.text}</p>{answer && <Link className="btn btn--sm btn--quiet" href={answer + n.id}>תשובה<span className="sr-only"> להערה על {item.name}</span></Link>}</div>)}
  </div>;
}

/** What the trainee did in one workout, next to what was planned and to the last time. */
export function WorkoutRecordPanel({ record, close, client }: { record: WorkoutRecord; close: string; client: { id: string; name: string; active: boolean } }) {
  const sets = record.items.flatMap((i) => i.sets), done = sets.filter((s) => s.completed).length;
  return <section className="panel stack" id="record" aria-labelledby="wr-t">
    <div className="panel-title"><h2 id="wr-t"><bdi>{record.title}</bdi></h2><Link className="meta" href={close}>סגירה</Link></div>
    <p>{workoutState(record.state, record.at, record.version === null ? record : undefined)} · {formatDate(record.at)} · <bdi className="num">{workoutTime(record.at)}</bdi><br />
      <span className="meta">{sets.length > 0 && <><bdi className="num">{done}</bdi> מתוך <bdi className="num">{sets.length}</bdi> סטים · </>}{record.version === null ? "בלי תוכנית" : <>גרסה <bdi className="num">{record.version}</bdi></>}
        {record.finishedAt && <> · הסתיים ב-{formatDate(record.finishedAt, { day: "numeric", month: "numeric" })} <bdi className="num">{formatTime(record.finishedAt)}</bdi></>}{record.group && <> · אימון קבוצתי: <bdi>{record.group}</bdi></>}</span></p>
    {record.pains.map((p) => <div className="banner banner--urgent" key={p.id}><Icon name="alert" /><div><b>דיווח כאב באימון</b><p className="wr-pain">{p.notes}</p></div></div>)}
    {record.items.length ? record.items.map((i) => <Exercise key={i.id} item={i} open={record.state === "in_progress"} answer={client.active ? `/coach/messages/${client.id}?note=` : null} />) : <p className="muted">{record.version === null ? "באימון בלי תוכנית אין פירוט של תרגילים." : "האימון עוד לא התחיל, ולכן אין מה להציג."}</p>}
    {client.active && record.items.length > 0 && <WorkoutReply relationshipId={client.id} workoutId={record.id} name={client.name} alerts={record.alerts}
      mention={Math.abs(Date.now() - Date.parse(record.at)) < 14 * 86400000} />}
  </section>;
}
