import { currentLink } from "@/server/app-origin";
import { ExerciseLinksDialog } from "../exercise-links-dialog";
import Link from "next/link";
import { requireCoach } from "@/lib/session";
import { keepsVideos } from "@/server/gcs";
import { exerciseCatalog } from "@/server/exercise-catalog";
import { Icon } from "@/components/ui/icons";
import { ExerciseDemo } from "@/components/exercise-demo";
import { demoFile } from "@/lib/demo-file";
import { demoFor } from "@/lib/demos";
import { ExerciseEditor } from "./exercise-editor";
import "./exercises.css";

export const metadata = { title: "מאגר תרגילים" };

const strip = (s: string) => s.replace(/^לדוגמה:\s*/, "");
const points = (s: string) => s.split(/\s*[·\n]\s*/).map((x) => x.trim()).filter(Boolean);

const PAGE_SIZE = 30;
export default async function Exercises({ searchParams }: { searchParams: Promise<{ q?: string; archived?: string; area?: string; page?: string; areas?: string }> }) {
  const canUpload = (await requireCoach()).caps.owner && keepsVideos();
  const sp = await searchParams; const q = (sp.q ?? "").trim(); const area = (sp.area ?? "").trim(); const showArchived = sp.archived === "1";
  const rawPage = Number(sp.page ?? 1);
  const {items:pagedRows,all,areas,total,page,area_page:areaPage,area_pages:areaPages} =
    await exerciseCatalog(q,area,showArchived,rawPage,Number(sp.areas));
  const totalPages = Math.max(1,Math.ceil(total/PAGE_SIZE));
  function href({selected=area,archived=showArchived,results=1,categories=areaPage} = {}) {
    const params = new URLSearchParams();
    if (q) params.set("q",q);
    if (selected) params.set("area",selected);
    if (archived) params.set("archived","1");
    if (results > 1) params.set("page",String(results));
    if (categories > 1) params.set("areas",String(categories));
    return "/coach/programs/exercises" + (params.size ? "?" + params.toString() : "");
  }

  return (
    <div className="stack ex-catalog" style={{ gap: 20 }}>
      <header className="page-head"><div><h1>מאגר תרגילים</h1><p>{showArchived ? "ארכיון: " : ""}{all === 1 ? "תרגיל אחד" : <><bdi className="num">{all}</bdi> תרגילים</>}</p></div><ExerciseEditor canUpload={canUpload} /></header>
      <nav className="tabs" aria-label="תוכניות ומאגר"><Link href="/coach/programs">בניית תוכנית</Link><Link aria-current="page" href="/coach/programs/exercises">מאגר תרגילים</Link></nav>
      <form className="row" role="search" action="/coach/programs/exercises"><label className="sr-only" htmlFor="exq">חיפוש</label><input id="exq" name="q" className="input" defaultValue={q} placeholder="חיפוש בעברית או באנגלית" style={{ maxWidth: 360, flex:"1 1 200px", width:"auto" }} />
        {area && <input type="hidden" name="area" value={area} />}
        {areaPage > 1 && <input type="hidden" name="areas" value={areaPage} />}
        {showArchived && <input type="hidden" name="archived" value="1" />}<button className="btn btn--quiet">חיפוש</button>
        <Link className="btn btn--ghost" href={href({archived:!showArchived,categories:1})}>{showArchived ? "לתרגילים הפעילים" : "לארכיון"}</Link>
        {(area || q) && <Link className="btn btn--quiet" href={showArchived ? "/coach/programs/exercises?archived=1" : "/coach/programs/exercises"}>איפוס סינון</Link>}
      </form>
      {(areaPages > 1 || areas.length > 1 || area) && <nav className="ex-areas" aria-label="סינון לפי אזור בגוף">
        <Link className="ex-area" aria-current={!area ? "true" : undefined} href={href({selected:""})}>הכול <bdi className="num">{all}</bdi></Link>
        {area && !areas.some(a=>a.name===area) && <span className="ex-area" aria-current="true">{area}</span>}
        {areas.map(({name:a,count}) => <Link key={a} className="ex-area" aria-current={area===a ? "true" : undefined}
          href={href({selected:a})}>{a} <bdi className="num">{count}</bdi></Link>)}
        {areaPages>1 && <div className="row ex-area-pager">
          {areaPage>1 && <Link className="btn btn--sm btn--quiet" scroll={false}
            href={href({results:page,categories:areaPage-1})}>אזורים קודמים</Link>}
          <span className="meta" aria-live="polite">אזורים · עמוד {areaPage} מתוך {areaPages}</span>
          {areaPage<areaPages && <Link className="btn btn--sm btn--quiet" scroll={false}
            href={href({results:page,categories:areaPage+1})}>אזורים נוספים</Link>}
        </div>}
      </nav>}
      <section className="panel panel--flush" aria-label="רשימת תרגילים">
        {total === 0 ? <p className="muted" style={{ padding: 16 }}>{q || area ? q ? `אין תרגילים שתואמים “${q}”.` : "אין תרגילים שתואמים לסינון." : showArchived ? "הארכיון ריק." : "עוד אין תרגילים. הוסיפו את הראשון בכפתור “תרגיל חדש”."}</p> : (
          <ul className="ex-list">{pagedRows.map((x) => {
            const video = x.video; const demo = demoFor(x.name_en, x.name); const keys = points(x.key_points); const mistakes = points(x.common_mistakes); const how = strip(x.instructions); const gaps = x.archived_at ? [] : [!how && "הנחיות", !video && !demo && "הדגמה"].filter(Boolean);
            return (
              <li key={x.id} className="ex-item">
                <details>
                  <summary>
                    <span className="ex-thumb" aria-hidden="true">{demo ? <img src={demoFile(demo, "png")} alt="" width={56} height={56} loading="lazy" decoding="async" /> : <Icon name={video ? "video" : "dumbbell"} size={22} />}</span>
                    <span className="ex-name"><b>{x.name}</b>{x.name_en && <span className="ex-en" dir="ltr" lang="en">{x.name_en}</span>}</span>
                    <span className="ex-tags">{x.muscles&&<span className="ex-tag">{x.muscles}</span>}{x.category && <span className="ex-tag">{x.category}</span>}{x.equipment?.length > 0 && <span className="ex-eq">{x.equipment.join(" · ")}</span>}{video && <span className="ex-tag ex-tag--video"><Icon name="video" size={14} />סרטון</span>}{gaps.length > 0 && <span className="ex-gap">{`חסר: ${gaps.join(" ו")}`}</span>}</span>
                    <span className="ex-chev" aria-hidden="true"><Icon name="down" size={18} /></span>
                  </summary>
                  <div className="ex-body">
                    <section><h3>איך מבצעים</h3>{how ? <p>{how}</p> : <p className="muted">עוד לא נכתב.</p>}</section>
                    <section><h3>דגשים חשובים</h3>{keys.length ? <ul className="ex-points">{keys.map((k) => <li key={k}>{k}</li>)}</ul> : <p className="muted">עוד לא נכתבו.</p>}</section>
                    <section><h3>טעויות נפוצות</h3>{mistakes.length ? <ul className="ex-points ex-points--warn">{mistakes.map((k) => <li key={k}>{k}</li>)}</ul> : <p className="muted">עוד לא נכתבו.</p>}</section>
                    <section><h3>הדגמה</h3>{demo && <ExerciseDemo slug={demo} name={x.name} />}{video ? <a className="btn btn--sm btn--quiet" href={currentLink(video)} target="_blank" rel="noopener noreferrer"><Icon name="video" size={16} />צפייה בסרטון</a> : <p className="muted">{demo ? "ההדגמה המצוירת מוצגת גם למתאמנים. אפשר להחליף אותה בסרטון שלך בכפתור “עריכה”." : "עוד אין הדגמה. מוסיפים סרטון בכפתור “עריכה”."}</p>}</section>
                    {x.notes && <section className="ex-notes"><h3>הערות פנימיות</h3><p>{x.notes}</p></section>}
                    <div className="ex-actions">{!x.archived_at && <ExerciseLinksDialog name={x.name} target={{kind:"alternative",id:x.id}}/>}<ExerciseEditor canUpload={canUpload} ex={{ id: x.id, revision:x.revision, alternativesNA:x.alternatives_na, name: x.name, nameEn: x.name_en, muscles:x.muscles, category: x.category, equipment: x.equipment ?? [], instructions: x.instructions, keyPoints: x.key_points, commonMistakes: x.common_mistakes, notes: x.notes, video: video ?? "", archived: !!x.archived_at }} /></div>
                  </div>
                </details>
              </li>
            );
          })}</ul>
        )}
      </section>
      {totalPages > 1 && (
        <nav className="row" aria-label="דפדוף במאגר התרגילים" style={{ justifyContent: "space-between" }}>
          <span className="meta">עמוד <bdi className="num">{page}</bdi> מתוך <bdi className="num">{totalPages}</bdi> · <bdi className="num">{total}</bdi> תרגילים</span>
          <div className="row">
            {page > 1 && <Link className="btn btn--sm btn--quiet" href={href({results:page-1})}>הקודם</Link>}
            {page < totalPages && <Link className="btn btn--sm btn--quiet" href={href({results:page+1})}>הבא</Link>}
          </div>
        </nav>
      )}
    </div>
  );
}
