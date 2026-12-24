"use client";
import { attempt } from "@/lib/attempt";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { startMembership, changePlan } from "./actions";
import { useOutcome } from "./outcome";
import { Bidi } from "@/components/ui/bidi";

type Plan = { id: string; title: string; price_minor: number; currency: string | null; contract_months: number; session_count: number | null };
const ils = (m: number, c?: string | null) => new Intl.NumberFormat("he-IL", { style: "currency", currency: c || "ILS", maximumFractionDigits: 0 }).format(m / 100);

export function StartMembership({ relationshipId, plans, today }: { relationshipId: string; plans: Plan[]; today: string }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [plan, setPlan] = useState(plans[0]?.id ?? ""); const [from, setFrom] = useState(today);
  const [confirm, setConfirm] = useState(false); const [error, setError] = useState("");
  const announce = useOutcome();
  const p = plans.find((x) => x.id === plan);
  if (!plans.length) return <p className="muted">אין מסלולים מפורסמים בקטלוג.</p>;
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); if (!confirm) { setConfirm(true); return; } start(async () => { const r = await attempt(() => startMembership(relationshipId, plan, from)); setError(r.ok ? "" : r.message); setConfirm(false); if (r.ok) { announce("המסגרת נפתחה."); router.refresh(); } }); }}>
      <div className="field"><label htmlFor="sm-plan">מסלול</label>
        <select id="sm-plan" required className="select" value={plan} onChange={(e) => { setPlan(e.target.value); setConfirm(false); }}>{plans.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select></div>
      <div className="field"><label htmlFor="sm-from">תאריך התחלה</label><input id="sm-from" required type="date" className="input" value={from} onChange={(e) => { setFrom(e.target.value); setConfirm(false); }} /></div>
      {confirm && p && <p className="banner banner--info" role="status"><span>לאשר פתיחת <Bidi text={p.title} />: <bdi className="num">{ils(p.price_minor, p.currency)}</bdi>, התחייבות ל־<bdi className="num">{p.contract_months}</bdi> חודשים{p.session_count ? <>, <bdi className="num">{p.session_count}</bdi> מפגשים</> : null}. המחיר והתנאים נשמרים במסגרת כפי שהם היום.</span></p>}
      {error && <p className="banner banner--urgent" role="alert">{error}</p>}
      <div className="row"><button className="btn btn--primary" disabled={pending}>{pending ? "פותחת…" : confirm ? "אישור ופתיחת המסגרת" : "פתיחת מסגרת"}</button>{confirm && <button type="button" className="btn btn--quiet" onClick={() => setConfirm(false)}>ביטול</button>}</div>
    </form>
  );
}

export function ReplaceMembership({id,revision,plans}:{id:string;revision:number;plans:Plan[]}) {
  const [plan,setPlan]=useState("");
  const [msg,setMsg]=useState("");
  const [busy,start]=useTransition();
  const router=useRouter();
  return <form className="stack" onSubmit={event=>{
    event.preventDefault();
    start(async()=>{
      const result=await attempt(() => changePlan(id,revision,plan));
      setMsg(result.ok?"המסלול עודכן.":result.message);
      if(result.ok){setPlan("");router.refresh();}
    });
  }}>
    <label>מעבר למסלול חדש<select required className="select" value={plan} onChange={e=>setPlan(e.target.value)}>
      <option value="">בחירת מסלול</option>
      {plans.map(p=><option key={p.id} value={p.id}>{p.title} · {p.contract_months} חודשים</option>)}
    </select></label>
    {plan&&<label key={plan}><input required type="checkbox"/> בדקתי את הבקשה ואת תנאי המסלול ואני מאשרת את החלפת המסגרת הפעילה.</label>}
    <button disabled={busy} className="btn btn--primary">אישור מעבר</button>
    <p role="status">{msg}</p>
  </form>;
}
