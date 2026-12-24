"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { attempt } from "@/lib/attempt";
import { formatShortDate, localDate } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import { removeCertificate } from "./actions";

export type CertificateFile = { id: string; issued_on: string; added_at: string; pdf: boolean };
export type CertificateState = { needed: boolean; files: CertificateFile[] };

const reasons: Record<string, string> = {
  date: "האישור צריך להיות מ-3 החודשים האחרונים. יש לבדוק את תאריך ההנפקה.",
  file: "הקובץ לא נפתח. אפשר לצרף תמונה (JPEG או PNG) או PDF, עד 10 מ״ב.",
  limit: "כבר צורפו 5 קבצים. אפשר להסיר קובץ שלא צריך ולצרף אחר.",
  changed: "הצהרת הבריאות השתנתה בינתיים. יש לרענן את העמוד.",
};

export function CertificateList({ files, onRemove, busy }: { files: CertificateFile[]; onRemove?: (id: string) => void; busy?: boolean }) {
  // The address of the page goes along (no "noreferrer"): with both areas open in one browser it says who is asking.
  return <ul className="cert-list">{files.map((f, i) => (
    <li key={f.id}>
      <span><b>אישור רפואי{files.length > 1 ? ` ${i + 1}` : ""}</b><span className="meta">הונפק ב-<bdi className="num">{formatShortDate(f.issued_on)}</bdi> · צורף ב-<bdi className="num">{formatShortDate(f.added_at)}</bdi></span></span>
      <span className="row">
        <a className="btn btn--sm btn--quiet" href={`/api/v1/health/clearance/${f.id}`} target="_blank" rel="noopener">{f.pdf ? "הורדת המסמך" : "צפייה במסמך"}{files.length > 1 && <span className="sr-only"> {i + 1}</span>}</a>
        {onRemove && <button type="button" className="btn btn--sm btn--ghost" disabled={busy} onClick={() => onRemove(f.id)}>הסרה{files.length > 1 && <span className="sr-only"> של מסמך {i + 1}</span>}</button>}
      </span>
    </li>))}</ul>;
}

export function Certificate({ state }: { state: CertificateState }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [id, setId] = useState(() => crypto.randomUUID());
  const [issued, setIssued] = useState(""); const [file, setFile] = useState<File | null>(null);
  const [more, setMore] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const open = state.files.length === 0 || more;

  const send = () => start(async () => {
    setMsg(null);
    if (!file) return setMsg({ ok: false, text: "יש לבחור צילום או קובץ של האישור." });
    if (file.size > 10 * 1024 * 1024) return setMsg({ ok: false, text: reasons.file });
    const body = new FormData(); body.set("id", id); body.set("issued", issued); body.set("file", file);
    const response = await fetch("/api/v1/health/clearance", { method: "POST", body, signal: AbortSignal.timeout(60_000) }).catch(() => null);
    if (response?.status === 201) {
      setId(crypto.randomUUID()); setIssued(""); setFile(null); setMore(false);
      setMsg({ ok: true, text: "האישור צורף, ואור רואה אותו." });
      router.refresh(); return;
    }
    const reason = response ? (await response.json().catch(() => ({})) as { reason?: string }).reason : undefined;
    // The same id goes with the same file, so sending again never attaches it twice.
    setMsg({ ok: false, text: reasons[reason ?? ""] ?? "האישור לא נשלח. הפרטים נשארו כאן, ואפשר לנסות שוב." });
  });
  const remove = (target: string) => start(async () => {
    setMsg(null);
    const r = await attempt(() => removeCertificate(target));
    setMsg(r.ok ? { ok: true, text: "המסמך הוסר." } : { ok: false, text: r.message });
    if (r.ok) router.refresh();
  });

  return (
    <div className="stack-sm" id="certificate" style={{ scrollMarginTop: 96 }}>
      <h3>אישור רפואי</h3>
      {state.files.length > 0 ? <CertificateList files={state.files} onRemove={remove} busy={pending} />
        : <p>סומנה תשובה ״כן״, ולכן צריך לצרף אישור רפואי המאשר ביצוע פעילות גופנית, מ-3 החודשים האחרונים. אור רואה את האישור. אפשר לצרף גם אחר כך, מאזור החשבון.</p>}
      {msg && <p className={`banner ${msg.ok ? "banner--ok" : "banner--urgent"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
      {!open ? state.files.length < 5 && <button type="button" className="btn btn--sm btn--quiet" style={{ justifySelf: "start" }} onClick={() => { setMsg(null); setMore(true); }}><Icon name="plus" size={16} />צירוף מסמך נוסף</button>
        : <form className="stack" aria-label="צירוף אישור רפואי" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <div className="field" style={{ maxWidth: 260 }}><label htmlFor="ce-issued">תאריך הנפקת האישור</label>
            <input id="ce-issued" type="date" className="input" required max={localDate(new Date())} disabled={pending} value={issued} onChange={(e) => setIssued(e.target.value)} /></div>
          <div className="field"><span className="label" id="ce-file-l">האישור <span className="meta">תמונה או PDF, עד 10 מ״ב</span></span>
            <div className="file-pick">
              <input id="ce-file" className="file-pick__input" type="file" required aria-labelledby="ce-file-l" accept="image/jpeg,image/png,application/pdf" disabled={pending}
                onChange={(e) => { setFile(e.target.files?.[0] ?? null); setId(crypto.randomUUID()); }} />
              <label htmlFor="ce-file" className="btn btn--sm btn--quiet"><Icon name="camera" size={18} />צילום או בחירת קובץ</label>
              <span className="file-pick__name" dir="auto">{file?.name ?? "לא נבחר קובץ"}</span>
            </div></div>
          <button className="btn btn--primary" style={{ justifySelf: "start" }} disabled={pending}>{pending ? "שולח…" : "צירוף האישור"}</button>
        </form>}
    </div>
  );
}
