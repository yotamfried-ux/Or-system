import Link from "next/link";
import { requireCoach } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { must } from "@/lib/supabase/must";
import { formatShortDate } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import { CloneButton } from "./clone-button";

export const metadata = { title: "תוכניות אימון" };

export default async function ProgramsPage() {
  await requireCoach();
  const supabase = await supabaseServer();
  const [programs, versions, assignments] = await Promise.all([
    supabase.from("programs").select("id, name, latest_version, updated_at").order("updated_at", { ascending: false }),
    supabase.from("program_versions").select("program_id, version, workouts, published_at"),
    supabase.from("program_assignments").select("program_id, relationship_id, ended_at"),
  ]);
  const p = must(programs, true) ?? [], v = must(versions, true) ?? [], a = must(assignments, true) ?? [];
  return (
    <div className="stack" style={{ gap: 20 }}>
      <header className="page-head">
        <div><h1>תוכניות אימון</h1><p>כל תוכנית שמתפרסמת נשמרת כגרסה וזמינה לשכפול כתבנית.</p></div>
        <Link className="btn btn--primary" href="/coach/programs/new"><Icon name="plus" />תוכנית חדשה</Link>
      </header>
      <nav className="tabs" aria-label="תוכניות ומאגר"><a aria-current="page" href="/coach/programs">תוכניות ותבניות</a><a href="/coach/programs/exercises">מאגר תרגילים</a></nav>
      {p.length === 0 ? (
        <div className="panel empty"><Icon name="list" size={28} /><h3>עדיין אין תוכניות</h3><p>תוכנית ראשונה מתחילה מבחירת תרגילים מהמאגר.</p><Link className="btn btn--primary" href="/coach/programs/new">בניית תוכנית</Link></div>
      ) : (
        <ul className="list panel panel--flush" style={{ padding: "0 20px" }}>
          {p.map((x) => {
            const latest = v.find((y) => y.program_id === x.id && y.version === x.latest_version);
            const ws = (latest?.workouts ?? []) as { key: string; name: string }[];
            const active = a.filter((y) => y.program_id === x.id && !y.ended_at).length;
            return (
              <li key={x.id} className="spread" style={{ padding: "16px 0" }}>
                <div className="stack-sm">
                  <Link href={`/coach/programs/${x.id}`} style={{ color: "var(--ink)", fontWeight: 700, fontSize: 18, textDecoration: "none" }}>{x.name}</Link>
                  <span className="meta">גרסה <bdi className="num">{x.latest_version}</bdi> · {ws.length} אימונים ({ws.map((w) => w.key).join(", ")}) · עודכנה <bdi className="num">{formatShortDate(x.updated_at)}</bdi></span>
                </div>
                <div className="row">
                  <span className={`chip ${active ? "chip--progress" : ""}`}><Icon name="users" size={15} />{active ? `משויכת ל-${active}` : "לא משויכת"}</span>
                  <Link className="btn btn--sm btn--quiet" href={`/coach/programs/${x.id}`}><Icon name="edit" size={16} />עריכה</Link>
                  <CloneButton sourceId={x.id} sourceVersion={x.latest_version} name={x.name} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
