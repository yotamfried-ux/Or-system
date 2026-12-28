"use client";
import { attempt } from "@/lib/attempt";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { buildPiReport, updatePiControls } from "./actions";
import { Said, type SaidText } from "@/components/ui/said";

function prevMonthStart(today: string) {
  const [y, m] = today.slice(0, 7).split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return d.toISOString().slice(0, 10);
}

export function ProductIntelligencePanel({
  controls,
  preview,
  today,
}: {
  controls: {
    local_measurement_enabled?: boolean;
    research_export_enabled?: boolean;
    measurement_approved?: boolean;
    export_approved?: boolean;
    k_threshold?: number;
    consent_coverage?: { local_measurement?: number; product_research?:number };
    queue?: { id: string; window_start: string; state: string; rows: number; attempts:number; receiver_code?:string; sent_at?:string }[];
  } | null;
  preview: { body?: {schema_version:number; window_start:string; window_end:string; release_group:string;
    installation_code:string;rows:{metric_id:string;eligible_distinct:number;numerator:number;denominator:number}[]};
    suppressed?:string[]; state?:string } | null;
  today: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [localM, setLocalM] = useState(Boolean(controls?.local_measurement_enabled));
  const [researchE, setResearchE] = useState(Boolean(controls?.research_export_enabled));
  const [msg, setMsg] = useState<SaidText>(null);
  const closedMonth = prevMonthStart(today);
  const latestQueued = controls?.queue?.[0];
  const stateLabel: Record<string, string> = {
    not_built: "טרם הופק",
    queued: "ממתין לשליחה",
    sent: "נשלח",
    cancelled: "בוטל",
    failed: "נכשל",
    suppressed:"לא נשלח בגלל גודל הקבוצה",
  };

  const labels:Record<string,string>={
    paid_conversion:"מעבר לתשלום ראשון",renewal_rate:"חידוש מסלול",churn_rate:"סיום ללא חידוש",
    refund_rate:"החזרים",task_success:"השלמת משימה",
  };
  const canBuild=controls?.research_export_enabled && controls.export_approved &&
    (preview?.state==="not_built"||preview?.state==="failed");
  function saveControls() {
    setMsg(null);
    startTransition(async () => {
      const res = await attempt(() => updatePiControls(localM, researchE));
      setMsg({ ok: res.ok, text: res.ok ? "ההגדרות נשמרו." : res.message });
      if (res.ok) router.refresh();
    });
  }

  function runAggregateBuild() {
    setMsg(null);
    startTransition(async () => {
      const res = await attempt(() => buildPiReport(closedMonth));
      setMsg({ ok: res.ok, text: res.ok ? "מצב הדוח כעת — "+(stateLabel[(res.data as {state:string}).state]??"לא ידוע") : res.message });
      if (res.ok) router.refresh();
    });
  }

  if(!controls) return <p role="alert">לא ניתן לקרוא את מצב בקרות הפרטיות. יש לרענן לפני שינוי.</p>;
  return (
    <div className="stack" style={{gap:14}}>
      <p>מחקר חיצוני מחייב אישור נפרד והסכמה של כל משתתף. כיבוי הייצוא מבטל את כל הדוחות הממתינים. דוחות שכבר נמסרו נשארים בהיסטוריה.</p>
      <div className="tiles">
        <div className="tile"><span>הסכמות למדידה מקומית</span><b className="num">{controls.consent_coverage?.local_measurement ?? "—"}</b></div>
        <div className="tile"><span>הסכמות למחקר חיצוני</span><b className="num">{controls.consent_coverage?.product_research ?? "—"}</b></div>
        <div className="tile"><span>מצב הדוח האחרון</span><b>{latestQueued ? stateLabel[latestQueued.state]??"לא ידוע":"טרם הופק"}</b></div>
      </div>
      <div className="stack-sm">
        <label className="ex-col">
          <input type="checkbox" disabled={pending||(!controls.measurement_approved&&!controls.local_measurement_enabled)} checked={localM} onChange={e=>setLocalM(e.target.checked)}/>
          <span>מדידה מקומית של השימוש באפליקציה{!controls.measurement_approved&&" · ממתינה לאישור"}</span>
        </label>
        <label className="ex-col">
          <input type="checkbox" disabled={pending||(!controls.export_approved&&!controls.research_export_enabled)} checked={researchE} onChange={e=>setResearchE(e.target.checked)}/>
          <span>ייצוא דוחות מחקר חיצוניים{!controls.export_approved&&" · ממתין לאישור"}</span>
        </label>
        <button type="button" className="btn btn--quiet" disabled={pending} onClick={saveControls}>שמירת בקרות פרטיות</button>
      </div>
      <h3>תצוגת דוח · <bdi>{closedMonth.slice(0,7)}</bdi></h3>
      {!preview?.body?<p role="alert">התצוגה אינה זמינה כרגע.</p>:<>
        <p>{stateLabel[preview.state??""]??"לא ידוע"} · סף הפרטיות הוא {controls.k_threshold} אנשים לפחות בכל קבוצה ובקבוצה המשלימה.</p>
        {preview.body.rows.map(row=><div className="tile" key={row.metric_id}>
          <b>{labels[row.metric_id]??row.metric_id}</b>
          <span>{row.numerator} מתוך {row.denominator} · {row.eligible_distinct} משתתפים מתאימים</span>
        </div>)}
        {!preview.body.rows.length&&<p>אין נתונים מתאימים למסירה בחודש הזה.</p>}
        {!!preview.suppressed?.length&&<p>מדדים שהוסתרו כדי לשמור על פרטיות המשתתפים — {preview.suppressed.map(k=>labels[k]??k).join(" · ")}</p>}
        <details className="fold"><summary>שדות הדוח המלאים</summary>
          <pre dir="ltr" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxWidth:"100%"}}>{JSON.stringify(preview.body,null,2)}</pre>
        </details>
        <button type="button" className="btn btn--ghost" disabled={pending||!canBuild} onClick={runAggregateBuild}>
          {preview.state==="failed"?"ניסיון מסירה נוסף":"הפקת דוח חודשי"}
        </button>
      </>}
      <Said said={msg}/>
      <details><summary>היסטוריית מסירה · עד 24 דוחות אחרונים</summary>
        {!controls.queue?.length?<p>עדיין אין דוחות.</p>:<ul className="stack-sm">
          {controls.queue.map(item=><li key={item.id}>
            <bdi>{item.window_start.slice(0,7)}</bdi> · {stateLabel[item.state]??"לא ידוע"} · {item.rows} מדדים · {item.attempts} ניסיונות
            {item.sent_at&&<> · <bdi>{new Date(item.sent_at).toLocaleString("he-IL",{timeZone:"Asia/Jerusalem"})}</bdi></>}
            {item.receiver_code&&<> · <bdi>{item.receiver_code}</bdi></>}
          </li>)}
        </ul>}
      </details>
    </div>
  );
}
