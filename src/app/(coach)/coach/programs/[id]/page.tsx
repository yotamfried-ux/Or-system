import Link from "next/link";
import { PageTitle } from "@/components/ui/page-title";
import { notFound, redirect } from "next/navigation";
import { isUuid } from "@/lib/uuid";
import { requireCoach } from "@/lib/session";
import { asUser } from "@/server/trainee";
import { formatShortDate } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import { Fold } from "@/components/ui/fold";
import { UndoProvider } from "@/components/ui/undo-bar";
import { Ranges } from "@/components/ranges";
import { amountLine, isUniform, prescriptionLine } from "@/lib/programs/line";
import { afterLetter, fromStored, groupLabels, type StoredWorkout } from "@/lib/programs/model";
import { EndAssignment } from "../assignment";
import { ReuseButton } from "./reuse-button";
import "../programs.css";
import "../assignment.css";

export const metadata = { title: "תוכנית אימון" };
const SHOWN = 100;

/** A program as it was sent, to read. Changing it starts from a trainee, so that nobody else's program moves. */
export default async function ProgramPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ version?: string }> }) {
  await requireCoach();
  const { id } = await params, asked = (await searchParams).version;
  // The address of the builder before programs started from a trainee.
  if (id === "new") redirect("/coach/programs");
  if (!isUuid(id)) notFound();
  const wanted = asked && /^[1-9]\d{0,7}$/.test(asked) ? Number(asked) : null;
  const found = await asUser(async (db) => {
    const { rows: [program] } = await db.query<{ name: string; latest: number; reusable: boolean; archived: boolean; version: number; published: Date; workouts: StoredWorkout[] }>(`
      select v.name,p.latest_version as latest,p.reusable,p.archived_at is not null as archived,v.version,v.published_at as published,v.workouts
      from public.programs p join public.program_versions v on v.program_id=p.id and v.version=coalesce($2,p.latest_version)
      where p.id=$1 and p.coach_id=auth.uid()`, [id, wanted]);
    if (!program) return null;
    const { rows: people } = await db.query<{ id: string; rel: string; name: string; version: number }>(`
      select a.id,a.relationship_id as rel,a.program_version as version,coalesce(nullif(o.full_name,''),nullif(p.display_name,''),'מתאמן/ת') as name
      from public.program_assignments a join public.coach_trainees r on r.id=a.relationship_id and r.active and r.coach_id=auth.uid()
      join public.profiles p on p.id=r.trainee_id left join public.onboarding o on o.relationship_id=r.id
      where a.program_id=$1 and a.ended_at is null order by name,a.id limit $2`, [id, SHOWN + 1]);
    const { rows: versions } = await db.query<{ version: number; published_at: Date }>("select version,published_at from public.program_versions where program_id=$1 order by version desc limit 100", [id]);
    return { program, people, versions };
  });
  if (!found) notFound();
  const { program, people, versions } = found, old = program.version < program.latest;
  let n = 0;
  const workouts = fromStored(program.workouts, () => `u${n++}`);

  return <UndoProvider><div className="stack pp">
    <header className="page-head"><div><PageTitle parent="/coach/programs"><bdi>{program.name}</bdi></PageTitle>
      <p>{old ? <>גרסה קודמת, מ־<bdi className="num">{formatShortDate(program.published)}</bdi>. <Link href={`/coach/programs/${id}`}>לגרסה האחרונה</Link></> : <>נשלחה ב־<bdi className="num">{formatShortDate(program.published)}</bdi></>}{program.archived && " · בארכיון"}</p></div>
      <div className="row"><Link className="btn btn--primary" href={`/coach/programs?copy=${id}&v=${program.version}`}>להתחיל ממנה תוכנית</Link>
        {!program.archived && <ReuseButton id={id} name={program.name} reusable={program.reusable} />}</div></header>

    {people.length > 0 && <section className="panel stack-sm pp-narrow" aria-labelledby="pv-people"><h2 className="pp-h2" id="pv-people">מי מתאמנים לפיה</h2>
      <ul className="as-people">{people.slice(0, SHOWN).map((x) => <li key={x.id}><span><Link href={`/coach/clients/${x.rel}?tab=training`}><bdi>{x.name}</bdi></Link>{x.version < program.latest && <span className="meta pv-old">לפי <Link href={`/coach/programs/${id}?version=${x.version}`}>גרסה קודמת</Link></span>}</span>
        <span className="row"><Link className="btn btn--sm btn--quiet" href={`/coach/programs/for/${x.rel}`}><Icon name="edit" size={16} />עריכה<span className="sr-only"> עבור {x.name}</span></Link><EndAssignment id={x.id} program={program.name} client={x.name} /></span></li>)}</ul>
      {people.length > SHOWN && <p className="meta">מוצגים {SHOWN} הראשונים.</p>}
      {people.length > 1 && <p className="meta">עריכה למתאמן אחד לא משנה את התוכנית של האחרים.</p>}</section>}

    <div className="pp-view">{workouts.map((w) => <section className="panel stack-sm" key={w.uid} aria-labelledby={`v-${w.uid}`}>
      <h2 className="pp-h2" id={`v-${w.uid}`}>{afterLetter(w.name, w.key) === null && <span className="meta">אימון <bdi>{w.key}</bdi></span>}<bdi>{w.name}</bdi></h2>
      {w.groups.map((g) => <div className="pv-group" key={g.uid}>
        {g.type !== "regular" && <span className="chip chip--progress" style={{ justifySelf: "start" }}><Icon name="link" size={15} />{groupLabels[g.type]}</span>}
        {g.exercises.map((e) => <div key={e.uid}><h3><bdi>{e.name}</bdi></h3>
          {isUniform(e.sets) ? <><p className="meta"><Ranges text={prescriptionLine(e.sets.map((s) => ({ ...s, notes: undefined })))} /></p>{e.sets[0].notes && <p className="meta">{e.sets[0].notes}</p>}</>
            : <ul className="pv-sets">{e.sets.map((s, i) => <li key={i} className="meta">סט {i + 1}: <Ranges text={amountLine([s])} /> · {s.rest_seconds} שנ׳ מנוחה{s.rpe ? ` · RPE ${s.rpe}` : ""}{s.rir !== undefined ? ` · RIR ${s.rir}` : ""}{s.notes && ` · ${s.notes}`}</li>)}</ul>}</div>)}
      </div>)}</section>)}</div>

    {versions.length > 1 && <div className="pp-narrow"><Fold title="גרסאות" value={String(versions.length)} open={old}>
      <ul className="as-people">{versions.map((v) => <li key={v.version}><span>גרסה <bdi className="num">{v.version}</bdi><span className="meta"><bdi className="num">{formatShortDate(v.published_at)}</bdi></span></span>
        {v.version === program.version ? <span className="meta">מוצגת עכשיו</span> : <Link className="btn btn--sm btn--quiet" href={`/coach/programs/${id}?version=${v.version}`}><Icon name="eye" size={16} />צפייה<span className="sr-only"> בגרסה {v.version}</span></Link>}</li>)}</ul></Fold></div>}
  </div></UndoProvider>;
}
