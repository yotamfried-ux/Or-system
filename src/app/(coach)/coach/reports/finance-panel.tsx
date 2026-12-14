"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { recordPaymentAction, recordRefundAction, reverseLedgerEntryAction } from "./actions";

export interface ClientOption {
  relationship_id: string;
  name: string;
  membership_id: string | null;
  plan_title: string | null;
}

const METHODS: [string, string][] = [
  ["bit", "ביט"],
  ["paybox", "פייבוקס"],
  ["bank_transfer", "העברה בנקאית"],
  ["cash", "מזומן"],
  ["check", "צ'ק"],
  ["card_external", "כרטיס (חיצוני)"],
  ["other", "אחר"],
];

export function RecordPaymentForm({
  clients,
  defaultDate,
  fixedRelationshipId,
  fixedMembershipId,
}: {
  clients?: ClientOption[];
  defaultDate: string;
  fixedRelationshipId?: string;
  fixedMembershipId?: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [relationshipId, setRelationshipId] = useState(fixedRelationshipId ?? clients?.[0]?.relationship_id ?? "");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("bit");
  const [extRef, setExtRef] = useState("");
  const [receivedOn, setReceivedOn] = useState(defaultDate);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const selectedClient = clients?.find((c) => c.relationship_id === relationshipId);
  const membershipId = fixedMembershipId !== undefined ? fixedMembershipId : (selectedClient?.membership_id ?? null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    startTransition(async () => {
      const res = await recordPaymentAction({
        relationshipId,
        membershipId,
        amountMajor: Number(amount),
        currency: "ILS",
        method,
        externalReference: extRef,
        receivedOn,
        note,
      });
      if (!res.ok) {
        setMsg({ ok: false, text: res.message });
        return;
      }
      setAmount("");
      setExtRef("");
      setNote("");
      setMsg({ ok: true, text: "התשלום נרשם ביומן הכספי." });
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="stack" style={{ gap: 12 }}>
      <div className="row" style={{ flexWrap: "wrap", gap: 12 }}>
        {!fixedRelationshipId && (
          <div className="field" style={{ minWidth: 200 }}>
            <label htmlFor="pay-client">מתאמנת</label>
            <select id="pay-client" className="input" value={relationshipId} onChange={(e) => setRelationshipId(e.target.value)} required>
              {(!clients || clients.length === 0) && <option value="">אין מתאמנות</option>}
              {clients?.map((c) => (
                <option key={c.relationship_id} value={c.relationship_id}>
                  {c.name}{c.plan_title ? ` (${c.plan_title})` : ""}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="field">
          <label htmlFor="pay-amount">סכום (₪)</label>
          <input id="pay-amount" type="number" step="0.01" min="0.01" className="input" value={amount} onChange={(e) => setAmount(e.target.value)} required placeholder="450" />
        </div>
        <div className="field">
          <label htmlFor="pay-method">אמצעי תשלום</label>
          <select id="pay-method" className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
            {METHODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="pay-ref">אסמכתא / קבלה חיצונית</label>
          <input id="pay-ref" type="text" className="input" value={extRef} onChange={(e) => setExtRef(e.target.value)} required placeholder="מס' אישור / קבלה" />
        </div>
        <div className="field">
          <label htmlFor="pay-date">תאריך קבלה</label>
          <input id="pay-date" type="date" className="input" value={receivedOn} onChange={(e) => setReceivedOn(e.target.value)} required />
        </div>
        <div className="field" style={{ minWidth: 180 }}>
          <label htmlFor="pay-note">הערה (אופציונלי)</label>
          <input id="pay-note" type="text" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="תשלום ידני" />
        </div>
      </div>
      <div className="row" style={{ alignItems: "center", gap: 12 }}>
        <button type="submit" className="btn btn--primary" disabled={pending || !relationshipId}>
          {pending ? "שומרת…" : "רישום תשלום ידני"}
        </button>
        {msg && <span className={msg.ok ? "meta" : "banner banner--urgent"} role="status">{msg.text}</span>}
      </div>
    </form>
  );
}

export function LedgerEntryActions({
  kind,
  id,
  relationshipId,
  defaultDate,
  maxRefundMajor,
}: {
  kind: "payment" | "refund";
  id: string;
  relationshipId?: string | null;
  defaultDate: string;
  maxRefundMajor?: number;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"idle" | "refund" | "reverse">("idle");
  const [amount, setAmount] = useState(maxRefundMajor ? String(maxRefundMajor) : "");
  const [date, setDate] = useState(defaultDate);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function doRefund(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    startTransition(async () => {
      const res = await recordRefundAction({
        paymentId: id,
        relationshipId,
        amountMajor: Number(amount),
        refundedOn: date,
        reason,
      });
      if (!res.ok) { setErr(res.message); return; }
      setMode("idle");
      setReason("");
      router.refresh();
    });
  }

  function doReverse(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    startTransition(async () => {
      const res = await reverseLedgerEntryAction({ kind, id, relationshipId, reason });
      if (!res.ok) { setErr(res.message); return; }
      setMode("idle");
      setReason("");
      router.refresh();
    });
  }

  if (mode === "idle") {
    return (
      <div className="row" style={{ gap: 6 }}>
        {kind === "payment" && (
          <button type="button" className="btn btn--sm btn--ghost" onClick={() => setMode("refund")}>החזר</button>
        )}
        <button type="button" className="btn btn--sm btn--quiet" onClick={() => setMode("reverse")}>ביטול רישום</button>
      </div>
    );
  }

  if (mode === "refund") {
    return (
      <form onSubmit={doRefund} className="stack" style={{ gap: 6, minWidth: 200 }}>
        <div className="row" style={{ gap: 6 }}>
          <input type="number" step="0.01" min="0.01" className="input" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="סכום ₪" required style={{ width: 90 }} />
          <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required />
        </div>
        <input type="text" className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="סיבת החזר" required />
        {err && <small style={{ color: "var(--urgent)" }}>{err}</small>}
        <div className="row" style={{ gap: 6 }}>
          <button type="submit" className="btn btn--sm btn--primary" disabled={pending}>אישור החזר</button>
          <button type="button" className="btn btn--sm btn--ghost" onClick={() => setMode("idle")}>ביטול</button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={doReverse} className="stack" style={{ gap: 6, minWidth: 200 }}>
      <input type="text" className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="סיבת ביטול (נשמר בביקורת)" required />
      {err && <small style={{ color: "var(--urgent)" }}>{err}</small>}
      <div className="row" style={{ gap: 6 }}>
        <button type="submit" className="btn btn--sm btn--primary" disabled={pending}>אישור ביטול</button>
        <button type="button" className="btn btn--sm btn--ghost" onClick={() => setMode("idle")}>חזרה</button>
      </div>
    </form>
  );
}
