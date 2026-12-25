"use client";
import { attempt } from "@/lib/attempt";
import { FreshCode } from "@/components/coach/fresh-code";
import { Fold } from "@/components/ui/fold";
import { useLedgerOperation } from "./use-ledger-operation";
import { useEffect, useRef, useState, useTransition } from "react";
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

function ReceiptRecovery({operation,onReset}:{operation:ReturnType<typeof useLedgerOperation>;onReset:()=>void}) {
  const {recovery,check,checking,reset}=operation;
  const router=useRouter();
  if (!recovery) return null;
  return <div className="stack-sm">
    <p role="status">{recovery==="recorded" ? "הפעולה הקודמת כבר נרשמה. אין צורך לשלוח שוב." :
      recovery==="retry" ? "לא נמצא רישום. אפשר לנסות שוב עם אותם פרטים או להתחיל פעולה חדשה." :
      "יש לבדוק אם הפעולה הקודמת נרשמה."}</p>
    {recovery!=="recorded" && <button type="button" disabled={checking} className="btn btn--quiet" onClick={async()=>{await check(); router.refresh();}}>בדיקת מצב הרישום</button>}
    {recovery!=="check" && <button type="button" disabled={checking} className="btn btn--quiet" onClick={()=>{reset();onReset();}}>התחלת פעולה חדשה</button>}
  </div>;
}

/** Closed until it is asked for, and open by itself while an earlier record waits for an answer. */
export function PaymentFold({ owner, title = "רישום תשלום", children }: { owner: string; title?: string; children: React.ReactNode }) {
  const { recovery } = useLedgerOperation(owner, "payment");
  return <Fold key={recovery ? "open" : "closed"} id="pay" className="fold--line" title={title} open={!!recovery}>{children}</Fold>;
}

