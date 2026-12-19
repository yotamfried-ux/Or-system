"use client";
import { useRef, useState, useTransition } from "react";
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
  const [clientList, setClientList] = useState<ClientOption[]>(clients ?? []);
  const [clientSearch, setClientSearch] = useState("");
  const [clientOffset, setClientOffset] = useState(0);
  const [clientTotal, setClientTotal] = useState<number | null>(null);
  const [searching, setSearching] = useState(false);
  const [relationshipId, setRelationshipId] = useState(fixedRelationshipId ?? clients?.[0]?.relationship_id ?? "");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("bit");
  const [extRef, setExtRef] = useState("");
  const [receivedOn, setReceivedOn] = useState(defaultDate);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const submitOpId = useRef<string | null>(null);

  const selectedClient = clientList.find((c) => c.relationship_id === relationshipId) ?? clients?.find((c) => c.relationship_id === relationshipId);

  async function fetchClients(nextQuery: string, nextOffset: number) {
    setSearching(true);
    try {
      const qs = new URLSearchParams({ offset: String(nextOffset), limit: "25" });
      if (nextQuery.trim()) qs.set("query", nextQuery.trim());
      const res = await fetch(`/api/v1/owner/customers?${qs.toString()}`);
      if (!res.ok) return;
      const data = await res.json();
      const rows = (data.rows ?? []) as { relationship_id: string; name?: string | null; membership_id?: string | null; plan_title?: string | null }[];
      const mapped: ClientOption[] = rows.map((r) => ({
        relationship_id: r.relationship_id,
        name: r.name || "פרופיל מתאמנת",
        membership_id: r.membership_id ?? null,
        plan_title: r.plan_title ?? null,
      }));
      setClientList(mapped);
      setClientTotal(typeof data.total === "number" ? data.total : null);
      setClientOffset(nextOffset);
      if (mapped.length > 0 && !mapped.some((c) => c.relationship_id === relationshipId)) {
        setRelationshipId(mapped[0].relationship_id);
      }
    } finally {
      setSearching(false);
    }
  }
  const membershipId = fixedMembershipId !== undefined ? fixedMembershipId : (selectedClient?.membership_id ?? null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    startTransition(async () => {
      if (!submitOpId.current) submitOpId.current = crypto.randomUUID();
      const res = await recordPaymentAction({
        idempotencyKey: submitOpId.current,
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
      submitOpId.current = null;
      setAmount("");
      setExtRef("");
      setNote("");
      setMsg({ ok: true, text: "התשלום נרשם ביומן הכספי." });
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="stack" style={{ gap: 12 }}>
      <div className="form-grid">
        {!fixedRelationshipId && (
          <div className="field span-all">
            <label htmlFor="pay-client-q">חיפוש מתאמנת</label>
            <div className="row" style={{ gap: 6, marginBottom: 6, flexWrap: "nowrap" }}>
              <input
                id="pay-client-q"
                className="input"
                type="search"
                value={clientSearch}
                onChange={(e) => setClientSearch(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void fetchClients(clientSearch, 0); } }}
                placeholder="שם, אימייל או טלפון…"
              />
              <button type="button" className="btn btn--sm btn--quiet" disabled={searching} onClick={() => void fetchClients(clientSearch, 0)}>
                {searching ? "מחפשת…" : "חיפוש"}
              </button>
            </div>
            <label htmlFor="pay-client">מתאמנת</label>
            <select id="pay-client" className="input" value={relationshipId} onChange={(e) => { submitOpId.current = null; setRelationshipId(e.target.value); }} required>
              {clientList.length === 0 && <option value="">אין מתאמנות תואמות</option>}
              {clientList.map((c) => (
                <option key={c.relationship_id} value={c.relationship_id}>
                  {c.name}{c.plan_title ? ` (${c.plan_title})` : ""}
                </option>
              ))}
            </select>
            {(clientTotal !== null && clientTotal > 25) && (
              <div className="row" style={{ gap: 6, marginTop: 4, alignItems: "center" }}>
                <span className="meta">
                  <bdi className="num">{clientOffset + 1}–{Math.min(clientOffset + 25, clientTotal)}</bdi> מתוך <bdi className="num">{clientTotal}</bdi>
                </span>
                {clientOffset > 0 && (
                  <button type="button" className="btn btn--sm btn--quiet" disabled={searching} onClick={() => void fetchClients(clientSearch, Math.max(0, clientOffset - 25))}>הקודם</button>
                )}
                {clientOffset + 25 < clientTotal && (
                  <button type="button" className="btn btn--sm btn--quiet" disabled={searching} onClick={() => void fetchClients(clientSearch, clientOffset + 25)}>הבא</button>
                )}
              </div>
            )}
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
        <div className="field">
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
          <input type="number" step="0.01" min="0.01" className="input" aria-label="סכום ההחזר בשקלים" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="סכום ₪" required style={{ width: 90 }} />
          <input type="date" className="input" aria-label="תאריך ההחזר" value={date} onChange={(e) => setDate(e.target.value)} required />
        </div>
        <input type="text" className="input" aria-label="סיבת ההחזר" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="סיבת החזר" required />
        {err && <small role="alert" aria-live="assertive" style={{ color: "var(--urgent)" }}>{err}</small>}
        <div className="row" style={{ gap: 6 }}>
          <button type="submit" className="btn btn--sm btn--primary" disabled={pending}>אישור החזר</button>
          <button type="button" className="btn btn--sm btn--ghost" onClick={() => setMode("idle")}>ביטול</button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={doReverse} className="stack" style={{ gap: 6, minWidth: 200 }}>
      <input type="text" className="input" aria-label="סיבת ביטול הרישום" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="סיבת ביטול (נשמר בביקורת)" required />
      {err && <small role="alert" aria-live="assertive" style={{ color: "var(--urgent)" }}>{err}</small>}
      <div className="row" style={{ gap: 6 }}>
        <button type="submit" className="btn btn--sm btn--primary" disabled={pending}>אישור ביטול</button>
        <button type="button" className="btn btn--sm btn--ghost" onClick={() => setMode("idle")}>חזרה</button>
      </div>
    </form>
  );
}
