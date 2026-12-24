"use client";
import {useEffect, useRef, useState} from "react";
import {ledgerReceipt} from "./actions";
import type {ActionResult} from "@/lib/rpc";

// Only an opaque key and a digest survive refresh in this tab. Do not store
// customer names, payment references, amounts, or free text in browser storage.
type Ticket = {id:string; digest:string};
const uncertain = "לא התקבל אישור. בדקו את מצב הרישום לפני ניסיון נוסף.";
export function useLedgerOperation(owner:string,kind:"payment"|"refund",paymentId="") {
  const key = ["ledger",owner,kind,paymentId].join(".");
  const busy = useRef(false);
  const [recovery,setRecovery] = useState<"check"|"retry"|"recorded"|null>(null);
  const [checking,setChecking] = useState(false);
  useEffect(()=>{
    try { setRecovery(sessionStorage.getItem(key) ? "check" : null); }
    catch { setRecovery("check"); }
  },[key]);

  async function check() {
    if(busy.current) return;
    busy.current=true;
    setChecking(true);
    try {
      const raw=sessionStorage.getItem(key);
      if(!raw) { setRecovery(null); return; }
      const ticket:Ticket=JSON.parse(raw);
      if(await ledgerReceipt(kind,ticket.id)) {
        sessionStorage.removeItem(key);
        setRecovery("recorded");
      } else setRecovery("retry");
    } catch { setRecovery("check"); }
    finally { busy.current=false; setChecking(false); }
  }
  async function run(payload:object,write:(id:string)=>Promise<ActionResult<{id:string}>>) {
    if(busy.current || recovery==="check" || recovery==="recorded") return;
    busy.current=true;
    try {
      const raw = sessionStorage.getItem(key);
      const previous:Ticket|null = raw ? JSON.parse(raw) : null;
      const id = previous?.id ?? crypto.randomUUID();
      const bytes = new TextEncoder().encode(JSON.stringify([id,payload]));
      const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))).join(".");
      if(previous && previous.digest!==digest) {
        setRecovery("check");
        return {ok:false as const,code:"unconfirmed",message:"פרטי הפעולה השתנו. בדקו את הרישום הקודם לפני יצירת פעולה חדשה."};
      }
      sessionStorage.setItem(key,JSON.stringify({id,digest}));
      const result=await write(id);
      if(!result.ok && !/^(invalid_|missing_|22|23|42501|step_up_required|owner_required|duplicate_external_receipt|refund_exceeds_payment)/.test(result.code)) {
        setRecovery("check");
        return {ok:false as const,code:"unconfirmed",message:uncertain};
      }
      sessionStorage.removeItem(key);
      setRecovery(null);
      return result;
    } catch {
      setRecovery("check");
      return {ok:false as const,code:"unconfirmed",message:uncertain};
    } finally { busy.current=false; }
  }
  function reset() {
    if (!busy.current && (recovery==="retry" || recovery==="recorded")) {
      try { sessionStorage.removeItem(key); setRecovery(null); }
      catch { setRecovery("check"); }
    }
  }
  return {run,check,reset,recovery,checking,locked:checking||recovery==="check"||recovery==="recorded"};
}
