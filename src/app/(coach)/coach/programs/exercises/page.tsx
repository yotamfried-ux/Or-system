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

const PAGE_SIZE = 30;
const isBodyweight = (x: { equipment?: string[] | null; category?: string | null }) =>
  Boolean(x.equipment?.some((e) => e === "משקל גוף" || e === "ללא ציוד") || x.category === "משקל גוף");

export default async function Exercises({ searchParams }: { searchParams: Promise<{ q?: string; archived?: string; area?: string; missing?: string; page?: string }> }) {
  await requireCoach();
  const sp = await searchParams; const q = (sp.q ?? "").trim(); const area = (sp.area ?? "").trim(); const showArchived = sp.archived === "1"; const onlyMissing = sp.missing === "1";
  const rawPage = Number(sp.page ?? 1);
  const storeDb = await requestDb();
  let query = storeDb.from("exercises").select("id, name, name_en, muscles, category, equipment, instructions, key_points, common_mistakes, notes, archived_at").order("name");
  query = showArchived ? query.not("archived_at", "is", null) : query.is("archived_at", null);
  const all = must(await query, true) ?? [];
  const allIds = all.map((x) => x.id);
  const [{ data: allVideos }, { data: allAlts }] = allIds.length
    ? await Promise.all([
        storeDb.from("exercise_videos").select("exercise_id, url, reviewed_at, withdrawn_at").in("exercise_id", allIds),
        storeDb.from("exercise_alternatives").select("exercise_id").in("exercise_id", allIds),
      ])
    : [{ data: [] as { exercise_id: string; url: string; reviewed_at: string | null; withdrawn_at: string | null }[] }, { data: [] as { exercise_id: string }[] }];
  const videoOf = new Map((allVideos ?? []).filter((v) => v.reviewed_at && !v.withdrawn_at).map((v) => [v.exercise_id, v.url]));
  const altSet = new Set((allAlts ?? []).map((a) => a.exercise_id));
  const isMissingContent = (x: typeof all[number]) =>
    !x.name_en?.trim() || !x.muscles?.trim() || (!x.equipment?.length && !isBodyweight(x)) || !x.instructions?.trim() || !x.key_points?.trim() || !x.common_mistakes?.trim() || !videoOf.has(x.id) || !altSet.has(x.id);
  const coverage = {
    total: all.length,
    missingEn: all.filter((x) => !x.name_en?.trim()).length,
    missingMuscles: all.filter((x) => !x.muscles?.trim()).length,
    missingEquipment: all.filter((x) => !x.equipment?.length && !isBodyweight(x)).length,
    missingInstructions: all.filter((x) => !x.instructions?.trim()).length,
    missingCues: all.filter((x) => !x.key_points?.trim()).length,
    missingMistakes: all.filter((x) => !x.common_mistakes?.trim()).length,
    missingVideo: all.filter((x) => !videoOf.has(x.id)).length,
    missingAlts: all.filter((x) => !altSet.has(x.id)).length,
    anyMissing: all.filter(isMissingContent).length,
  };
  const areas = [...new Set(all.map((x) => x.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "he"));
  const ql = q.toLowerCase();
  const rows = all.filter((x) => (!q || x.name.includes(q) || x.name_en.toLowerCase().includes(ql) || x.category.includes(q) || x.muscles.includes(q)) && (!area || x.category === area) && (!onlyMissing || isMissingContent(x)));
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.min(Math.floor(rawPage), totalPages) : 1;
  const pagedRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const pageHref = (p: number) => {
    const u = new URLSearchParams();
    if (q) u.set("q", q);
    if (area) u.set("area", area);
    if (showArchived) u.set("archived", "1");
    if (onlyMissing) u.set("missing", "1");
    if (p > 1) u.set("page", String(p));
    const s = u.toString();
    return `/coach/programs/exercises${s ? `?${s}` : ""}`;
  };
  const href = (a: string, m = onlyMissing) => { const p = new URLSearchParams(); if (q) p.set("q", q); if (a) p.set("area", a); if (showArchived) p.set("archived", "1"); if (m) p.set("missing", "1"); const s = p.toString(); return `/coach/programs/exercises${s ? `?${s}` : ""}`; };

  return (
    <div className="stack" style={{ gap: 20 }}>
      <header className="page-head"><div><h1>מאגר תרגילים</h1><p>התרגילים שמהם בונים תוכניות. לכל תרגיל: איך מבצעים, דגשים, טעויות נפוצות וסרטון הדגמה. סרטונים וחלופות מוצגים למתאמנים רק אחרי אישור.</p></div><ExerciseEditor /></header>
      <nav className="tabs" aria-label="תוכניות ומאגר"><Link href="/coach/programs">תוכניות ותבניות</Link><Link aria-current="page" href="/coach/programs/exercises">מאגר תרגילים</Link></nav>
      <form className="row" role="search" action="/coach/programs/exercises"><label className="sr-only" htmlFor="exq">חיפוש</label><input id="exq" name="q" className="input" defaultValue={q} placeholder="חיפוש בעברית או באנגלית" style={{ maxWidth: 360, flex: "1 1 200px", width: "auto" }} />{area && <input type="hidden" name="area" value={area} />}{showArchived && <input type="hidden" name="archived" value="1" />}{onlyMissing && <input type="hidden" name="missing" value="1" />}<button className="btn btn--quiet">חיפוש</button>
        <Link className="btn btn--ghost" href={href(area, !onlyMissing)}>{onlyMissing ? "הצגת הכול" : `ממתינים להשלמת תוכן (${coverage.anyMissing})`}</Link>
        <Link className="btn btn--ghost" href={showArchived ? "/coach/programs/exercises" : "/coach/programs/exercises?archived=1"}>{showArchived ? "לתרגילים הפעילים" : "לארכיון"}</Link></form>
      <section className="banner banner--info" aria-label="כיסוי תוכן מקצועי במאגר"><p>
        <strong>כיסוי מאגר ({coverage.total} תרגילים):</strong>{" "}
        חסר סרטון מאושר: <span className="num">{coverage.missingVideo}</span> · חסרות הנחיות: <span className="num">{coverage.missingInstructions}</span> · חסרים דגשים: <span className="num">{coverage.missingCues}</span> · חסרות טעויות נפוצות: <span className="num">{coverage.missingMistakes}</span> · חסרים שרירי מטרה: <span className="num">{coverage.missingMuscles}</span> · חסר שם באנגלית: <span className="num">{coverage.missingEn}</span> · חסר ציוד: <span className="num">{coverage.missingEquipment}</span> · ללא חלופות: <span className="num">{coverage.missingAlts}</span>
      </p></section>
      {areas.length > 1 && <nav className="ex-areas" aria-label="סינון לפי אזור בגוף">
        <Link className="ex-area" aria-current={!area ? "true" : undefined} href={href("")}>הכול <bdi className="num">{all.length}</bdi></Link>
        {areas.map((a) => <Link key={a} className="ex-area" aria-current={area === a ? "true" : undefined} href={href(a)}>{a} <bdi className="num">{all.filter((x) => x.category === a).length}</bdi></Link>)}
      </nav>}
      <section className="panel panel--flush" aria-label="רשימת תרגילים">
        {rows.length === 0 ? <p className="muted" style={{ padding: 16 }}>{q ? `אין תרגילים שתואמים “${q}”.` : showArchived ? "הארכיון ריק." : "עוד אין תרגילים. הוסיפו את הראשון בכפתור “תרגיל חדש”."}</p> : (
          <ul className="ex-list">{pagedRows.map((x) => {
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
      {totalPages > 1 && (
        <nav className="row" aria-label="דפדוף במאגר התרגילים" style={{ justifyContent: "space-between" }}>
          <span className="meta">עמוד <bdi className="num">{page}</bdi> מתוך <bdi className="num">{totalPages}</bdi> · <bdi className="num">{rows.length}</bdi> תרגילים</span>
          <div className="row">
            {page > 1 && <Link className="btn btn--sm btn--quiet" href={pageHref(page - 1)}>הקודם</Link>}
            {page < totalPages && <Link className="btn btn--sm btn--quiet" href={pageHref(page + 1)}>הבא</Link>}
          </div>
        </nav>
      )}
    </div>
  );
}
