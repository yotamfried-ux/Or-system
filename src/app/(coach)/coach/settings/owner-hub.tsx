"use client";
import { attempt } from "@/lib/attempt";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { buildPiReport, saveAndPublishBusinessSetting, updatePiControls } from "./actions";

type SettingVersion = {
  id: string; revision: number; version: number; state: string; settings: Record<string, unknown>;
};
export interface BusinessSettingSnap {
  current: SettingVersion | null;
  versions: SettingVersion[];
}

// Preserve the version actually shown to this editor across unrelated refreshes.
function useSetting(snap: BusinessSettingSnap) {
  const [base, setBase] = useState(() => ({
    currentId: snap.current?.id ?? null,
    draft: snap.versions.find(v => v.state === "draft"),
  }));
  return {
    src: base.draft?.settings ?? snap.current?.settings ?? {},
    base,
    published: (id:string) => setBase({currentId:id, draft:undefined}),
  };
}

export function BusinessProfileForm({ snap }: { snap: BusinessSettingSnap }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const {src, base, published} = useSetting(snap);
  const [name, setName] = useState(String(src.business_name ?? ""));
  const [phone, setPhone] = useState(String(src.contact_phone ?? ""));
  const [email, setEmail] = useState(String(src.contact_email ?? ""));
  const [msg, setMsg] = useState<string | null>(null);

  function save(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    startTransition(async () => {
      const res = await attempt(() => saveAndPublishBusinessSetting(
        "profile",
        { business_name: name.trim(), ...(phone.trim() && {contact_phone:phone.trim()}),
          ...(email.trim() && {contact_email:email.trim()}), locale:"he-IL", time_zone:"Asia/Jerusalem" },
        "עדכון פרופיל עסקי ושפה",
        base.currentId, base.draft?.id, base.draft?.revision,
      ));
      setMsg(res.ok ? "פרופיל העסק פורסם ונשמר." : res.message);
      if (res.ok) { published(res.data); router.refresh(); }
    });
  }

  return (
    <form onSubmit={save} className="stack" style={{ gap: 12 }}>
      <div className="row" style={{ flexWrap: "wrap", gap: 10 }}>
        <div className="field"><label htmlFor="bp-name">שם העסק</label><input id="bp-name" maxLength={120} className="input" value={name} onChange={(e) => setName(e.target.value)} required /></div>
        <div className="field"><label htmlFor="bp-phone">טלפון / WhatsApp עסקי</label><input id="bp-phone" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
        <div className="field"><label htmlFor="bp-email">אימייל עסקי</label><input id="bp-email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <p className="meta">שפה עברית · שעון ישראל</p>
      </div>
      <div className="row" style={{ gap: 10, alignItems: "center" }}>
        <button type="submit" className="btn btn--quiet" disabled={pending}>שמירה ופרסום פרופיל</button>
        {msg && <span className="meta" role="status">{msg}</span>}
      </div>
    </form>
  );
}

export function NotificationPrefsForm({ snap }: { snap: BusinessSettingSnap }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const {src, base, published} = useSetting(snap);
  const quiet = src.quiet_hours as {start:string; end:string} | undefined;
  const [quietStart, setQuietStart] = useState(quiet?.start ?? "22:00");
  const [quietEnd, setQuietEnd] = useState(quiet?.end ?? "08:00");
  const [lead] = useState(src.reminder_lead_minutes);
  const [msg, setMsg] = useState<string | null>(null);

  function save(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    startTransition(async () => {
      const res = await attempt(() => saveAndPublishBusinessSetting(
        "notifications",
        { quiet_hours:{ start: quietStart, end: quietEnd },
          ...(typeof lead === "number" && {reminder_lead_minutes:lead}) },
        "עדכון העדפות התראה ושעות שקט",
        base.currentId, base.draft?.id, base.draft?.revision,
      ));
      setMsg(res.ok ? "העדפות ההתראות נשמרו." : res.message);
      if (res.ok) { published(res.data); router.refresh(); }
    });
  }

  return (
    <form onSubmit={save} className="stack" style={{ gap: 12 }}>
      <div className="row" style={{ flexWrap: "wrap", gap: 12, alignItems: "end" }}>
        <div className="field"><label htmlFor="nt-s">שעות שקט מ-</label><input id="nt-s" type="time" required className="input" value={quietStart} onChange={(e) => setQuietStart(e.target.value)} /></div>
        <div className="field"><label htmlFor="nt-e">עד</label><input id="nt-e" type="time" required className="input" value={quietEnd} onChange={(e) => setQuietEnd(e.target.value)} /></div>
        <p className="meta">תזכורות מדידה ממתינות לסיום שעות השקט לפי שעון ישראל. שעות זהות מבטלות את ההשתקה.</p>
      </div>
      <div className="row" style={{ gap: 10, alignItems: "center" }}>
        <button type="submit" className="btn btn--quiet" disabled={pending}>שמירת העדפות התראה</button>
        {msg && <span className="meta" role="status">{msg}</span>}
      </div>
    </form>
  );
}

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
  const [msg, setMsg] = useState<string | null>(null);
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
      setMsg(res.ok ? "ההגדרות נשמרו." : res.message);
      if (res.ok) router.refresh();
    });
  }

  function runAggregateBuild() {
    setMsg(null);
    startTransition(async () => {
      const res = await attempt(() => buildPiReport(closedMonth));
      setMsg(res.ok ? "מצב הדוח כעת — "+(stateLabel[(res.data as {state:string}).state]??"לא ידוע") : res.message);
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
        <details><summary>שדות הדוח המלאים</summary>
          <pre dir="ltr" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxWidth:"100%"}}>{JSON.stringify(preview.body,null,2)}</pre>
        </details>
        <button type="button" className="btn btn--ghost" disabled={pending||!canBuild} onClick={runAggregateBuild}>
          {preview.state==="failed"?"ניסיון מסירה נוסף":"הפקת דוח חודשי"}
        </button>
      </>}
      {msg&&<p className="meta" role="status">{msg}</p>}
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
