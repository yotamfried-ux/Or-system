"use client";
import { attempt } from "@/lib/attempt";
import * as Dialog from "@radix-ui/react-dialog";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { formatShortDate } from "@/lib/dates";
import { membershipRequest, privacyRequest, withdrawPrivacyRequest } from "./actions";

export function CancellationButton({ id, revision, pending: isPending, deadline }: { id: string; revision: number; pending: boolean; deadline: string | null }) {
  const router = useRouter(); const [busy, start] = useTransition(); const [err, setErr] = useState<string | null>(null); const [open, setOpen] = useState(false);
  const request = useRef<string|null>(null);
  const action = isPending ? "withdraw_cancellation" : "request_cancellation";
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild><button className="btn btn--quiet">{isPending ? "ביטול בקשת הסיום" : "בקשה לסיום המסגרת"}</button></Dialog.Trigger>
      <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog" dir="rtl">
          <Dialog.Title>{isPending ? "לבטל את בקשת הסיום?" : "לשלוח בקשה לסיום המסגרת?"}</Dialog.Title>
          <Dialog.Description className="muted">{isPending ? "המסגרת תמשיך כרגיל." : "הבקשה נשמרת עם תאריך היום. מועד ההודעה המוקדמת והתנאים נקבעים לפי התקנון שנחתם. אור תיצור קשר לגבי ההמשך."}{deadline ? ` מועד אחרון לפי התקנון: ${formatShortDate(deadline)}.` : ""}</Dialog.Description>
          {err && <p className="banner banner--urgent" role="alert" style={{ marginTop: 12 }}>{err}</p>}
          <div className="dialog-actions">
            <button className="btn btn--primary" disabled={busy} onClick={() => start(async () => { setErr(null); const r = await attempt(() => membershipRequest(id, revision, action, request.current ??= crypto.randomUUID()))
                .catch(()=>({ok:false as const,message:"לא התקבל אישור. אפשר לנסות לשלוח שוב."})); if (r.ok) { setOpen(false); router.refresh(); } else setErr(r.message); })}>{busy ? "שולח…" : isPending ? "כן, להמשיך במסגרת" : "שליחת הבקשה"}</button>
            <Dialog.Close asChild><button className="btn btn--ghost">חזרה</button></Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const kindLabel: [string, string][] = [["access", "עיון במידע שנשמר עליי"], ["export", "קבלת עותק של המידע"], ["correction", "תיקון מידע"], ["deletion", "מחיקת מידע"], ["restriction", "הגבלת השימוש"], ["objection", "התנגדות לשימוש"]];
export function PrivacyForm() {
  const router = useRouter(); const [busy, start] = useTransition();
  const [kind, setKind] = useState("access"); const [details, setDetails] = useState(""); const [confirm, setConfirm] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); if (!confirm) { setConfirm(true); return; } start(async () => { const r = await attempt(() => privacyRequest(kind, details)); setMsg({ ok: r.ok, text: r.ok ? "הבקשה נשלחה. התשובה תגיע בתוך המועד הקבוע בחוק." : r.message }); setConfirm(false); if (r.ok) { setDetails(""); router.refresh(); } }); }}>
      <div className="field"><label htmlFor="pr-kind">סוג הבקשה</label><select id="pr-kind" className="select" value={kind} onChange={(e) => { setKind(e.target.value); setConfirm(false); }}>{kindLabel.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
      <div className="field"><label htmlFor="pr-det">פרטים <span className="meta">(רשות)</span></label><textarea id="pr-det" className="textarea" maxLength={2000} value={details} onChange={(e) => setDetails(e.target.value)} /></div>
      {confirm && <p className="banner banner--info" role="status">לשלוח בקשת “{kindLabel.find(([k]) => k === kind)?.[1]}”? לחיצה נוספת תאשר.</p>}
      {msg && <p className={`banner ${msg.ok ? "banner--ok" : "banner--urgent"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
      <div className="row"><button className="btn btn--primary" disabled={busy}>{busy ? "שולח…" : confirm ? "אישור ושליחה" : "שליחת בקשה"}</button>{confirm && <button type="button" className="btn btn--quiet" onClick={() => setConfirm(false)}>ביטול</button>}</div>
    </form>
  );
}

export function WithdrawRequest({ id, label }: { id: string; label: string }) {
  const router = useRouter(); const [busy, start] = useTransition();
  const [ask, setAsk] = useState(false); const [err, setErr] = useState<string | null>(null);
  const withdraw = () => start(async () => {
    setErr(null);
    const r = await attempt(() => withdrawPrivacyRequest(id));
    if (!r.ok) setErr(r.message);
    if (r.ok || r.code === "decided") router.refresh();
  });
  return (
    <div className="stack-sm priv-withdraw">
      {ask ? <>
        <p role="status">לבטל את {label}? אפשר לשלוח בקשה חדשה בכל זמן.</p>
        <div className="row"><button className="btn btn--sm btn--primary" autoFocus disabled={busy} onClick={withdraw}>{busy ? "מבטלים…" : "כן, לבטל"}</button><button className="btn btn--sm btn--quiet" disabled={busy} onClick={() => { setAsk(false); setErr(null); }}>להשאיר</button></div>
      </> : <button className="btn btn--sm btn--quiet" onClick={() => setAsk(true)}>ביטול הבקשה<span className="sr-only">: {label}</span></button>}
      {err && <p className="banner banner--urgent" role="alert">{err}</p>}
    </div>
  );
}
