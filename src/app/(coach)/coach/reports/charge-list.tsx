"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { FreshCode } from "@/components/coach/fresh-code";
import { useUndo } from "@/components/ui/undo-bar";
import { attempt } from "@/lib/attempt";
import { chargeFor, chargeNote, chargePeriod, toConfirm, WHY_UNKNOWN, type Charge } from "@/lib/charges";
import { formatShortDate } from "@/lib/dates";
import { METHOD_LABELS } from "@/lib/payment-methods";
import { money } from "@/lib/price";
import { recordPaymentAction } from "./actions";
import { chargeOwed, dismissCharge, receiveCharge, setChargeAmount, undoChargeAmount, undoReceipt } from "./charge-actions";

type Shared = { today: string; confirmed: boolean; named?: boolean };
const FIRST = 25;

/** Who has to pay. One press records exactly the expected amount; anything else is a second step. */
export function ChargeList({ items, ...shared }: Shared & { items: Charge[] }) {
  const [all, setAll] = useState(false);
  return <>
    <ul className="ch-list">{(all ? items : items.slice(0, FIRST)).map((c) => <ChargeRow key={[c.charge_id, c.revision, c.remaining_minor].join()} c={c} {...shared} />)}</ul>
    {!all && items.length > FIRST && <button type="button" className="btn btn--quiet" onClick={() => setAll(true)}>הצגת כל ה־{items.length}</button>}
  </>;
}

