"use client";
import { attempt as answered } from "@/lib/attempt";
import { useOutcome } from "./outcome";
import { addDaysIso, addMonthsIso, formatShortDate } from "@/lib/dates";
import { guideTo } from "@/components/required-guide";
import { Fold } from "@/components/ui/fold";
import { ConfirmDialog } from "@/components/coach/confirm-dialog";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Said, type SaidText } from "@/components/ui/said";
import {
  cancelMembership,
  endCoaching,
  freezeMembership,
  liftBookingRestriction,
  renewMembership,
  restrictBookings,
  revokeFreeze,
  updateCustomerContact,
} from "./actions";

export type FreezeInfo = {
  maxDays: number | null; noticeDays: number | null; extendsTerm: boolean;
  items: { id: string; startsOn: string; endsOn: string }[];
};
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

export function MembershipLifecycleControls({
  relationshipId,
  membershipId,
  revision,
  status,
  cancellation,
  today,
  term,
  price,
  freeze,
}: {
  relationshipId: string;
  membershipId: string;
  revision: number;
  status: string;
  cancellation: "requested" | "due" | null;
  today: string;
  /** What renewing changes. `months` is null when the length is not known here. */
  term: { endsOn: string; months: number | null; sessions: number | null };
  /** What the new period will cost, as agreed. Null when no price was agreed for it. */
  price: string | null;
  freeze: FreezeInfo;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [freezeStart, setFreezeStart] = useState(today);
  const [freezeEnd, setFreezeEnd] = useState(today);
  const [cancelReason, setCancelReason] = useState("");
  const [msg, setMsg] = useState<SaidText>(null);
  const announce = useOutcome();

  const attempt=useRef<{fingerprint:string;id:string}|null>(null);
  function ticket(action:string,...fields:string[]) {
    const fingerprint=JSON.stringify([membershipId,revision,action,...fields]);
    if(attempt.current?.fingerprint!==fingerprint) attempt.current={fingerprint,id:crypto.randomUUID()};
    return attempt.current.id;
  }
  function run(fn: () => Promise<{ ok: boolean; message?: string }>, okText: string, done: (text: string) => void = (text) => setMsg({ ok: true, text })) {
    setMsg(null);
    startTransition(async () => {
      const res = await fn().catch(()=>({ok:false,message:"לא התקבל אישור. אפשר לנסות שוב עם אותם פרטים."}));
      if (res.ok) { done(okText); router.refresh(); }
      else setMsg({ ok: false, text: res.message ?? "הפעולה נכשלה." });
    });
  }

  const renewed = term.months ? addMonthsIso(term.endsOn > today ? term.endsOn : today, term.months) : null;
  function saveFreeze() {
    const from = document.getElementById("fr-s")!, to = document.getElementById("fr-e")!;
    if (freezeStart < today) return guideTo(from, "ההקפאה יכולה להתחיל מהיום והלאה");
    if (freezeEnd <= freezeStart) return guideTo(to, "יום החזרה צריך להיות אחרי תחילת ההקפאה");
    if (freeze.maxDays !== null && daysBetween(freezeStart, freezeEnd) > freeze.maxDays) return guideTo(to, `אפשר להקפיא עד ${freeze.maxDays} ימים בסך הכול`);
    run(() => freezeMembership(relationshipId, membershipId, revision, ticket("freeze",freezeStart,freezeEnd), freezeStart, freezeEnd), "ההקפאה נשמרה.");
  }
  return (
    <div className="stack" style={{ gap: 12, marginTop: 12 }}>
      {cancellation ? <p className="meta">התקבלה בקשת סיום. אפשר לסיים את המסגרת מתום התקופה.</p> :
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <ConfirmDialog trigger="חידוש מסגרת" title="לחדש את המסגרת?" confirm="חידוש" busy="מחדשת…" disabled={pending}
          run={() => renewMembership(relationshipId, membershipId, revision, ticket("renew"))} done={() => { setMsg({ ok: true, text: "המסגרת חודשה." }); router.refresh(); }}>
          <dl className="cp-dl">
            <div><dt>סיום היום</dt><dd><bdi className="num">{formatShortDate(term.endsOn)}</bdi></dd></div>
            {renewed && <div><dt>סיום חדש</dt><dd><bdi className="num">{formatShortDate(renewed)}</bdi></dd></div>}
          </dl>
          {term.endsOn < today && <p>המסגרת כבר הסתיימה, ולכן התקופה החדשה מתחילה היום.</p>}
          {term.sessions !== null && <p>יתרת המפגשים תתחיל מחדש מ־<bdi className="num">{term.sessions}</bdi>. מפגשים שנשארו מהתקופה הקודמת לא מצטרפים.</p>}
          <p>{price ? <>התקופה החדשה תופיע ברשימת התשלומים, במחיר שסוכם: <bdi>{price}</bdi>.</> : "לא סוכם מחיר לחידוש, ולכן התקופה החדשה תופיע בתשלומים תחת ״חסר סכום״."} החידוש עצמו לא רושם שהתקבל תשלום.</p>
        </ConfirmDialog>
      </div>}

      {status === "active" && !cancellation && (
        <Fold className="fold--line" title="הקפאה" value={freeze.items.length ? undefined : "אין הקפאה"}><div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "end" }}>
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
            onClick={saveFreeze}
          >
            הקפאת מסגרת
          </button>
          {freeze.maxDays !== null && <p className="meta" style={{ flexBasis: "100%" }}>לפי תנאי המסגרת אפשר להקפיא עד <bdi className="num">{freeze.maxDays}</bdi> ימים בסך הכול{freeze.noticeDays ? <>, בהודעה של <bdi className="num">{freeze.noticeDays}</bdi> ימים מראש</> : null}.</p>}
        </div></Fold>
      )}
      {freeze.items.length > 0 && <ul className="stack" style={{ gap: 8, listStyle: "none", padding: 0, margin: 0 }} aria-label="הקפאות">
        {freeze.items.map((x) => {
          const end = freeze.extendsTerm ? addDaysIso(term.endsOn, -daysBetween(x.startsOn, x.endsOn)) : null;
          return <li key={x.id} className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
            <span>הקפאה מ־<bdi className="num">{formatShortDate(x.startsOn)}</bdi>, חזרה ב־<bdi className="num">{formatShortDate(x.endsOn)}</bdi></span>
            {x.startsOn <= today ? <span className="meta">כבר התחילה</span> : status === "active" &&
              <ConfirmDialog trigger="ביטול ההקפאה" className="btn btn--sm btn--quiet" title="לבטל את ההקפאה?" confirm="ביטול ההקפאה" busy="מבטלת…" disabled={pending}
                run={() => revokeFreeze(relationshipId, membershipId, revision, ticket("revoke", x.id), x.id)} done={() => { setMsg({ ok: true, text: "ההקפאה בוטלה." }); router.refresh(); }}>
                <p>ההקפאה מ־<bdi className="num">{formatShortDate(x.startsOn)}</bdi> לא תתקיים, והימים שלה חוזרים למכסה.</p>
                {end && <p>סיום המסגרת יחזור ל־<bdi className="num">{formatShortDate(end)}</bdi>.</p>}
              </ConfirmDialog>}
          </li>;
        })}
      </ul>}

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
      <Said said={msg} />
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
  const [msg, setMsg] = useState<SaidText>(null);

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
      setMsg({ ok: res.ok, text: res.ok ? "הגבלת ההזמנות נשמרה." : res.message });
      if (res.ok) { attempt.current=null; setReason(""); setEndsOn(""); router.refresh(); }
    });
  }

  function lift(id: string) {
    setMsg(null);
    startTransition(async () => {
      const res = await answered(() => liftBookingRestriction(id, relationshipId, liftReason));
      setMsg({ ok: res.ok, text: res.ok ? "ההגבלה הוסרה." : res.message });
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
      <Said said={msg} />
    </div>
  );
}

const contactInputs = { full_name: "cc-n", email: "cc-e", phone: "cc-p", city: "cc-c" };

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
  const [msg, setMsg] = useState<SaidText>(null);

  function save(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    startTransition(async () => {
      const res = await answered(() => updateCustomerContact(relationshipId, shownRevision, form));
      if ("field" in res) return guideTo(document.getElementById(contactInputs[res.field])!, res.message);
      setMsg({ ok: res.ok, text: res.ok ? "פרטי הקשר עודכנו." : res.message });
      if (res.ok) {setShownRevision(shownRevision+1); router.refresh();}
    });
  }

  return (
    <form onSubmit={save} className="row" style={{ flexWrap: "wrap", gap: 10, alignItems: "end" }}>
      <div className="field"><label htmlFor="cc-n">שם מלא</label><input id="cc-n" required maxLength={200} className="input" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></div>
      <div className="field"><label htmlFor="cc-e">אימייל ליצירת קשר בלבד</label><input id="cc-e" type="email" className="input ltr" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
      <div className="field"><label htmlFor="cc-p">טלפון</label><input id="cc-p" type="tel" inputMode="tel" className="input ltr" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
      <div className="field"><label htmlFor="cc-c">עיר</label><input id="cc-c" className="input" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></div>
      <button type="submit" className="btn btn--quiet" disabled={pending}>שמירת פרטי קשר</button>
      <Said said={msg} />
    </form>
  );
}

