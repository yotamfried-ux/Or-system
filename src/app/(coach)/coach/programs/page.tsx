import { categories } from "@/lib/programs/training";
import { asUser } from "@/server/trainee";
import { revalidatePath } from "next/cache";
import Link from "next/link";
import { requireCoach } from "@/lib/session";
import { formatShortDate } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import { CloneButton } from "./clone-button";
import { ArchiveButton } from "./assignment";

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
type FiltersQuery={audience?:string;category?:string;page?:string;draftPage?:string;archived?:string};
type ProgramRow={id:string;name:string;latest_version:number;updated_at:string;keys:string[];active:number;audience?:string;category?:string};
type DraftRow={id:string;name:string;revision:number};
function pageNumber(value?:string) {
  return value&&/^[1-9]\d{0,7}$/.test(value)?Number(value):1;
}
export default async function ProgramsPage({searchParams}:{searchParams:Promise<FiltersQuery>}) {
  await requireCoach();
  const query=await searchParams;
  const {audience,category}=query, archived=query.archived==="1";
  const page=pageNumber(query.page),draftPage=pageNumber(query.draftPage);
  const {programs,drafts}=await asUser(async db=>{
    const programs=await db.query<ProgramRow>(`
      with listed as (
        select p.id,p.name,p.latest_version,p.updated_at,t.audience,t.category
        from public.programs p left join public.template_tags t on t.program_id=p.id
        where ($1::text is null or t.audience=$1) and ($2::text is null or t.category=$2)
          and (p.archived_at is not null)=$4
        order by p.updated_at desc,p.id limit 21 offset $3
      )
      select p.*,jsonb_path_query_array(v.workouts,'$[*].key') as keys,
        (select count(*)::int from public.program_assignments a where a.program_id=p.id and a.ended_at is null) active
      from listed p join public.program_versions v on v.program_id=p.id and v.version=p.latest_version
      order by p.updated_at desc,p.id`,[audience||null,category||null,(page-1)*20,archived]);
    const drafts=await db.query<{items:DraftRow[]}>("select or_private.training_draft_page(null,$1) items",[(draftPage-1)*20]);
    return {programs:programs.rows,drafts:drafts.rows[0].items};
  });
  function pager(field:"page"|"draftPage",current:number,more:boolean,label:string) {
    const href=(n:number)=>({pathname:"/coach/programs",query:{...query,[field]:n}});
    return (current>1||more)&&<nav className="row" aria-label={label}>
      {current>1&&<Link className="btn" href={href(current-1)}>הקודם</Link>}
      <span>עמוד {current}</span>
      {more&&<Link className="btn" href={href(current+1)}>הבא</Link>}
    </nav>;
  }
  return (
    <div className="stack" style={{ gap: 20 }}>
      <header className="page-head">
        <div><h1>{archived?"ארכיון התוכניות":"תוכניות אימון"}</h1><p>{archived?"תוכניות ששמת בצד. מתאמנות שמשויכות אליהן ממשיכות כרגיל.":"כל תוכנית שמתפרסמת נשמרת כגרסה וזמינה לשכפול כתבנית."}</p></div>
        <Link className="btn btn--primary" href="/coach/programs/new"><Icon name="plus" />תוכנית חדשה</Link>
      </header>
      <nav className="tabs" aria-label="תוכניות ומאגר"><a aria-current="page" href="/coach/programs">תוכניות ותבניות</a><a href="/coach/programs/exercises">מאגר תרגילים</a></nav>
      {!archived&&<><form className="panel stack"><h2>ספריית תבניות</h2>
        <Filters filter audience={audience} category={category}/><button className="btn">סינון תבניות</button>
        {(audience||category)&&!programs.length&&<p role="status">אין תבניות בסינון הזה.</p>}</form>
      <details className="panel"><summary>התחלת תוכנית ממבנה מוכן</summary>
        <p>בחרי מבנה, הוסיפי תרגילים והתאימי את העומסים לפני הפרסום.</p>
        {["אישה","גבר"].map(who=><section key={who} className="stack"><h3>{who}</h3>
          <div className="row" style={{flexWrap:"wrap"}}>{categories.map(kind=>
            <Link className="btn btn--sm btn--quiet" key={kind} href={{pathname:"/coach/programs/new",query:{kind,who}}}>{kind}</Link>)}</div>
        </section>)}
      </details></>}
      {!archived&&(drafts.length>0||draftPage>1)&&<section className="panel stack" aria-label="טיוטות לבדיקה">
        <h2>טיוטות לבדיקה</h2>
        {drafts.slice(0,20).map(d=><Link key={d.id} href={{pathname:"/coach/programs/new",query:{draft:d.id}}}>{d.name} · גרסה {d.revision}</Link>)}
        {pager("draftPage",draftPage,drafts.length>20,"עמודי טיוטות")}
      </section>}
      {programs.length===0 ? (archived ? <p className="panel muted">אין תוכניות בארכיון.</p> : page>1||audience||category ? null :
        <div className="panel empty"><Icon name="list" size={28} /><h3>עדיין אין תוכניות</h3><p>תוכנית ראשונה מתחילה מבחירת תרגילים מהמאגר.</p><Link className="btn btn--primary" href="/coach/programs/new">בניית תוכנית</Link></div>
      ) : (
        <ul className="list panel panel--flush" style={{ padding: "0 20px" }}>
          {programs.slice(0,20).map((x) => {
            const t=x.audience?x:null;
            const {active}=x;
            return (
              <li key={x.id} className="spread" style={{ padding: "16px 0" }}>
                <div className="stack-sm">
                  <Link href={`/coach/programs/${x.id}`} style={{ color: "var(--ink)", fontWeight: 700, fontSize: 18, textDecoration: "none" }}>{x.name}</Link>
                  <span className="meta">גרסה <bdi className="num">{x.latest_version}</bdi> · {x.keys.length} אימונים ({x.keys.join(", ")}) · עודכנה <bdi className="num">{formatShortDate(x.updated_at)}</bdi></span>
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
                  {archived && <ArchiveButton id={x.id} name={x.name} archived />}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {pager("page",page,programs.length>20,"עמודי תוכניות")}
      <p><Link href={archived?"/coach/programs":"/coach/programs?archived=1"}>{archived?"חזרה לתוכניות":"תוכניות בארכיון"}</Link></p>
    </div>
  );
}
