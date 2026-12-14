"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { buildPiReport, saveAndPublishBusinessSetting, updatePiControls } from "./actions";

export interface BusinessSettingSnap {
  published?: { id: string; revision: number; version: number; settings: Record<string, unknown> } | null;
  draft?: { id: string; revision: number; settings: Record<string, unknown> } | null;
}

export function BusinessProfileForm({ snap }: { snap: BusinessSettingSnap | null }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const src = (snap?.draft?.settings ?? snap?.published?.settings ?? {}) as Record<string, string>;
  const [name, setName] = useState(src.business_name ?? "Momentus — אור");
  const [phone, setPhone] = useState(src.contact_phone ?? "0503501535");
  const [email, setEmail] = useState(src.contact_email ?? "");
  const [locale, setLocale] = useState(src.locale ?? "he-IL");
  const [tz, setTz] = useState(src.time_zone ?? "Asia/Jerusalem");
  const [msg, setMsg] = useState<string | null>(null);

  function save(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    startTransition(async () => {
      const res = await saveAndPublishBusinessSetting(
        "profile",
        { business_name: name, contact_phone: phone, contact_email: email, locale, time_zone: tz },
        "עדכון פרופיל עסקי ושפה",
        snap?.draft?.id,
        snap?.draft?.revision,
      );
      setMsg(res.ok ? "פרופיל העסק פורסם ונשמר." : res.message);
      if (res.ok) router.refresh();
    });
  }

  return (
    <form onSubmit={save} className="stack" style={{ gap: 12 }}>
      <div className="row" style={{ flexWrap: "wrap", gap: 10 }}>
        <div className="field"><label htmlFor="bp-name">שם העסק</label><input id="bp-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required /></div>
        <div className="field"><label htmlFor="bp-phone">טלפון / WhatsApp עסקי</label><input id="bp-phone" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
        <div className="field"><label htmlFor="bp-email">אימייל עסקי</label><input id="bp-email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div className="field">
          <label htmlFor="bp-loc">שפה</label>
          <select id="bp-loc" className="input" value={locale} onChange={(e) => setLocale(e.target.value)}>
            <option value="he-IL">עברית (he-IL)</option>
            <option value="en-US">English (en-US)</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="bp-tz">אזור זמן</label>
          <select id="bp-tz" className="input" value={tz} onChange={(e) => setTz(e.target.value)}>
            <option value="Asia/Jerusalem">Asia/Jerusalem</option>
          </select>
        </div>
      </div>
      <div className="row" style={{ gap: 10, alignItems: "center" }}>
        <button type="submit" className="btn btn--quiet" disabled={pending}>שמירה ופרסום פרופיל</button>
        {msg && <span className="meta" role="status">{msg}</span>}
      </div>
    </form>
  );
}

