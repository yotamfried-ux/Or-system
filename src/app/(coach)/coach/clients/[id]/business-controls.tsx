"use client";
import { attempt as answered } from "@/lib/attempt";
import { useOutcome } from "./outcome";
import { formatShortDate } from "@/lib/dates";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  cancelMembership,
  freezeMembership,
  liftBookingRestriction,
  renewMembership,
  restrictBookings,
  updateCustomerContact,
} from "./actions";

export function MembershipLifecycleControls({
  relationshipId,
  membershipId,
  revision,
  status,
  cancellation,
  today,
}: {
  relationshipId: string;
  membershipId: string;
  revision: number;
  status: string;
  cancellation: "requested" | "due" | null;
  today: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [freezeStart, setFreezeStart] = useState(today);
  const [freezeEnd, setFreezeEnd] = useState(today);
  const [cancelReason, setCancelReason] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const announce = useOutcome();

  const attempt=useRef<{fingerprint:string;id:string}|null>(null);
  function ticket(action:string,...fields:string[]) {
    const fingerprint=JSON.stringify([membershipId,revision,action,...fields]);
    if(attempt.current?.fingerprint!==fingerprint) attempt.current={fingerprint,id:crypto.randomUUID()};
    return attempt.current.id;
  }
  function run(fn: () => Promise<{ ok: boolean; message?: string }>, okText: string, done: (text: string) => void = setMsg) {
    setMsg(null);
    startTransition(async () => {
      const res = await fn().catch(()=>({ok:false,message:"לא התקבל אישור. אפשר לנסות שוב עם אותם פרטים."}));
      if (res.ok) { done(okText); router.refresh(); }
      else setMsg(res.message ?? "הפעולה נכשלה.");
    });
  }

  return (
    <div className="stack" style={{ gap: 12, marginTop: 12 }}>
      {cancellation ? <p className="meta">התקבלה בקשת סיום. אפשר לסיים את המסגרת מתום התקופה.</p> :
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <button
          type="button"
          className="btn btn--quiet"
          disabled={pending}
          onClick={() => run(() => renewMembership(relationshipId, membershipId, revision, ticket("renew")), "המסגרת חודשה.")}
        >
          חידוש מסגרת
        </button>
      </div>}

      {status === "active" && !cancellation && (
        <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "end" }}>
          <div className="field">
            <label htmlFor="fr-s">הקפאה מ-</label>
            <input id="fr-s" required type="date" className="input" value={freezeStart} onChange={(e) => setFreezeStart(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="fr-e">יום החזרה לאימונים</label>
            <input id="fr-e" required type="date" className="input" value={freezeEnd} onChange={(e) => setFreezeEnd(e.target.value)} />
          </div>
          <button
            type="button"
            className="btn btn--ghost"
            disabled={pending}
            data-needs={!freezeStart?"fr-s":!freezeEnd?"fr-e":undefined}
            onClick={() => run(() => freezeMembership(relationshipId, membershipId, revision, ticket("freeze",freezeStart,freezeEnd), freezeStart, freezeEnd), "ההקפאה נשמרה.")}
          >
            הקפאת מסגרת
          </button>
        </div>
      )}

      {cancellation==="due" && <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "end" }}>
        <div className="field" style={{ minWidth: 220 }}>
          <label htmlFor="can-r">סיבת סיום מסגרת</label>
          <input id="can-r" maxLength={500} type="text" className="input" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="למשל: סיום ביוזמת לקוחה" />
        </div>
        <button
          type="button"
          className="btn btn--ghost"
          disabled={pending}
          data-needs={cancelReason.trim() ? undefined : "can-r"}
          onClick={() => run(() => cancelMembership(relationshipId, membershipId, revision, ticket("cancel",cancelReason), cancelReason), "המסגרת בוטלה.", announce)}
        >
          סיום / ביטול מסגרת
        </button>
      </div>}
      {msg && <p className="meta" role="status">{msg}</p>}
    </div>
  );
}

