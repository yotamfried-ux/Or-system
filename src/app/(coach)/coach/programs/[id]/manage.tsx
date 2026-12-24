import Link from "next/link";
import { asUser } from "@/server/trainee";
import { formatShortDate } from "@/lib/dates";
import { Fold } from "@/components/ui/fold";
import { Icon } from "@/components/ui/icons";
import { ArchiveButton, AssignDialog, EndAssignment } from "../assignment";

const shown = 100;
type Person = { id: string; rel: string; name: string; version: number };

/** Who follows this program now, its earlier versions, and putting it away. */
export async function ManageProgram({ id, name, latest, archived }: { id: string; name: string; latest: number; archived: boolean }) {
  const { people, versions } = await asUser(async (db) => ({
    people: (await db.query<Person>(`
      select a.id,a.relationship_id as rel,a.program_version as version,coalesce(p.display_name,'מתאמנת') as name
      from public.program_assignments a join public.coach_trainees r on r.id=a.relationship_id and r.active and r.coach_id=auth.uid()
      left join public.profiles p on p.id=r.trainee_id
      where a.program_id=$1 and a.ended_at is null order by name,a.id limit $2`, [id, shown + 1])).rows,
    versions: (await db.query<{ version: number; published_at: Date }>(
      "select version,published_at from public.program_versions where program_id=$1 order by version desc limit 100", [id])).rows,
  }));
  // Open by itself only when someone still follows an earlier version.
  return <Fold title="שיוך, גרסאות וארכיון" open={people.some((x) => x.version < latest)}><section className="stack-sm" aria-label="שיוך וגרסאות">
    {archived && <p className="banner banner--info" role="note"><Icon name="info" /><span>התוכנית בארכיון. מתאמנות שמשויכות אליה ממשיכות כרגיל. כדי לפרסם גרסה או לשייך, מחזירים אותה.</span></p>}
    <details className="as-manage" open={people.length > 0 && people.length < 5}>
      <summary><Icon name="users" size={18} />{people.length ? `מתאמנות בתוכנית: ${Math.min(people.length, shown)}${people.length > shown ? "+" : ""}` : "עוד אין מתאמנות בתוכנית"}</summary>
      <ul className="as-people">{people.slice(0, shown).map((x) => <li key={x.id}>
        <span><Link href={`/coach/clients/${x.rel}?tab=training`}><bdi>{x.name}</bdi></Link><span className="meta">גרסה <bdi className="num">{x.version}</bdi>{x.version < latest ? " · יש גרסה חדשה יותר" : ""}</span></span>
        <span className="row">
          {x.version < latest && !archived && <AssignDialog client={{ id: x.rel, name: x.name }} program={{ id, name }} label={`עדכון לגרסה ${latest}`} />}
          <EndAssignment id={x.id} program={name} client={x.name} />
        </span></li>)}</ul>
    </details>
    {versions.length > 1 && <details className="as-manage">
      <summary><Icon name="clock" size={18} />גרסאות קודמות: <bdi className="num">{versions.length - 1}</bdi></summary>
      <ul className="as-people">{versions.filter((v) => v.version !== latest).map((v) => <li key={v.version}>
        <span>גרסה <bdi className="num">{v.version}</bdi><span className="meta">פורסמה ב-<bdi className="num">{formatShortDate(v.published_at)}</bdi></span></span>
        <Link className="btn btn--sm btn--quiet" href={`/coach/programs/${id}?version=${v.version}`}><Icon name="eye" size={16} />צפייה<span className="sr-only"> בגרסה {v.version}</span></Link></li>)}</ul>
    </details>}
    <div className="row">
      {!archived && <AssignDialog program={{ id, name }} label="שיוך למתאמנת" />}
      <ArchiveButton id={id} name={name} archived={archived} />
    </div>
  </section></Fold>;
}