export function NotificationPrefsForm({ snap }: { snap: BusinessSettingSnap | null }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const src = (snap?.draft?.settings ?? snap?.published?.settings ?? {}) as Record<string, unknown>;
  const [quietStart, setQuietStart] = useState(String(src.quiet_hours_start ?? "22:00"));
  const [quietEnd, setQuietEnd] = useState(String(src.quiet_hours_end ?? "07:00"));
  const [emailAlerts, setEmailAlerts] = useState(src.email_alerts !== false);
  const [painAlerts, setPainAlerts] = useState(src.pain_alerts !== false);
  const [msg, setMsg] = useState<string | null>(null);

  function save(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    startTransition(async () => {
      const res = await saveAndPublishBusinessSetting(
        "notifications",
        { quiet_hours_start: quietStart, quiet_hours_end: quietEnd, email_alerts: emailAlerts, pain_alerts: painAlerts },
        "עדכון העדפות התראה ושעות שקט",
        snap?.draft?.id,
        snap?.draft?.revision,
      );
      setMsg(res.ok ? "העדפות ההתראות נשמרו." : res.message);
      if (res.ok) router.refresh();
    });
  }

  return (
    <form onSubmit={save} className="stack" style={{ gap: 12 }}>
      <div className="row" style={{ flexWrap: "wrap", gap: 12, alignItems: "end" }}>
        <div className="field"><label htmlFor="nt-s">שעות שקט מ-</label><input id="nt-s" type="time" className="input" value={quietStart} onChange={(e) => setQuietStart(e.target.value)} /></div>
        <div className="field"><label htmlFor="nt-e">עד</label><input id="nt-e" type="time" className="input" value={quietEnd} onChange={(e) => setQuietEnd(e.target.value)} /></div>
        <label className="ex-col"><input type="checkbox" checked={emailAlerts} onChange={(e) => setEmailAlerts(e.target.checked)} /><span>התראות אימייל</span></label>
        <label className="ex-col"><input type="checkbox" checked={painAlerts} onChange={(e) => setPainAlerts(e.target.checked)} /><span>התראות כאב וציון נמוך</span></label>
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
    consent_coverage?: { local_measurement?: number };
    queue?: { id: string; window_start: string; state: string; rows?: number; suppressed?: number }[];
  } | null;
  preview: { body?: { rows?: unknown[] }; suppressed?: number; state?: string } | null;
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
  };

  function saveControls() {
    setMsg(null);
    startTransition(async () => {
      const res = await updatePiControls(localM, researchE);
      setMsg(res.ok ? "בקרות Product Intelligence עודכנו." : res.message);
      if (res.ok) router.refresh();
    });
  }

  function runAggregateBuild() {
    setMsg(null);
    startTransition(async () => {
      const res = await buildPiReport(closedMonth);
      setMsg(res.ok ? "דוח אגרגטיבי נבנה בהצלחה (ללא מידע מזהה או רפואי גולמי)." : res.message);
      if (res.ok) router.refresh();
    });
  }

  return (
    <div className="stack" style={{ gap: 12 }}>
      <p className="meta">
        מדידה וטלמטריה אגרגטיבית בלבד. לעולם לא מועבר מידע רפואי גולמי, פרטים מזהים או היסטוריית פעילות אישית. ייצוא מחקרי חיצוני נותר כבוי כברירת מחדל עד לאישור ייעודי.
      </p>
      <div className="row" style={{ flexWrap: "wrap", gap: 14 }}>
        <label className="ex-col">
          <input type="checkbox" checked={localM} onChange={(e) => setLocalM(e.target.checked)} />
          <span>מדידת UX מקומית (Local Measurement)</span>
        </label>
        <label className="ex-col">
          <input type="checkbox" checked={researchE} onChange={(e) => setResearchE(e.target.checked)} />
          <span>מתג ייצוא מחקרי חיצוני (Kill Switch — דורש אישור נפרד)</span>
        </label>
      </div>
      <div className="tiles">
        <div className="tile"><span>הסכמות למדידה מקומית</span><b className="num">{controls?.consent_coverage?.local_measurement ?? 0}</b></div>
        <div className="tile"><span>שורות אגרגטיביות ({closedMonth.slice(0, 7)})</span><b className="num">{preview?.body?.rows?.length ?? 0} ({preview?.suppressed ?? 0} מודחקות, k≥{controls?.k_threshold ?? 20})</b></div>
        <div className="tile"><span>סטטוס דוח אחרון</span><b>{(latestQueued?.state && stateLabel[latestQueued.state]) ?? (preview?.state && stateLabel[preview.state]) ?? "טרם הופק"}</b></div>
      </div>
      <div className="row" style={{ gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <button type="button" className="btn btn--quiet" disabled={pending} onClick={saveControls}>שמירת בקרות פרטיות</button>
        <button type="button" className="btn btn--ghost" disabled={pending} onClick={runAggregateBuild}>הפקת / ניסיון חוזר לדוח אגרגטיבי</button>
        {msg && <span className="meta" role="status">{msg}</span>}
      </div>
    </div>
  );
}
