import Link from "next/link";
import { formatShortDate } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import { classifications, groupLabels, type Workout } from "@/lib/programs/model";
import { AssignDialog } from "../assignment";
import { CloneButton } from "../clone-button";

/** An earlier version, to read. Changing it means copying it or publishing a new one. */
export function VersionView({ id, name, version, latest, publishedAt, workouts, archived }: {
  id: string; name: string; version: number; latest: number; publishedAt: string; workouts: Workout[]; archived: boolean;
}) {
  return <div className="stack">
    <nav className="meta" aria-label="פירורי לחם"><Link href={`/coach/programs/${id}`}>חזרה לגרסה {latest}</Link></nav>
    <header className="page-head"><div><h1><bdi>{name}</bdi></h1><p>גרסה <bdi className="num">{version}</bdi> · פורסמה ב-<bdi className="num">{formatShortDate(publishedAt)}</bdi> · לצפייה בלבד</p></div>
      <div className="row"><CloneButton sourceId={id} sourceVersion={version} name={name} />
        {!archived && <AssignDialog program={{ id, name, version }} label="שיוך הגרסה הזו" />}</div></header>
    {workouts.map((w) => <section className="panel stack" key={w.uid} aria-labelledby={`v-${w.uid}`}>
      <div className="panel-title"><h2 id={`v-${w.uid}`}>{w.name}</h2><span className="meta">{classifications.find(([k]) => k === w.classification)?.[1]}</span></div>
      {w.groups.map((g) => <div className="pv-group" key={g.uid}>
        {g.type !== "regular" && <span className="chip chip--progress" style={{ justifySelf: "start" }}><Icon name="link" size={15} />{groupLabels[g.type]}</span>}
        {g.exercises.map((e) => <div className="stack-sm" key={e.uid}><h3>{e.name}</h3>
          <ul className="pv-sets">{e.sets.map((s, i) => <li key={i}>סט <bdi className="num">{i + 1}</bdi>: <bdi className="num">{s.reps}</bdi> חזרות · <bdi className="num">{s.rest_seconds}</bdi> שניות מנוחה{s.rpe ? <> · RPE <bdi className="num">{s.rpe}</bdi></> : null}{s.rir !== undefined ? <> · RIR <bdi className="num">{s.rir}</bdi></> : null}{s.notes && <span className="meta"> · {s.notes}</span>}</li>)}</ul></div>)}
      </div>)}
    </section>)}
  </div>;
}
