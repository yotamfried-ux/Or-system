import { currentLink } from "@/server/app-origin";
import { ExerciseLinksDialog } from "../exercise-links-dialog";
import Link from "next/link";
import { requireCoach } from "@/lib/session";
import { exerciseCatalog } from "@/server/exercise-catalog";
import { Icon } from "@/components/ui/icons";
import { ExerciseDemo } from "@/components/exercise-demo";
import { demoFor } from "@/lib/demos";
import { ExerciseEditor } from "./exercise-editor";
import "./exercises.css";

export const metadata = { title: "מאגר תרגילים" };

const strip = (s: string) => s.replace(/^לדוגמה:\s*/, "");
const points = (s: string) => s.split(/\s*[·\n]\s*/).map((x) => x.trim()).filter(Boolean);

const PAGE_SIZE = 30;
export default async function Exercises({ searchParams }: { searchParams: Promise<{ q?: string; archived?: string; area?: string; missing?: string; page?: string; areas?: string }> }) {
  await requireCoach();
  const sp = await searchParams; const q = (sp.q ?? "").trim(); const area = (sp.area ?? "").trim(); const showArchived = sp.archived === "1"; const onlyMissing = sp.missing === "1";
  const rawPage = Number(sp.page ?? 1);
  const {items:pagedRows,coverage,areas,total,page,area_page:areaPage,area_pages:areaPages} =
    await exerciseCatalog(q,area,showArchived,onlyMissing,rawPage,Number(sp.areas));
  const totalPages = Math.max(1,Math.ceil(total/PAGE_SIZE));
  function href({selected=area,missing=onlyMissing,archived=showArchived,results=1,categories=areaPage} = {}) {
    const params = new URLSearchParams();
    if (q) params.set("q",q);
    if (selected) params.set("area",selected);
    if (archived) params.set("archived","1");
    if (missing) params.set("missing","1");
    if (results > 1) params.set("page",String(results));
    if (categories > 1) params.set("areas",String(categories));
    return "/coach/programs/exercises" + (params.size ? "?" + params.toString() : "");
  }

  return (
    <div className="stack ex-catalog" style={{ gap: 20 }}>
      <header className="page-head"><div><h1>מאגר תרגילים</h1><p>התרגילים שמהם בונים תוכניות. לכל תרגיל: איך מבצעים, דגשים, טעויות נפוצות והדגמה. סרטון שלך שאישרת מוצג למתאמנים במקום ההדגמה המצוירת, וחלופות מוצגות רק אחרי אישור.</p></div><ExerciseEditor /></header>
      <nav className="tabs" aria-label="תוכניות ומאגר"><Link href="/coach/programs">תוכניות ותבניות</Link><Link aria-current="page" href="/coach/programs/exercises">מאגר תרגילים</Link></nav>
      <form className="row" role="search" action="/coach/programs/exercises"><label className="sr-only" htmlFor="exq">חיפוש</label><input id="exq" name="q" className="input" defaultValue={q} placeholder="חיפוש בעברית או באנגלית" style={{ maxWidth: 360, flex:"1 1 200px", width:"auto" }} />
        {area && <input type="hidden" name="area" value={area} />}
        {areaPage > 1 && <input type="hidden" name="areas" value={areaPage} />}
        {showArchived && <input type="hidden" name="archived" value="1" />}{onlyMissing && <input type="hidden" name="missing" value="1" />}<button className="btn btn--quiet">חיפוש</button>
        <Link className="btn btn--ghost" href={href({missing:!onlyMissing})}>{onlyMissing ? "הצגת הכול" : `ממתינים להשלמת תוכן (${coverage.anyMissing})`}</Link>
        <Link className="btn btn--ghost" href={href({archived:!showArchived,categories:1})}>{showArchived ? "לתרגילים הפעילים" : "לארכיון"}</Link>
        {(area || q || onlyMissing) && <Link className="btn btn--quiet" href={showArchived ? "/coach/programs/exercises?archived=1" : "/coach/programs/exercises"}>איפוס סינון</Link>}
      </form>
      <section className="banner banner--info ex-coverage" aria-label="כיסוי תוכן מקצועי במאגר"><p>
        <strong>כיסוי מאגר ({coverage.total} תרגילים):</strong>{" "}
        חסרה הדגמה: <span className="num">{coverage.missingVideo}</span> · חסרות הנחיות: <span className="num">{coverage.missingInstructions}</span> · חסרים דגשים: <span className="num">{coverage.missingCues}</span> · חסרות טעויות נפוצות: <span className="num">{coverage.missingMistakes}</span> · חסרים שרירי מטרה: <span className="num">{coverage.missingMuscles}</span> · חסר שם באנגלית: <span className="num">{coverage.missingEn}</span> · חסר ציוד: <span className="num">{coverage.missingEquipment}</span> · ללא חלופות: <span className="num">{coverage.missingAlts}</span>
      </p></section>
      {(areaPages > 1 || areas.length > 1 || area) && <nav className="ex-areas" aria-label="סינון לפי אזור בגוף">
        <Link className="ex-area" aria-current={!area ? "true" : undefined} href={href({selected:""})}>הכול <bdi className="num">{coverage.total}</bdi></Link>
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
        {total === 0 ? <p className="muted" style={{ padding: 16 }}>{q || area || onlyMissing ? q ? `אין תרגילים שתואמים “${q}”.` : "אין תרגילים שתואמים לסינון." : showArchived ? "הארכיון ריק." : "עוד אין תרגילים. הוסיפו את הראשון בכפתור “תרגיל חדש”."}</p> : (
          <ul className="ex-list">{pagedRows.map((x) => {
            const video = x.video; const demo = demoFor(x.name_en, x.name); const keys = points(x.key_points); const mistakes = points(x.common_mistakes); const how = strip(x.instructions);
            return (
              <li key={x.id} className="ex-item">
                <details>
                  <summary>
                    <span className="ex-name"><b>{x.name}</b>{x.name_en && <span className="ex-en" dir="ltr" lang="en">{x.name_en}</span>}</span>
                    <span className="ex-tags">{x.muscles&&<span className="ex-tag">{x.muscles}</span>}{x.category && <span className="ex-tag">{x.category}</span>}{x.equipment?.length ? <span className="ex-eq">{x.equipment.join(" · ")}</span> : <span className="ex-eq">{["משקל גוף","ללא ציוד"].includes(x.category) ? "ללא ציוד" : "לא צוין ציוד"}</span>}{video && <span className="ex-tag ex-tag--video"><Icon name="video" size={14} />סרטון</span>}{!video && demo && <span className="ex-tag ex-tag--video"><Icon name="video" size={14} />הדגמה</span>}</span>
                    <span className="ex-chev" aria-hidden="true"><Icon name="down" size={18} /></span>
                  </summary>
                  <div className="ex-body">
                    <section><h3>איך מבצעים</h3>{how ? <p>{how}</p> : <p className="muted">עוד לא נכתב.</p>}</section>
                    <section><h3>דגשים חשובים</h3>{keys.length ? <ul className="ex-points">{keys.map((k) => <li key={k}>{k}</li>)}</ul> : <p className="muted">עוד לא נכתבו.</p>}</section>
                    <section><h3>טעויות נפוצות</h3>{mistakes.length ? <ul className="ex-points ex-points--warn">{mistakes.map((k) => <li key={k}>{k}</li>)}</ul> : <p className="muted">עוד לא נכתבו.</p>}</section>
                    <section><h3>הדגמה</h3>{demo && <ExerciseDemo slug={demo} name={x.name} />}{video ? <a className="btn btn--sm btn--quiet" href={currentLink(video)} target="_blank" rel="noopener noreferrer"><Icon name="video" size={16} />צפייה בסרטון</a> : <p className="muted">{demo ? "ההדגמה המצוירת מוצגת גם למתאמנים. אפשר להחליף אותה בסרטון שלך בכפתור “עריכה”." : "עוד אין הדגמה. מוסיפים קישור לסרטון בכפתור “עריכה”."}</p>}</section>
                    {x.notes && <section className="ex-notes"><h3>הערות פנימיות</h3><p>{x.notes}</p></section>}
                    <div className="ex-actions">{!x.archived_at && <ExerciseLinksDialog name={x.name} target={{kind:"alternative",id:x.id}}/>}<ExerciseEditor ex={{ id: x.id, revision:x.revision, alternativesNA:x.alternatives_na, name: x.name, nameEn: x.name_en, muscles:x.muscles, category: x.category, equipment: x.equipment ?? [], instructions: x.instructions, keyPoints: x.key_points, commonMistakes: x.common_mistakes, notes: x.notes, video: video ?? "", archived: !!x.archived_at }} /></div>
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