/** Says exactly what ending does and what it does not. It never decides about a package or money. */
export function EndCoaching({ relationshipId, name, packageUntil, planned }: { relationshipId: string; name: string; packageUntil: string | null; planned: boolean }) {
  const router = useRouter();
  return (
    <section className="panel stack" id="end" style={{ gap: 12, scrollMarginTop: 96 }} aria-labelledby="end-t">
      <div className="panel-title"><h2 id="end-t">סיום ליווי</h2></div>
      <p className="muted">סוגר את הגישה של <bdi>{name}</bdi> לאימונים ולשיחה. ההיסטוריה נשמרת.</p>
      <div><ConfirmDialog trigger="סיום הליווי…" title={<>לסיים את הליווי של <bdi>{name}</bdi>?</>} confirm="סיום הליווי" busy="מסיימת…" danger agree="קראתי, ואני רוצה לסיים את הליווי"
        run={() => endCoaching(relationshipId)} done={() => router.push("/coach/clients?ended=1")}>
        <ul>
          <li>הגישה שלה לתוכנית, לאימונים ולשיחה נסגרת מיד.</li>
          <li>גם אצלך הכרטיס והשיחה נסגרים. השם יישאר ברשימה תחת ״לא פעילות״.</li>
          <li>שום דבר לא נמחק. הזמנה חדשה לאותה כתובת מייל תפתח מחדש את הכרטיס עם כל ההיסטוריה.</li>
          {planned && <li>יש לה אימונים שנקבעו ביומן. הם לא מתבטלים לבד, ואחרי הסיום אי אפשר לשנות אותם. אם צריך, כדאי לבטל אותם קודם.</li>}
          {packageUntil && <li>המסגרת שלה בתוקף עד <bdi className="num">{formatShortDate(packageUntil)}</bdi>. הסיום כאן לא מבטל אותה, לא מחזיר כסף ולא משנה את מה שנחתם.</li>}
        </ul>
      </ConfirmDialog></div>
    </section>
  );
}