function ChargeRow({ c, today, confirmed, named = true }: Shared & { c: Charge }) {
  const router = useRouter(), undo = useUndo(), id = useId();
  const [step, setStep] = useState<"" | "other" | "amount">("");
  const [gone, setGone] = useState(false), [error, setError] = useState("");
  const [pending, start] = useTransition();
  /** The same press keeps its number until it is answered, so that a repeat is never a second payment. */
  const ticket = useRef<string | null>(null);
  const asked = toConfirm(c, today), known = c.unknown_reason === null, currency = c.currency ?? "ILS", expected = c.remaining_minor ?? 0;
  const [amount, setAmount] = useState(known ? String(expected / 100) : ""), [method, setMethod] = useState(c.method), [day, setDay] = useState(asked ? c.due_on : today), [reference, setReference] = useState("");
  const [price, setPrice] = useState(c.amount_minor === null ? "" : String(c.amount_minor / 100)), [renewals, setRenewals] = useState(false), [reason, setReason] = useState("");
  const same = Math.round(Number(amount) * 100) === expected;

  function receive(short: boolean) {
    if (pending) return;
    setError("");
    const paymentId = ticket.current ??= crypto.randomUUID();
    const minor = short || same ? expected : Math.round(Number(amount) * 100);
    start(async () => {
      const r = await attempt<{ ok: true } | { ok: false; code: string; message: string }>(async () => short || same
        ? receiveCharge({ paymentId, chargeId: c.charge_id, relationshipId: c.relationship_id, expectedMinor: expected, method: short ? c.method : method, receivedOn: short ? (asked ? c.due_on : today) : day, reference: short ? "" : reference })
        : recordPaymentAction({ idempotencyKey: paymentId, relationshipId: c.relationship_id, membershipId: c.membership_id, amountMajor: Number(amount), currency, method, externalReference: reference, receivedOn: day }));
      if (!r.ok) {
        // Another device was faster, or the sum changed: show what is true now, and a next press is a new one.
        if (["charge_already_paid", "charge_changed", "step_up_required", "payment_request_conflict"].includes(r.code)) { ticket.current = null; router.refresh(); }
        if (r.code !== "step_up_required") setError(r.message);
        return;
      }
      ticket.current = null;
      setGone(true); setStep("");
      // Only the short way is taken back without a code. The other one is cancelled from the list of payments.
      if (short || same) undo({ text: `נרשם: ${c.name}, ${money(minor, currency)}, ${METHOD_LABELS[short ? c.method : method]}${asked ? `, ב־${formatShortDate(short ? c.due_on : day)}` : ""}`, undo: async () => {
        const back = await undoReceipt(paymentId, c.relationship_id);
        if (back.ok) setGone(false);
        return back;
      } });
      router.refresh();
    });
  }
  /** What the coach says about a period that was worked out: nothing to collect, or not paid yet. */
  function answer(what: "none" | "owed") {
    if (pending) return;
    setError("");
    const changeId = ticket.current ??= crypto.randomUUID();
    start(async () => {
      const r = await attempt(() => what === "none" ? dismissCharge(changeId, c.charge_id, c.relationship_id, c.revision) : chargeOwed(c.charge_id, c.relationship_id, true));
      if (!r.ok) { if (r.code === "charge_changed") { ticket.current = null; router.refresh(); } setError(r.message); return; }
      ticket.current = null; setGone(true); setStep("");
      undo({ text: what === "none" ? `${c.name}: אין מה לגבות על התקופה הזו` : `${c.name}: עבר לרשימת החובות`, undo: async () => {
        const back = await (what === "none" ? undoChargeAmount(changeId, c.relationship_id) : chargeOwed(c.charge_id, c.relationship_id, false));
        if (back.ok) setGone(false);
        return back;
      } });
      router.refresh();
    });
  }
  function decide() {
    if (pending) return;
    setError("");
    const changeId = ticket.current ??= crypto.randomUUID();
    start(async () => {
      const r = await attempt(() => setChargeAmount({ changeId, chargeId: c.charge_id, relationshipId: c.relationship_id, revision: c.revision, amount: price, renewals, reason }));
      if (!r.ok) {
        if (r.code === "charge_changed" || r.code === "step_up_required") { ticket.current = null; router.refresh(); }
        if (r.code !== "step_up_required") setError(r.message);
        return;
      }
      ticket.current = null; setStep("");
      undo({ text: `הסכום של ${c.name} נקבע: ${money(Math.round(Number(price) * 100), currency)}`, undo: () => undoChargeAmount(r.data.id, c.relationship_id) });
      router.refresh();
    });
  }
  const who = named ? <Link href={`/coach/clients/${c.relationship_id}?tab=membership`}><bdi>{c.name}</bdi></Link> : c.kind === "renewal" ? "תקופת חידוש" : "תקופה ראשונה";
  return (
    <li className={`ch-row${asked ? " is-asked" : ""}`} hidden={gone}>
      <div className="ch-row__who"><b>{who}</b><span>{chargeFor(c)}</span><span><bdi className="nowrap num">{chargePeriod(c)}</bdi></span>{(known ? chargeNote(c, today) : true) && <span>{known ? chargeNote(c, today) : WHY_UNKNOWN[c.unknown_reason!] ?? "חסר סכום"}</span>}</div>
      {known && <b className="ch-row__sum num"><bdi>{money(expected, currency)}</bdi></b>}
      <div className="ch-row__act">
        {known ? <>
          <button type="button" className="btn btn--sm btn--primary" disabled={pending} onClick={() => receive(true)}>{pending && !step ? "רושמת…" : "התקבל"}<span className="sr-only">: {c.name}, {money(expected, currency)}</span></button>
          {asked && <button type="button" className="btn btn--sm btn--quiet" disabled={pending} onClick={() => answer("owed")}>לא שולם<span className="sr-only">: {c.name}, העברה לרשימת החובות</span></button>}
          <button type="button" className="btn btn--sm btn--ghost" aria-expanded={step === "other"} aria-controls={id} onClick={() => { setError(""); setStep(step === "other" ? "" : "other"); }}>שינוי<span className="sr-only">: סכום, תאריך או אמצעי אחר עבור {c.name}</span></button>
        </> : <button type="button" className="btn btn--sm btn--quiet" aria-expanded={step === "amount"} aria-controls={id} onClick={() => { setError(""); setStep(step === "amount" ? "" : "amount"); }}>קביעת סכום<span className="sr-only"> עבור {c.name}</span></button>}
        {asked && <button type="button" className="btn btn--sm btn--ghost" disabled={pending} onClick={() => answer("none")}>לא צריך<span className="sr-only"> לגבות מ{c.name}</span></button>}
      </div>
      <div className="ch-row__more" id={id} hidden={!step && !error}>
        {error && <p className="banner banner--urgent" role="alert">{error}</p>}
        {step === "other" && <>
          <form className="stack-sm" noValidate onSubmit={(e) => {
            e.preventDefault();
            const wrong = !(Number(amount) > 0) ? "a" : !day || day > today ? "d" : "";
            if (wrong) { setError(wrong === "a" ? "חסר סכום שהתקבל." : "אפשר לרשום תאריך עד היום."); document.getElementById(id + wrong)?.focus(); return; }
            receive(false);
          }}>
            <div className="ch-form">
              <div className="field"><label htmlFor={id + "a"}>כמה התקבל בשקלים</label><input id={id + "a"} className="input" type="number" inputMode="decimal" step="0.01" min="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
              <div className="field"><label htmlFor={id + "d"}>באיזה תאריך</label><input id={id + "d"} className="input" type="date" max={today} value={day} onChange={(e) => setDay(e.target.value)} /></div>
              <div className="field"><label htmlFor={id + "m"}>איך שולם</label><select id={id + "m"} className="select" value={method} onChange={(e) => setMethod(e.target.value)}>{Object.entries(METHOD_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
              <div className="field"><label htmlFor={id + "r"}>אסמכתה (לא חובה)</label><input id={id + "r"} className="input" maxLength={120} value={reference} onChange={(e) => setReference(e.target.value)} /></div>
            </div>
            {!same && Number(amount) > 0 && <p className="meta">{Math.round(Number(amount) * 100) < expected ? `יישארו פתוחים ${money(expected - Math.round(Number(amount) * 100), currency)}.` : `${money(Math.round(Number(amount) * 100) - expected, currency)} יעברו לתקופה הבאה, ואם אין כזו יירשמו כזכות.`}</p>}
            {(same || confirmed) && <div className="row"><button className="btn btn--primary" disabled={pending}>{pending ? "רושמת…" : "רישום התשלום"}</button></div>}
          </form>
          {!same && !confirmed && <FreshCode why="סכום אחר מהמצופה נרשם עם קוד מהאפליקציה." />}
          <button type="button" className="btn btn--sm btn--ghost ch-row__link" onClick={() => { setError(""); setStep("amount"); }}>הסכום שסוכם השתנה? שינוי הסכום המצופה</button>
        </>}
        {step === "amount" && (confirmed ? <form className="stack-sm" noValidate onSubmit={(e) => {
          e.preventDefault();
          const wrong = !/^\d{1,6}(\.\d{1,2})?$/.test(price.trim()) ? "p" : !reason.trim() ? "w" : "";
          if (wrong) { setError(wrong === "p" ? "חסר סכום בשקלים. אפשר גם 0, אם אין חיוב." : "חסרה סיבה, כדי שיהיה ברור בעתיד."); document.getElementById(id + wrong)?.focus(); return; }
          decide();
        }}>
          <div className="ch-form">
            <div className="field"><label htmlFor={id + "p"}>כמה סוכם לתקופה הזו, בשקלים</label><input id={id + "p"} className="input" type="number" inputMode="decimal" step="0.01" min="0" value={price} onChange={(e) => setPrice(e.target.value)} /></div>
            <div className="field"><label htmlFor={id + "w"}>סיבה</label><input id={id + "w"} className="input" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
          </div>
          {c.kind === "renewal" && <label className="ch-check"><input type="checkbox" checked={renewals} onChange={(e) => setRenewals(e.target.checked)} /> גם לחידושים הבאים של המסגרת הזו</label>}
          <p className="meta">משנה רק את מה שמצופה כאן. תשלומים שכבר נרשמו ומחירון המסלולים לא משתנים.</p>
          <div className="row"><button className="btn btn--primary" disabled={pending}>{pending ? "שומרת…" : "קביעת הסכום"}</button></div>
        </form> : <FreshCode why="קביעת סכום מצופה נעשית עם קוד מהאפליקציה." />)}
      </div>
    </li>
  );
}
