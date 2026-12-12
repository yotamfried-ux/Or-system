import Link from "next/link";
import { requireCoach } from "@/lib/session";
import { requestDb } from "@/lib/db/server";
import { must } from "@/lib/db/must";
import { Icon } from "@/components/ui/icons";
import { ExerciseEditor } from "./exercise-editor";
import "./exercises.css";

export const metadata = { title: "מאגר תרגילים" };

const strip = (s: string) => s.replace(/^לדוגמה:\s*/, "");
const points = (s: string) => s.split(/\s*[·\n]\s*/).map((x) => x.trim()).filter(Boolean);

export default async function Exercises({ searchParams }: { searchParams: Promise<{ q?: string; archived?: string; area?: string }> }) {
  await requireCoach();
  const sp = await searchParams; const q = (sp.q ?? "").trim(); const area = (sp.area ?? "").trim(); const showArchived = sp.archived === "1";
  const storeDb = await requestDb();
  let query = storeDb.from("exercises").select("id, name, name_en, muscles, category, equipment, instructions, key_points, common_mistakes, notes, archived_at").order("name");
  query = showArchived ? query.not("archived_at", "is", null) : query.is("archived_at", null);
  const all = must(await query, true) ?? [];
  const areas = [...new Set(all.map((x) => x.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "he"));
  const ql = q.toLowerCase();
  const rows = all.filter((x) => (!q || x.name.includes(q) || x.name_en.toLowerCase().includes(ql) || x.category.includes(q)||x.muscles.includes(q)) && (!area || x.category === area));
  const ids = rows.map((x) => x.id);
  const { data: videos } = ids.length ? await storeDb.from("exercise_videos").select("exercise_id, url, reviewed_at, withdrawn_at").in("exercise_id", ids) : { data: [] as { exercise_id: string; url: string; reviewed_at: string | null; withdrawn_at: string | null }[] };
  const videoOf = new Map((videos ?? []).filter((v) => v.reviewed_at && !v.withdrawn_at).map((v) => [v.exercise_id, v.url]));
  const href = (a: string) => { const p = new URLSearchParams(); if (q) p.set("q", q); if (a) p.set("area", a); if (showArchived) p.set("archived", "1"); const s = p.toString(); return `/coach/programs/exercises${s ? `?${s}` : ""}`; };

  return (
    <div className="stack" style={{ gap: 20 }}>
      <header className="page-head"><div><h1>מאגר תרגילים</h1><p>התרגילים שמהם בונים תוכניות. לכל תרגיל: איך מבצעים, דגשים, טעויות נפוצות וסרטון הדגמה. סרטונים וחלופות מוצגים למתאמנים רק אחרי אישור.</p></div><ExerciseEditor /></header>
      <nav className="tabs" aria-label="תוכניות ומאגר"><Link href="/coach/programs">תוכניות ותבניות</Link><Link aria-current="page" href="/coach/programs/exercises">מאגר תרגילים</Link></nav>
      <form className="row" role="search" action="/coach/programs/exercises"><label className="sr-only" htmlFor="exq">חיפוש</label><input id="exq" name="q" className="input" defaultValue={q} placeholder="חיפוש בעברית או באנגלית" style={{ maxWidth: 360 }} />{area && <input type="hidden" name="area" value={area} />}{showArchived && <input type="hidden" name="archived" value="1" />}<button className="btn btn--quiet">חיפוש</button>
        <Link className="btn btn--ghost" href={showArchived ? "/coach/programs/exercises" : "/coach/programs/exercises?archived=1"}>{showArchived ? "לתרגילים הפעילים" : "לארכיון"}</Link></form>
      {areas.length > 1 && <nav className="ex-areas" aria-label="סינון לפי אזור בגוף">
        <Link className="ex-area" aria-current={!area ? "true" : undefined} href={href("")}>הכול <bdi className="num">{all.length}</bdi></Link>
        {areas.map((a) => <Link key={a} className="ex-area" aria-current={area === a ? "true" : undefined} href={href(a)}>{a} <bdi className="num">{all.filter((x) => x.category === a).length}</bdi></Link>)}
      </nav>}
      <section className="panel panel--flush" aria-label="רשימת תרגילים">
        {rows.length === 0 ? <p className="muted" style={{ padding: 16 }}>{q ? `אין תרגילים שתואמים “${q}”.` : showArchived ? "הארכיון ריק." : "עוד אין תרגילים. הוסיפו את הראשון בכפתור “תרגיל חדש”."}</p> : (
          <ul className="ex-list">{rows.map((x) => {
            const video = videoOf.get(x.id); const keys = points(x.key_points); const mistakes = points(x.common_mistakes); const how = strip(x.instructions);
            return (
              <li key={x.id} className="ex-item">
                <details>
                  <summary>
                    <span className="ex-name"><b>{x.name}</b>{x.name_en && <span className="ex-en" dir="ltr" lang="en">{x.name_en}</span>}</span>
                    <span className="ex-tags">{x.muscles&&<span className="ex-tag">{x.muscles}</span>}{x.category && <span className="ex-tag">{x.category}</span>}{x.equipment?.length ? <span className="ex-eq">{x.equipment.join(" · ")}</span> : <span className="ex-eq">ללא ציוד</span>}{video && <span className="ex-tag ex-tag--video"><Icon name="video" size={14} />סרטון</span>}</span>
                    <span className="ex-chev" aria-hidden="true"><Icon name="down" size={18} /></span>
                  </summary>
                  <div className="ex-body">
                    <section><h3>איך מבצעים</h3>{how ? <p>{how}</p> : <p className="muted">עוד לא נכתב.</p>}</section>
                    <section><h3>דגשים חשובים</h3>{keys.length ? <ul className="ex-points">{keys.map((k) => <li key={k}>{k}</li>)}</ul> : <p className="muted">עוד לא נכתבו.</p>}</section>
                    <section><h3>טעויות נפוצות</h3>{mistakes.length ? <ul className="ex-points ex-points--warn">{mistakes.map((k) => <li key={k}>{k}</li>)}</ul> : <p className="muted">עוד לא נכתבו.</p>}</section>
                    <section><h3>סרטון הדגמה</h3>{video ? <a className="btn btn--sm btn--quiet" href={video} target="_blank" rel="noopener noreferrer"><Icon name="video" size={16} />צפייה בסרטון</a> : <p className="muted">עוד אין סרטון. מוסיפים קישור בכפתור “עריכה”.</p>}</section>
                    {x.notes && <section className="ex-notes"><h3>הערות פנימיות</h3><p>{x.notes}</p></section>}
                    <div className="ex-actions"><ExerciseEditor ex={{ id: x.id, name: x.name, nameEn: x.name_en, muscles:x.muscles, category: x.category, equipment: x.equipment ?? [], instructions: x.instructions, keyPoints: x.key_points, commonMistakes: x.common_mistakes, notes: x.notes, video: video ?? "", archived: !!x.archived_at }} /></div>
                  </div>
                </details>
              </li>
            );
          })}</ul>
        )}
      </section>
    </div>
  );
}
