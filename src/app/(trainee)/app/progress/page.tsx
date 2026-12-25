import {MeasurementDate} from "@/components/measurement-date";
import {measurementPhotoCounts,monthPhotos} from "@/server/gallery";
import {Collection} from "@/components/collection/field";
import Link from "next/link";
import { Upload } from "@/components/media";
import { Gallery, type GalleryQuery } from "@/components/gallery";
import { preferences } from "@/server/trainee";
import measurements from "@/content/measurements.json";
import { requireService } from "@/lib/session";
import { requestDb } from "@/lib/db/server";
import { must } from "@/lib/db/must";
import { localDate, photoMonth } from "@/lib/dates";
import { dateText, METRICS, neighbours, numberText, seriesOf, TAPE } from "@/lib/measurements";
import {measurementSchedule} from "@/server/measurement-schedule";
import { MetricView } from "@/components/ui/metric-view";
import { Icon } from "@/components/ui/icons";
import { MetricsForm } from "./metrics-form";
import { Tape } from "./tape";
import { RowActions, type HistoryRow } from "./row-actions";
import { PhotoSlots } from "./photo-slots";
import { Act } from "./act";
import "./progress.css";

export const metadata = { title: "התקדמות" };
const parts = [["measure", "מדידה"], ["results", "תוצאות"], ["photos", "תמונות"]] as const;
const angles = [["front", "חזית"], ["side", "פרופיל"], ["back", "גב"]] as const;
const columns = "measured_on, updated_at, weight_kg, steps, body_fat_percent, circumferences_cm, note";

/** Older links carry only what they filter, so they still open the part they belong to. */
function partOf(q: GalleryQuery) {
  const asked = parts.find(([key]) => key === q.part)?.[0];
  return asked ?? (q.measures ? "results" : q.against || q.months || q.legacy || q.videos || q.month ? "photos" : "measure");
}

export default async function TraineeProgress({searchParams}:{searchParams:Promise<GalleryQuery>}) {
  const s = await requireService();
  if (!s.relationshipId) return <div className="panel empty"><h3>החשבון עוד לא מחובר לאור</h3></div>;
  const storeDb = await requestDb();
  const today = localDate(new Date()), thisMonth = today.slice(0, 7);
  const query=await searchParams;
  const part = partOf(query);
  const [recentR, due, taken, prefs] = await Promise.all([
    storeDb.from("progress_metrics").select(columns).eq("relationship_id", s.relationshipId).order("measured_on", { ascending: false }).limit(400),
    measurementSchedule(s.relationshipId),
    monthPhotos(s.relationshipId, thisMonth),
    preferences(s.relationshipId),
  ]);
  const recent = must(recentR);
  const missing = angles.filter(([a]) => !taken.some((p) => p.angle === a)).map(([, label]) => label);

  return (
    <div className="pg">
      <header className="page-head"><div><h1>התקדמות</h1><p>המדידות והתמונות נשמרות אצלך. אור רואה את המדידות, ורק תמונות שבחרת לשתף.</p></div></header>
      <Today due={due} missing={missing} month={thisMonth} />
      <nav className="tabs" aria-label="חלקי מסך ההתקדמות">
        {parts.map(([key, label]) => <Link key={key} href={`/app/progress?part=${key}`} aria-current={part === key ? "page" : undefined}>{label}</Link>)}
      </nav>
      {part === "measure" ? <Measure owner={s.relationshipId} recent={recent} today={today} tape={query.tape === "1"} prefs={prefs} due={due} name={s.displayName ?? ""} />
        : part === "results" ? <Results id={s.relationshipId} recent={recent} today={today} query={query} />
        : <Photos id={s.relationshipId} today={today} taken={taken} premium={prefs?.tier === "premium"} query={query} />}
    </div>
  );
}

type Due = Awaited<ReturnType<typeof measurementSchedule>>;