export function RecordPaymentForm({
  owner, fixedName, confirmed,
  clients,
  defaultDate,
  fixedRelationshipId,
  fixedMembershipId,
  defaultAmount = "",
  membershipLabel,
}: {
  owner:string; fixedName?:string;
  /** A fresh code was given in the last 15 minutes. */
  confirmed: boolean;
  clients?: ClientOption[];
  defaultDate: string;
  fixedRelationshipId?: string;
  fixedMembershipId?: string | null;
  /** The price of the membership, to be confirmed or changed. */
  defaultAmount?: string;
  membershipLabel?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [clientList, setClientList] = useState<ClientOption[]>(clients ?? []);
  const [clientSearch, setClientSearch] = useState("");
  const [clientOffset, setClientOffset] = useState(0);
  const [clientTotal, setClientTotal] = useState<number | null>(null);
  const [searching, setSearching] = useState(false);
  const [selectedClient,setSelected] = useState<ClientOption|null>(null);
  const relationshipId = fixedRelationshipId ?? selectedClient?.relationship_id ?? "";
  const [searchError,setSearchError] = useState(false);
  const controller=useRef<AbortController|null>(null);
  const [changed,setChanged]=useState(false);
  const operation=useLedgerOperation(owner,"payment");
  useEffect(()=>()=>controller.current?.abort(),[]);
  const [amount, setAmount] = useState(defaultAmount);
  const [method, setMethod] = useState("bit");
  const [extRef, setExtRef] = useState("");
  const [receivedOn, setReceivedOn] = useState(defaultDate);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const choices=selectedClient && !clientList.some(c=>c.relationship_id===relationshipId) ? [selectedClient,...clientList] : clientList;

  async function fetchClients(nextQuery: string, nextOffset: number) {
    controller.current?.abort();
    const current=new AbortController();
    controller.current=current;
    setSearching(true);
    setSearchError(false);
    try {
      const qs = new URLSearchParams({ offset: String(nextOffset), limit: "25" });
      if (nextQuery.trim()) qs.set("query", nextQuery.trim());
      const res = await fetch(`/api/v1/owner/customers?${qs.toString()}`,{signal:current.signal,cache:"no-store"});
      if (!res.ok) throw Error("search_failed");
      const data = await res.json();
      if (current.signal.aborted) return;
      if (!Array.isArray(data.rows) || !Number.isInteger(data.total)) throw Error("invalid_results");
      const rows = data.rows as { relationship_id: string; name?: string | null; membership_id?: string | null; plan_title?: string | null }[];
      const mapped: ClientOption[] = rows.map((r) => ({
        relationship_id: r.relationship_id,
        name: r.name || "פרופיל מתאמנת",
        membership_id: r.membership_id ?? null,
        plan_title: r.plan_title ?? null,
      }));
      setClientList(mapped);
      setClientTotal(typeof data.total === "number" ? data.total : null);
      setClientOffset(nextOffset);
      setChanged(false);
    } catch {
      if(!current.signal.aborted) setSearchError(true);
    } finally {
      if(!current.signal.aborted) setSearching(false);
    }
  }
  const membershipId = fixedMembershipId !== undefined ? fixedMembershipId : (selectedClient?.membership_id ?? null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!relationshipId || pending || searching || operation.locked) return;
    setMsg(null);
    startTransition(async () => {
      const payload={relationshipId,membershipId,amountMajor:Number(amount),currency:"ILS",method,
        externalReference:extRef.trim(),receivedOn,note:note.trim()};
      const res=await operation.run(payload,idempotencyKey=>recordPaymentAction({...payload,idempotencyKey}));
      if (!res) return;
      if (!res.ok) {
        // The fifteen minutes ended while the form was open: ask again, and keep what was filled in.
        if (res.code === "step_up_required") router.refresh();
        else setMsg({ ok: false, text: res.message });
        return;
      }
      setSelected(null);
      setAmount("");
      setExtRef("");
      setNote("");
      setMsg({ ok: true, text: "התשלום נרשם." });
      router.refresh();
    });
  }

  if (!confirmed && !operation.recovery) return <FreshCode why="לפני רישום תשלום צריך קוד מהאפליקציה." />;
  return (
    <form onSubmit={submit} className="stack" style={{ gap: 12 }}>
      <fieldset disabled={pending} className="form-grid" style={{ border:0, minWidth:0, padding:0 }}>
        {!fixedRelationshipId && (
          <div className="field span-all" style={{ minWidth: 0, maxWidth:"100%" }}>
            <label htmlFor="pay-client-q">חיפוש מתאמנת</label>
            <div className="row" style={{ gap: 6, marginBottom: 6, flexWrap: "nowrap" }}>
              <input
                id="pay-client-q"
                className="input"
                type="search"
                value={clientSearch}
                onChange={(e) => {
                  controller.current?.abort();
                  setSearching(false); setSearchError(false); setChanged(true);
                  setClientList([]);setClientOffset(0);setClientTotal(null);
                  setClientSearch(e.target.value);
                }}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void fetchClients(clientSearch, 0); } }}
                placeholder="שם, אימייל או טלפון…"
              />
              <button type="button" className="btn btn--sm btn--quiet" disabled={searching} onClick={() => void fetchClients(clientSearch, 0)}>
                {searching ? "מחפשת…" : "חיפוש"}
              </button>
            </div>
            <label htmlFor="pay-client">מתאמנת</label>
            <select id="pay-client" className="input" value={relationshipId} disabled={searching} onChange={(e)=>{setSelected(choices.find(c=>c.relationship_id===e.target.value) ?? null);setMsg(null);}} required>
              <option value="">בחירת מתאמנת</option>
              {choices.map((c) => (
                <option key={c.relationship_id} value={c.relationship_id}>
                  {c.name}{c.plan_title ? ` (${c.plan_title})` : ""}
                </option>
              ))}
            </select>
            <span aria-live="polite">{searching ? "מחפשת…" : searchError ? "החיפוש נכשל. נסו לחפש שוב." :
              changed ? "לחצו על חיפוש לעדכון התוצאות." : !clientList.length ? "אין מתאמנות תואמות." : ""}</span>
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
          <label id="pay-method-l">אמצעי תשלום</label>
          <div className="pay-methods" role="radiogroup" aria-labelledby="pay-method-l">{METHODS.map(([k, l]) => <label key={k}><input type="radio" name="pay-method" value={k} checked={method === k} onChange={() => setMethod(k)} /><span>{l}</span></label>)}</div>
        </div>
        <div className="field">
          <label htmlFor="pay-ref">אסמכתא / קבלה חיצונית (רשות)</label>
          <input id="pay-ref" type="text" className="input" value={extRef} onChange={(e) => setExtRef(e.target.value)} maxLength={120} placeholder="מס' אישור / קבלה" />
        </div>
        <div className="field">
          <label htmlFor="pay-date">תאריך קבלה</label>
          <input id="pay-date" type="date" className="input" value={receivedOn} onChange={(e) => setReceivedOn(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="pay-note">הערה (רשות)</label>
          <input id="pay-note" type="text" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="תשלום ידני" />
        </div>
      </fieldset>
      {relationshipId && <p aria-live="polite">התשלום יירשם עבור <bdi>{fixedName ?? selectedClient?.name}</bdi> · {selectedClient?.plan_title} {!membershipId ? "ללא שיוך למסגרת" : membershipLabel ? <>מסגרת <bdi>{membershipLabel}</bdi></> : "משויך למסגרת הפעילה"}</p>}
      <ReceiptRecovery operation={operation} onReset={()=>{setSelected(null);setAmount("");setExtRef("");setNote("");setMsg(null);}}/>
      <div className="row" style={{ alignItems: "center", gap: 12 }}>
        <button type="submit" className="btn btn--primary" disabled={pending || searching || operation.locked}>
          {pending ? "שומרת…" : Number(amount) > 0 ? `רישום ${Number(amount).toLocaleString("he-IL")} ₪ · ${METHODS.find(([k]) => k === method)![1]}` : "רישום תשלום"}
        </button>
        {msg && <span className={msg.ok ? "meta" : "banner banner--urgent"} role="status">{msg.text}</span>}
      </div>
    </form>
  );
}

export function LedgerEntryActions({
  owner,
  kind,
  id,
  relationshipId,
  defaultDate,
  maxRefundMajor,
  confirmed,
}: {
  owner:string;
  /** A fresh code was given in the last 15 minutes. */
  confirmed: boolean;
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

  const operation=useLedgerOperation(owner,"refund",id);
  function doRefund(e: React.FormEvent) {
    e.preventDefault();
    if (pending || operation.locked) return;
    setErr(null);
    startTransition(async () => {
      const payload={paymentId:id,amountMajor:Number(amount),refundedOn:date,reason:reason.trim()};
      const res=await operation.run(payload,idempotencyKey=>recordRefundAction({...payload,relationshipId,idempotencyKey}));
      if (!res) return;
      if (!res.ok) { if (res.code === "step_up_required") router.refresh(); else setErr(res.message); return; }
      setMode("idle");
      setReason("");
      router.refresh();
    });
  }

  function doReverse(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    startTransition(async () => {
      const res = await attempt(() => reverseLedgerEntryAction({ kind, id, relationshipId, reason }));
      if (!res.ok) { if (res.code === "step_up_required") router.refresh(); else setErr(res.message); return; }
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
        <button type="button" className="btn btn--sm btn--ghost" onClick={() => setMode("reverse")}>{kind === "refund" ? "ביטול ההחזר" : "ביטול רישום"}</button>
      </div>
    );
  }

  if (!confirmed && !operation.recovery) return <div className="stack-sm">
    <FreshCode why={mode === "refund" ? "לפני רישום החזר צריך קוד מהאפליקציה." : "לפני ביטול רישום צריך קוד מהאפליקציה."} />
    <p><button type="button" className="btn btn--sm btn--ghost" onClick={() => setMode("idle")}>חזרה</button></p>
  </div>;

  if (mode === "refund") {
    return (
      <form onSubmit={doRefund} className="stack" style={{ gap: 6, minWidth: 200 }}>
        <div className="row" style={{ gap: 6 }}>
          <input aria-label="סכום החזר" disabled={pending} type="number" step="0.01" min="0.01" className="input" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="סכום ₪" required style={{ width: 90 }} />
          <input aria-label="תאריך החזר" disabled={pending} type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required />
        </div>
        <input aria-label="סיבת החזר" disabled={pending} type="text" className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="סיבת החזר" required />
        <ReceiptRecovery operation={operation} onReset={()=>{setErr(null);setReason("");setAmount("");}}/>
        {err && <small role="alert" style={{ color: "var(--urgent)" }}>{err}</small>}
        <div className="row" style={{ gap: 6 }}>
          <button type="submit" className="btn btn--sm btn--primary" disabled={pending||operation.locked}>אישור החזר</button>
          <button type="button" className="btn btn--sm btn--ghost" onClick={() => setMode("idle")}>ביטול</button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={doReverse} className="stack" style={{ gap: 6, minWidth: 200 }}>
      <input aria-label="סיבת ביטול" disabled={pending} type="text" className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="סיבת ביטול (נשמר בביקורת)" required />
      {err && <small role="alert" style={{ color: "var(--urgent)" }}>{err}</small>}
      <div className="row" style={{ gap: 6 }}>
        <button type="submit" className="btn btn--sm btn--primary" disabled={pending}>אישור ביטול</button>
        <button type="button" className="btn btn--sm btn--ghost" onClick={() => setMode("idle")}>חזרה</button>
      </div>
    </form>
  );
}
