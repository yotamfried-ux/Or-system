import Link from "next/link";
import { requireCoach } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { must } from "@/lib/supabase/must";
import { ExerciseEditor } from "./exercise-editor";

export const metadata = { title: "מאגר תרגילים" };

export default async function Exercises({ searchParams }: { searchParams: Promise<{ q?: string; archived?: string }> }) {
  await requireCoach();
  const sp = await searchParams; const q = (sp.q ?? "").trim(); const showArchived = sp.archived === "1";
  const supabase = await supabaseServer();
  let query = supabase.from("exercises").select("id, name, category, equipment, instructions, notes, archived_at").order("name");
  query = showArchived ? query.not("archived_at", "is", null) : query.is("archived_at", null);
  const rows = (must(await query, true) ?? []).filter((x) => !q || x.name.includes(q) || x.category.includes(q));
  return (
    <div className="stack" style={{ gap: 20 }}>
      <header className="page-head"><div><h1>מאגר תרגילים</h1><p>התרגילים שמהם בונים תוכניות. סרטונים וחלופות מוצגים למתאמנות רק אחרי אישור.</p></div><ExerciseEditor /></header>
      <nav className="tabs" aria-label="תוכניות ומאגר"><Link href="/coach/programs">תוכניות ותבניות</Link><Link aria-current="page" href="/coach/programs/exercises">מאגר תרגילים</Link></nav>
      <form className="row" role="search" action="/coach/programs/exercises"><label className="sr-only" htmlFor="exq">חיפוש</label><input id="exq" name="q" className="input" defaultValue={q} placeholder="חיפוש לפי שם או אזור" style={{ maxWidth: 360 }} />{showArchived && <input type="hidden" name="archived" value="1" />}<button className="btn btn--quiet">חיפוש</button>
        <Link className="btn btn--ghost" href={showArchived ? "/coach/programs/exercises" : "/coach/programs/exercises?archived=1"}>{showArchived ? "לתרגילים הפעילים" : "לארכיון"}</Link></form>
      <section className="panel panel--flush" aria-label="רשימת תרגילים">
        {rows.length === 0 ? <p className="muted" style={{ padding: 16 }}>{q ? `אין תרגילים שתואמים “${q}”.` : showArchived ? "הארכיון ריק." : "עוד אין תרגילים."}</p> : (
          <table className="dtable"><caption className="sr-only">תרגילים</caption><thead><tr><th scope="col">שם</th><th scope="col">אזור</th><th scope="col">ציוד</th><th scope="col"><span className="sr-only">פעולות</span></th></tr></thead>
            <tbody>{rows.map((x) => <tr key={x.id}><td><b>{x.name}</b></td><td data-label="אזור">{x.category || "—"}</td><td data-label="ציוד">{x.equipment?.join(", ") || "—"}</td>
              <td><ExerciseEditor ex={{ id: x.id, name: x.name, category: x.category, equipment: x.equipment ?? [], instructions: x.instructions, notes: x.notes, archived: !!x.archived_at }} /></td></tr>)}</tbody></table>
        )}
      </section>
    </div>
  );
}