/** What to do now, with one button. The order is the reminders' order: weight, circumferences, then the month's photos. */
function Today({ due, missing, month }: { due: Due; missing: string[]; month: string }) {
  const weight = due.find((d) => d.kind === "weight"), circ = due.find((d) => d.kind === "circumferences"), photos = due.find((d) => d.kind === "photos");
  // The set of three may be started on one day and finished on another: a set that was started is finished first.
  const wanted = photos?.due || (missing.length > 0 && missing.length < 3);
  const next = !due.length || weight?.due ? { label: "הזנת משקל", href: "/app/progress?part=measure#m-weight", targets: ["m-weight"] }
    : circ?.due ? { label: "מדידת היקפים", href: "/app/progress?part=measure&tape=1#tape", targets: ["tape-value", "tape-start"] }
    : wanted ? { label: "הוספת תמונות", href: `/app/progress?part=photos#photos-${month}`, targets: [] }
    : { label: "צפייה בתוצאות", href: "/app/progress?part=results", targets: [] };
  return (
    <section className="panel pg-today" aria-labelledby="today-t">
      <h2 id="today-t">מה למדוד היום</h2>
      {!due.length && <p>תזכורות מדידה מופיעות כשיש מסלול פעיל שאינו מוקפא. אפשר למדוד גם בלעדיהן.</p>}
      {due.length > 0 && <ul className="pg-today__list">
        {[weight, circ].map((d) => d && <li key={d.kind} className={d.due ? "is-due" : "is-ok"}><Icon name={d.due ? "clock" : "check"} size={22} />
          <div><b>{d.due ? `הגיע הזמן למדוד ${d.label}` : `${d.label}: הכול מעודכן`}</b>
            <span className="meta">{d.cadence} · {d.last ? `מדידה אחרונה ${dateText(d.last)}${d.due ? "" : ` · הבאה ב־${dateText(d.dueOn)}`}` : "עוד לא נמדד"}</span></div></li>)}
        {(photos || wanted) && <li className={wanted ? "is-due" : "is-ok"}><Icon name={wanted ? "camera" : "check"} size={22} />
          <div><b>{wanted ? "הגיע הזמן לתמונות" : "תמונות: הכול מעודכן"}</b><span className="meta">{[photos?.cadence, missing.length > 0 && missing.length < 3 ? `חסר: ${missing.join(", ")}`
            : !photos?.last ? "עוד לא צולמו · חזית, פרופיל וגב" : `צילום אחרון ${dateText(photos.last)}${photos.due ? "" : ` · הבא ב־${dateText(photos.dueOn)}`}`].filter(Boolean).join(" · ")}</span></div></li>}
      </ul>}
      <div><Act href={next.href} targets={next.targets}>{next.label}</Act></div>
    </section>
  );
}

function Measure({ owner, recent, today, tape, prefs, due, name }: { owner: string; recent: HistoryRow[]; today: string; tape: boolean; prefs: Awaited<ReturnType<typeof preferences>> | undefined; due: Due; name: string }) {
  const last = neighbours(recent, "9999-12-31");
  // The guide's own sentence offers two intervals. The reminders follow the one Or set, so the guide shows that one.
  const rhythm = due.length ? `כל כמה זמן מודדים: ${due.map((d) => `${d.label} ${d.cadence}`).join(", ")}. אלה התדירויות שלפיהן מגיעות התזכורות.` : "כל כמה זמן מודדים: לפי התזכורות שמופיעות בראש המסך.";
  return (
    <Collection point="measurement">
      <section className="panel" aria-labelledby="new-t"><div className="panel-title"><h2 id="new-t">משקל</h2></div><MetricsForm today={today} last={last} /></section>
      <section className="panel" id="tape" aria-labelledby="tape-t"><div className="panel-title"><h2 id="tape-t">היקפים, צעד אחר צעד</h2></div>
        <Tape owner={owner} today={today} last={last} sides={{ arm: prefs?.arm ?? null, leg: prefs?.leg ?? null }} start={tape} /></section>
      <section className="panel">
        <details className="pg-more"><summary>{measurements.guide[0]}</summary><div>
          {measurements.guide.slice(1).map(line=><p key={line} style={{marginBlock:10}}>{/^\d/.test(line)?<b>{line}</b>:line.startsWith("כל כמה זמן מודדים")?rhythm:line}</p>)}
          <p className="meta">{name} · תחילת ליווי {prefs?.starts_on?dateText(prefs.starts_on):"טרם נקבע"}</p>
        </div></details>
      </section>
    </Collection>
  );
}

