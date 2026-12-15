import { Upload } from "@/components/media";
import { Gallery } from "@/components/gallery";
import { preferences } from "@/server/trainee";
import { setSides } from "@/components/guide-actions";
import measurements from "@/content/measurements.json";
import { requireService } from "@/lib/session";
import { requestDb } from "@/lib/db/server";
import { must } from "@/lib/db/must";
import { formatShortDate, localDate } from "@/lib/dates";
import { measurementsDue } from "@/lib/measurements";
import { LineChart } from "@/components/ui/line-chart";
import { Icon } from "@/components/ui/icons";
import { MetricsForm } from "./metrics-form";

export const metadata = { title: "התקדמות" };
const circLabel: Record<string, string> = { waist: "מותן", abdomen:"בטן", hips: "אגן", chest: "חזה", arm: "זרוע", thigh: "ירך" };
const short = (d: string) => formatShortDate(d + "T12:00:00Z");

export default async function TraineeProgress() {
  const s = await requireService();
  if (!s.relationshipId) return <div className="panel empty"><h3>החשבון עוד לא מחובר לאור</h3></div>;
  const storeDb = await requestDb();
  const today = localDate(new Date());
  const rows = must(await storeDb.from("progress_metrics").select("measured_on, weight_kg, steps, body_fat_percent, circumferences_cm, note").eq("relationship_id", s.relationshipId).order("measured_on", { ascending: false }).limit(60), true) ?? [];
  const prefs=await preferences(s.relationshipId);
  const w = rows.filter((r) => r.weight_kg !== null);
  const delta = w.length >= 2 ? Number(w[0].weight_kg) - Number(w[w.length - 1].weight_kg) : null;
  const due = measurementsDue(rows, today);
  const circOf = (r: (typeof rows)[number]) => (r.circumferences_cm ?? {}) as Record<string, number>;
  const circKeys = Object.keys(circLabel).filter((k) => rows.some((r) => circOf(r)[k] !== undefined));
  const weightSeries = [{ key: "weight", label: "משקל", points: w.map((r) => ({ date: r.measured_on, value: Number(r.weight_kg) })) }];
  const circSeries = circKeys.map((k) => ({ key: k, label: circLabel[k], points: rows.filter((r) => circOf(r)[k] !== undefined).map((r) => ({ date: r.measured_on, value: Number(circOf(r)[k]) })) }));
  const circDue = due.find((d) => d.kind === "circumferences")?.due ?? false;

  return (
    <div className="stack" style={{ gap: 20, maxWidth: 920, marginInline: "auto", width: "100%" }}>
      <header className="page-head"><div><h1>התקדמות</h1><p>משקל פעם בשבוע, היקפים פעם בחודש. המדידות נשמרות אצלך ואצל אור בלבד.</p></div></header>

      <section className="pg-due" aria-label="תזכורות מדידה">
        {due.map((d) => (
          <div key={d.kind} className={`pg-due__item ${d.due ? "is-alert" : "is-ok"}`} role={d.due ? "note" : undefined}>
            <span className="pg-due__icon" aria-hidden="true"><Icon name={d.due ? "clock" : "check"} size={18} /></span>
            <span className="pg-due__text">
              <b>{d.due ? `הגיע הזמן למדוד ${d.label}` : `${d.label}: הכול מעודכן`}</b>
              <span className="meta">{d.cadence} · {d.last ? <>מדידה אחרונה <bdi className="num">{short(d.last)}</bdi>{!d.due && <> · הבאה ב־<bdi className="num">{short(d.dueOn)}</bdi></>}</> : "עוד לא נמדד"}</span>
            </span>
          </div>
        ))}
      </section>

      <section className="panel stack">
        <details><summary>{measurements.guide[0]}</summary>
          {measurements.guide.slice(1).map(line=><p key={line} style={{marginBlock:10}}>{/^\d/.test(line)?<b>{line}</b>:line}</p>)}
        </details>
        <p>{s.displayName} · תחילת ליווי {prefs?.starts_on?short(prefs.starts_on):"טרם נקבע"}</p>
        {prefs?.arm && prefs?.leg ? <p>צד קבוע למדידה · יד {prefs.arm==="right"?"ימין":"שמאל"} · רגל {prefs.leg==="right"?"ימין":"שמאל"}</p> :
          <form action={setSides} className="form-grid">
            {["arm","leg"].map(key=><label key={key} className="field">{key==="arm"?"יד קבועה":"רגל קבועה"}<select name={key} className="select" required><option value="">בחירה</option><option value="right">ימין</option><option value="left">שמאל</option></select></label>)}
            <button className="btn">שמירת צד קבוע</button>
          </form>}
        {w.length>1&&<p>שינוי מהשקילה הקודמת · <bdi>{(Number(w[0].weight_kg)-Number(w[1].weight_kg)).toFixed(2)}</bdi> ק״ג</p>}
      </section>
      <section className="panel" aria-labelledby="new-t"><div className="panel-title"><h2 id="new-t">מדידה חדשה</h2></div><MetricsForm today={today} openCirc={circDue} /></section>

      {(w.length > 0 || circSeries.length > 0) && (
        <div className="pg-charts">
          <section className="panel" aria-labelledby="cw-t">
            <div className="panel-title"><h2 id="cw-t">משקל לאורך זמן</h2>{delta !== null && <span className="meta"><bdi className="num">{delta > 0 ? "+" : ""}{delta.toFixed(1)}</bdi> ק״ג מאז <bdi className="num">{short(w[w.length - 1].measured_on)}</bdi></span>}</div>
            {w.length ? <LineChart series={weightSeries} unit="ק״ג" title="משקל לאורך זמן" /> : <p className="muted">עוד אין מדידות משקל.</p>}
            {w.length === 1 && <p className="meta" style={{ marginTop: 8 }}>הגרף יתמלא אחרי המדידה הבאה.</p>}
          </section>
          <section className="panel" aria-labelledby="cc-t">
            <div className="panel-title"><h2 id="cc-t">היקפים לאורך זמן</h2><span className="meta">ס״מ</span></div>
            {circSeries.length ? <LineChart series={circSeries} unit="ס״מ" title="היקפים לאורך זמן" /> : <p className="muted">עוד אין מדידות היקפים. מודדים פעם בחודש באותה שעה ביום.</p>}
          </section>
        </div>
      )}

      <section className="panel panel--flush" aria-labelledby="hist-t">
        <div className="panel-title" style={{ padding: "16px 16px 0" }}><h2 id="hist-t">היסטוריה</h2></div>
        {rows.length === 0 ? <p className="muted" style={{ padding: 16 }}>עוד אין מדידות. המדידה הראשונה היא נקודת ההתחלה שלך.</p> : (
          <table className="dtable dtable--compact"><caption className="sr-only">מדידות לפי תאריך</caption>
            <thead><tr><th scope="col">תאריך</th><th scope="col">משקל</th><th scope="col">צעדים</th><th scope="col">היקפים</th><th scope="col">תחושה כללית</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.measured_on}><td><bdi className="num">{short(r.measured_on)}</bdi></td><td data-label="משקל">{r.weight_kg !== null ? <><bdi className="num">{r.weight_kg}</bdi> ק״ג</> : "—"}</td><td data-label="צעדים"><bdi className="num">{r.steps ?? "—"}</bdi></td>
              <td data-label="היקפים">{Object.entries(circOf(r)).map(([k, x]) => `${circLabel[k] ?? k} ${Number(x).toFixed(1)}`).join(" · ") || "—"}</td>
              <td data-label="תחושה כללית" className="pg-note">{r.note || "—"}</td></tr>)}</tbody></table>
        )}
      </section>
      <section className="panel" aria-labelledby="ph-t"><div className="panel-title"><h2 id="ph-t">תמונות התקדמות</h2></div>
        <p>סט חודשי · חזית, פרופיל וגב. העלאה נוספת לאותה זווית מחליפה את התמונה לחודש זה.</p>
        <Upload kind="progress_photo"/></section>
      {prefs?.tier==="premium"&&<section className="panel stack"><h2>סרטוני טכניקה · עד שלושה בשבוע</h2><Upload kind="technique_video"/></section>}
      <section className="panel stack"><h2>הקבצים שלי</h2><Gallery id={s.relationshipId} owner/></section>
    </div>
  );
}
