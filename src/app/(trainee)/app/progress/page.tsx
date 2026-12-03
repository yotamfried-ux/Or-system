import { requireTrainee } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { must } from "@/lib/supabase/must";
import { formatShortDate, localDate } from "@/lib/dates";
import { MetricsForm } from "./metrics-form";

export const metadata = { title: "התקדמות" };
const circLabel: Record<string, string> = { waist: "מותן", hips: "ירכיים", chest: "חזה", arm: "זרוע", thigh: "ירך" };

export default async function TraineeProgress() {
  const s = await requireTrainee();
  if (!s.relationshipId) return <div className="panel empty"><h3>החשבון עוד לא מחובר לאור</h3></div>;
  const supabase = await supabaseServer();
  const rows = must(await supabase.from("progress_metrics").select("measured_on, weight_kg, steps, body_fat_percent, circumferences_cm").eq("relationship_id", s.relationshipId).order("measured_on", { ascending: false }).limit(20), true) ?? [];
  const w = rows.filter((r) => r.weight_kg !== null);
  const delta = w.length >= 2 ? Number(w[0].weight_kg) - Number(w[w.length - 1].weight_kg) : null;
  return (
    <div className="stack" style={{ gap: 20, maxWidth: 860 }}>
      <header className="page-head"><div><h1>התקדמות</h1><p>המדידות נשמרות אצלך ואצל אור בלבד. אין צורך למדוד כל יום.</p></div></header>
      <section className="panel" aria-labelledby="new-t"><div className="panel-title"><h2 id="new-t">מדידה חדשה</h2></div><MetricsForm today={localDate(new Date())} /></section>
      <section className="panel panel--flush" aria-labelledby="hist-t">
        <div className="panel-title" style={{ padding: "16px 16px 0" }}><h2 id="hist-t">היסטוריה</h2>{delta !== null && <span className="meta">שינוי במשקל מאז <bdi className="num">{formatShortDate(w[w.length - 1].measured_on + "T12:00:00Z")}</bdi>: <bdi className="num">{delta > 0 ? "+" : ""}{delta.toFixed(1)}</bdi> ק״ג</span>}</div>
        {rows.length === 0 ? <p className="muted" style={{ padding: 16 }}>עוד אין מדידות.</p> : (
          <table className="dtable dtable--compact"><caption className="sr-only">מדידות לפי תאריך</caption>
            <thead><tr><th scope="col">תאריך</th><th scope="col">משקל</th><th scope="col">צעדים</th><th scope="col">היקפים</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.measured_on}><td><bdi className="num">{formatShortDate(r.measured_on + "T12:00:00Z")}</bdi></td><td data-label="משקל">{r.weight_kg !== null ? <><bdi className="num">{r.weight_kg}</bdi> ק״ג</> : "—"}</td><td data-label="צעדים"><bdi className="num">{r.steps ?? "—"}</bdi></td>
              <td data-label="היקפים">{Object.entries((r.circumferences_cm ?? {}) as Record<string, number>).map(([k, x]) => `${circLabel[k] ?? k} ${Number(x).toFixed(1)}`).join(" · ") || "—"}</td></tr>)}</tbody></table>
        )}
      </section>
      <section className="panel" aria-labelledby="ph-t"><div className="panel-title"><h2 id="ph-t">תמונות התקדמות</h2></div>
        <p className="muted">העלאת תמונות פרטיות דורשת אחסון מוצפן ותהליך אישור מחיקה. בגרסת הבדיקה הזו ההעלאה עדיין לא חוברה; התמונות לא נאספות.</p></section>
    </div>
  );
}