async function Results({ id, recent, today, query }: { id: string; recent: HistoryRow[]; today: string; query: GalleryQuery }) {
  const page=typeof query.measures==="string" && /^[1-9]\d{0,6}$/.test(query.measures) ? Number(query.measures) : 1;
  const from=(page-1)*60;
  // One more than the page: it says whether there is another page, and what the last row is compared with.
  const result=from+61<=recent.length||recent.length<400 ? recent.slice(from,from+61)
    : must(await (await requestDb()).from("progress_metrics").select(columns).eq("relationship_id",id).order("measured_on",{ascending:false}).limit(61).offset(from));
  const rows=result.slice(0,60);
  const photoCounts=await measurementPhotoCounts(id,rows);
  const url=(n:number)=>`/app/progress?part=results&measures=${n}#hist-t`;
  const series=Object.fromEntries(METRICS.map(m=>[m.key,seriesOf(recent,m.key)]));
  return (
    <>
      <section className="panel" aria-labelledby="res-t"><div className="panel-title"><h2 id="res-t">איך זה משתנה</h2></div>
        {Object.values(series).some(x=>x.length) ? <MetricView series={series} title="לאורך זמן" /> : <div className="stack"><p className="muted">עוד אין מדידות. המדידה הראשונה היא נקודת ההתחלה שלך.</p><Link className="btn btn--quiet" style={{justifySelf:"start"}} href="/app/progress?part=measure">למדידה הראשונה</Link></div>}
      </section>
      <section className="panel panel--flush" aria-labelledby="hist-t">
        <div className="panel-title" style={{ padding: "16px 16px 0" }}><h2 id="hist-t">כל המדידות</h2></div>
        {(page>1||result.length>60)&&<nav className="row" style={{padding:16,flexWrap:"wrap"}} aria-label="עמודי מדידות">
          {page>1&&<Link href={url(page-1)}>מדידות חדשות יותר</Link>}
          <span>עמוד {page}</span>
          {result.length>60&&<Link href={url(page+1)}>מדידות קודמות</Link>}
          {page>2&&<Link href={url(1)}>לעמוד הראשון</Link>}
        </nav>}
        {rows.length === 0 ? <p className="muted" style={{ padding: 16 }}>{page>1?"אין מדידות בעמוד זה.":"כאן תופיע כל מדידה, עם אפשרות לתקן אותה."}</p> : (
          <table className="dtable dtable--compact"><caption className="sr-only">מדידות לפי תאריך</caption>
            <thead><tr><th scope="col">תאריך</th><th scope="col">משקל</th><th scope="col">צעדים</th><th scope="col">היקפים (ס״מ)</th><th scope="col">תחושה כללית</th><th scope="col">תיקון</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.measured_on}><td><MeasurementDate row={r} counts={photoCounts} query={query}/></td><td data-label="משקל">{r.weight_kg !== null ? <><bdi className="num">{r.weight_kg}</bdi> ק״ג</> : "—"}</td><td data-label="צעדים"><bdi className="num">{r.steps ?? "—"}</bdi></td>
              <td data-label="היקפים (ס״מ)">{TAPE.flatMap((m) => { const x = (r.circumferences_cm as Record<string, number> | null)?.[m.key]; return x === undefined ? [] : `${m.label} ${numberText(x)}`; }).join(" · ") || "—"}</td>
              <td data-label="תחושה כללית" className="pg-note">{r.note || "—"}</td>
              <td className="pg-acts"><RowActions key={r.updated_at} row={r} near={neighbours(result, r.measured_on)} today={today} /></td></tr>)}</tbody></table>
        )}
      </section>
    </>
  );
}

async function Photos({ id, today, taken, premium, query }: { id: string; today: string; taken: Awaited<ReturnType<typeof monthPhotos>>; premium: boolean; query: GalleryQuery }) {
  const now=today.slice(0,7), month=photoMonth(query.month,today)??now;
  const photos=month===now?taken:await monthPhotos(id,month);
  const beside=(n:number)=>{const [y,m]=month.split("-").map(Number);return photoMonth(new Date(Date.UTC(y,m-1+n,1)).toISOString().slice(0,7),today);};
  const label=month.split("-").reverse().join(".");
  const [before,after]=[beside(-1),beside(1)];
  return (
    <>
      <section className="panel stack" id={"photos-"+month} aria-label={`סט חודשי ${label}`}>
        <h2>תמונות {month===now?"החודש":`של ${label}`}</h2>
        <nav className="pg-month" aria-label="חודש הצילום">
          {before?<Link href={`/app/progress?part=photos&month=${before}`}>לחודש הקודם</Link>:<span/>}
          <b>{label}</b>
          {after?<Link href={`/app/progress?part=photos&month=${after}`}>לחודש הבא</Link>:<span/>}
        </nav>
        <p>{measurements.spots.photos}</p>
        <Collection point="progress_media"><PhotoSlots key={month} month={month} photos={Object.fromEntries(photos.map(p=>[p.angle,p]))}/></Collection>
      </section>
      <section className="panel stack"><h2>השוואה וכל התמונות</h2><Gallery id={id} owner query={query} above={month}/></section>
      {premium&&<section className="panel stack"><h2>סרטוני טכניקה · עד שלושה בשבוע</h2><Collection point="progress_media"><Upload kind="technique_video"/></Collection></section>}
    </>
  );
}
