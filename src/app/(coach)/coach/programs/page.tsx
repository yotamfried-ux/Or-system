import { categories } from "@/lib/programs/training";
import { templates } from "@/server/training";
import { asUser } from "@/server/trainee";
import { revalidatePath } from "next/cache";
import Link from "next/link";
import { requireCoach } from "@/lib/session";
import { requestDb } from "@/lib/db/server";
import { must } from "@/lib/db/must";
import { formatShortDate } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import { CloneButton } from "./clone-button";

export const metadata = { title: "תוכניות אימון" };

async function tag(id:string, form:FormData) {
  "use server";
  await requireCoach();
  const audience=form.get("audience"),category=form.get("category");
  if(form.get("clear")) await asUser(db=>db.query("select or_private.tag_template($1,null,null)",[id]));
  else await asUser(db=>db.query(`select or_private.tag_template($1,$2,$3)`,[id,audience,category]));
  revalidatePath("/coach/programs");
}
function Filters({audience,category,filter=false}:{audience?:string;category?:string;filter?:boolean}) {
  return <><select className="select" aria-label="קהל" name="audience" defaultValue={audience} required={!filter}>
    {filter&&<option value="">כל הקהלים</option>}<option>אישה</option><option>גבר</option></select>
    <select className="select" aria-label="סוג אימון" name="category" defaultValue={category} required={!filter}>
    {filter&&<option value="">כל הסוגים</option>}{categories.map(c=><option key={c}>{c}</option>)}</select></>;
}
export default async function ProgramsPage({searchParams}:{searchParams:Promise<{audience?:string;category?:string}>}) {
  await requireCoach();
  const storeDb = await requestDb();
  const [programs, versions, assignments] = await Promise.all([
    storeDb.from("programs").select("id, name, latest_version, updated_at").order("updated_at", { ascending: false }),
    storeDb.from("program_versions").select("program_id, version, workouts, published_at"),
    storeDb.from("program_assignments").select("program_id, relationship_id, ended_at"),
  ]);
  const p = must(programs, true) ?? [], v = must(versions, true) ?? [], a = must(assignments, true) ?? [];
  const tags=await templates(), {audience,category}=await searchParams;
  const filtered=p.filter(row=>{
    const t=tags.find(x=>x.program_id===row.id);
    return (!audience||audience===t?.audience)&&(!category||category===t?.category);
  });
  return (
    <div className="stack" style={{ gap: 20 }}>
      <header className="page-head">
        <div><h1>תוכניות אימון</h1><p>כל תוכנית שמתפרסמת נשמרת כגרסה וזמינה לשכפול כתבנית.</p></div>
        <Link className="btn btn--primary" href="/coach/programs/new"><Icon name="plus" />תוכנית חדשה</Link>
      </header>
      <nav className="tabs" aria-label="תוכניות ומאגר"><a aria-current="page" href="/coach/programs">תוכניות ותבניות</a><a href="/coach/programs/exercises">מאגר תרגילים</a></nav>
      <form className="panel stack"><h2>ספריית תבניות</h2>
        <Filters filter audience={audience} category={category}/><button className="btn">סינון תבניות</button>
        {!!p.length&&!filtered.length&&<p role="status">אין תבניות בסינון הזה.</p>}</form>
      <details className="panel"><summary>התחלת תוכנית ממבנה מוכן</summary>
        <p>בחרי מבנה, הוסיפי תרגילים והתאימי את העומסים לפני הפרסום.</p>
        {["אישה","גבר"].map(who=><section key={who} className="stack"><h3>{who}</h3>
          <div className="row" style={{flexWrap:"wrap"}}>{categories.map(kind=>
            <Link className="btn btn--sm btn--quiet" key={kind} href={{pathname:"/coach/programs/new",query:{kind,who}}}>{kind}</Link>)}</div>
        </section>)}
      </details>
      {p.length === 0 ? (
        <div className="panel empty"><Icon name="list" size={28} /><h3>עדיין אין תוכניות</h3><p>תוכנית ראשונה מתחילה מבחירת תרגילים מהמאגר.</p><Link className="btn btn--primary" href="/coach/programs/new">בניית תוכנית</Link></div>
      ) : (
        <ul className="list panel panel--flush" style={{ padding: "0 20px" }}>
          {filtered.map((x) => {
            const t=tags.find(y=>y.program_id===x.id);
            const latest = v.find((y) => y.program_id === x.id && y.version === x.latest_version);
            const ws = (latest?.workouts ?? []) as { key: string; name: string }[];
            const active = a.filter((y) => y.program_id === x.id && !y.ended_at).length;
            return (
              <li key={x.id} className="spread" style={{ padding: "16px 0" }}>
                <div className="stack-sm">
                  <Link href={`/coach/programs/${x.id}`} style={{ color: "var(--ink)", fontWeight: 700, fontSize: 18, textDecoration: "none" }}>{x.name}</Link>
                  <span className="meta">גרסה <bdi className="num">{x.latest_version}</bdi> · {ws.length} אימונים ({ws.map((w) => w.key).join(", ")}) · עודכנה <bdi className="num">{formatShortDate(x.updated_at)}</bdi></span>
                  <details><summary>{t?t.audience+" · "+t.category:"סיווג כתבנית"}</summary>
                    <form className="stack" action={tag.bind(null,x.id)}><Filters audience={t?.audience} category={t?.category}/>
                      <button className="btn btn--sm">שמירת סיווג</button>
                      {t&&<button name="clear" value="1" className="btn btn--quiet">הסרת סיווג</button>}</form>
                  </details>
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