export function BookingRestrictionControls({
  relationshipId,
  restrictions,
}: {
  relationshipId: string;
  restrictions: { id: string; actions: string[]; reason: string; starts_at: string; ends_at: string | null }[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [reason, setReason] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [actions, setActions] = useState<string[]>(["schedule"]);
  const attempt = useRef<{fingerprint:string;id:string}|null>(null);
  const labels:Record<string,string> = {schedule:"קביעת אימון",move:"שינוי מועד",group_enroll:"הרשמה לקבוצה"};
  const [liftReason, setLiftReason] = useState("הוסדר מול המתאמנת");
  const [msg, setMsg] = useState<string | null>(null);

  const toggleAction = (a: string) =>
    setActions((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));

  function add(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    startTransition(async () => {
      const fingerprint = JSON.stringify([relationshipId, actions, reason, endsOn]);
      if (attempt.current?.fingerprint !== fingerprint) attempt.current={fingerprint,id:crypto.randomUUID()};
      const res = await restrictBookings(relationshipId, actions, reason, attempt.current.id, endsOn || undefined)
        .catch(()=>({ok:false as const,message:"לא התקבל אישור. אפשר לנסות שוב עם אותם פרטים."}));
      setMsg(res.ok ? "הגבלת ההזמנות נשמרה." : res.message);
      if (res.ok) { attempt.current=null; setReason(""); setEndsOn(""); router.refresh(); }
    });
  }

  function lift(id: string) {
    setMsg(null);
    startTransition(async () => {
      const res = await answered(() => liftBookingRestriction(id, relationshipId, liftReason));
      setMsg(res.ok ? "ההגבלה הוסרה." : res.message);
      if (res.ok) router.refresh();
    });
  }

  return (
    <div className="stack" style={{ gap: 12 }}>
      {restrictions.length > 0 ? (
        <ul className="stack" style={{ gap: 8, listStyle: "none", padding: 0, margin: 0 }}>
          {restrictions.map((r) => (
            <li key={r.id} className="banner banner--urgent row" style={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <div>
                <strong>הגבלה פעילה ({r.actions.map(a=>labels[a] ?? a).join(", ")})</strong>: {r.reason}
                {r.ends_at && <span className="meta"> · עד {formatShortDate(new Date(Date.parse(r.ends_at)-1))}</span>}
              </div>
              <div className="row" style={{ gap: 6, alignItems: "center" }}>
                <input
                  type="text"
                  className="input"
                  value={liftReason}
                  onChange={(e) => setLiftReason(e.target.value)}
                  aria-label="סיבת שחרור"
                  style={{ width: 160 }}
                />
                <button type="button" className="btn btn--sm btn--quiet" disabled={pending} onClick={() => lift(r.id)}>
                  שחרור הגבלה
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="meta">אין הגבלות הזמנה פעילות.</p>
      )}

      <form onSubmit={add} className="row" style={{ flexWrap: "wrap", gap: 10, alignItems: "end" }}>
        <div className="field" style={{ minWidth: 200 }}>
          <label htmlFor="rst-r">סיבת הגבלת הזמנות</label>
          <input id="rst-r" minLength={3} maxLength={500} type="text" className="input" value={reason} onChange={(e) => setReason(e.target.value)} required placeholder="למשל: אי-הגעה חוזרת" />
        </div>
        <div className="field">
          <label htmlFor="rst-e">תוקף עד (אופציונלי)</label>
          <input id="rst-e" type="date" className="input" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
        </div>
        <fieldset data-require-one="" className="row" style={{border:0,padding:0,margin:0,gap:10,flexWrap:"wrap"}}><legend className="sr-only">על מה חלה ההגבלה</legend>
        {Object.entries(labels).map(([action,label])=><label key={action} className="ex-col"><input type="checkbox" checked={actions.includes(action)} onChange={()=>toggleAction(action)} /><span>{label}</span></label>)}
        </fieldset>
        <button type="submit" className="btn btn--quiet" disabled={pending}>הגבלת הזמנה</button>
      </form>
      {msg && <p className="meta" role="status">{msg}</p>}
    </div>
  );
}

export function CustomerContactEditor({
  relationshipId,
  revision,
  initial,
}: {
  relationshipId: string;
  revision: number;
  initial: { full_name: string; email: string; phone: string; city: string };
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [form, setForm] = useState(initial);
  const [shownRevision, setShownRevision] = useState(revision);
  const [msg, setMsg] = useState<string | null>(null);

  function save(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    startTransition(async () => {
      const res = await answered(() => updateCustomerContact(relationshipId, shownRevision, form));
      setMsg(res.ok ? "פרטי הקשר עודכנו." : res.message);
      if (res.ok) {setShownRevision(shownRevision+1); router.refresh();}
    });
  }

  return (
    <form onSubmit={save} className="row" style={{ flexWrap: "wrap", gap: 10, alignItems: "end" }}>
      <div className="field"><label htmlFor="cc-n">שם מלא</label><input id="cc-n" className="input" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></div>
      <div className="field"><label htmlFor="cc-e">אימייל ליצירת קשר בלבד</label><input id="cc-e" type="email" className="input ltr" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
      <div className="field"><label htmlFor="cc-p">טלפון</label><input id="cc-p" type="tel" inputMode="tel" className="input ltr" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
      <div className="field"><label htmlFor="cc-c">עיר</label><input id="cc-c" className="input" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></div>
      <button type="submit" className="btn btn--quiet" disabled={pending}>שמירת פרטי קשר</button>
      {msg && <span className="meta" role="status">{msg}</span>}
    </form>
  );
}
