"use client";
import { attempt } from "@/lib/attempt";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { startMembership, changePlan } from "./actions";
import { useOutcome } from "./outcome";
import { Bidi } from "@/components/ui/bidi";
import { BASIS, money, offered, priceLine, priceSet, type Offer, type PriceVersion } from "@/lib/price";
import { Said, type SaidText } from "@/components/ui/said";

export function StartMembership({ relationshipId, offers, today }: { relationshipId: string; offers: Offer[]; today: string }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [from, setFrom] = useState(today);
  // The price is the one in force on the first day of the membership.
  const plans = offered(offers, from || today);
  const [chosen, setPlan] = useState(plans[0]?.plan_id ?? "");
  const [confirm, setConfirm] = useState(false); const [error, setError] = useState("");
  const announce = useOutcome();
  const p = plans.find((x) => x.plan_id === chosen);
  if (!offers.some((x) => x.offer)) return <p className="muted">אין מסלולים במחירון. <Link href="/coach/settings/prices">למחירון</Link></p>;
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); if (!p) return; if (!confirm) { setConfirm(true); return; } start(async () => { const r = await attempt(() => startMembership(relationshipId, p.id, from)); setError(r.ok ? "" : r.message); setConfirm(false); if (r.ok) { announce("המסגרת נפתחה."); router.refresh(); } }); }}>
      <div className="field"><label htmlFor="sm-plan">מסלול</label>
        <select id="sm-plan" required className="select" value={p ? chosen : ""} onChange={(e) => { setPlan(e.target.value); setConfirm(false); }}>{!p && <option value="">בחירת מסלול</option>}{plans.map((x) => <option key={x.plan_id} value={x.plan_id}>{x.title}</option>)}</select>{p && <span className="hint">{priceLine(p)}</span>}</div>
      <div className="field"><label htmlFor="sm-from">תאריך התחלה</label><input id="sm-from" required type="date" className="input" value={from} onChange={(e) => { setFrom(e.target.value); setConfirm(false); }} /></div>
      {confirm && p && <p className="banner banner--info" role="status"><span>לאשר פתיחת <Bidi text={p.title} />: {priceSet(p) ? <><bdi className="num">{money(p.price_minor, p.currency)}</bdi>{p.price_basis && ` ${BASIS[p.price_basis]}`}</> : "עוד לא נקבע מחיר"}, התחייבות ל־<bdi className="num">{p.contract_months}</bdi> חודשים{p.session_count ? <>, <bdi className="num">{p.session_count}</bdi> מפגשים</> : null}. המחיר והתנאים נשמרים במסגרת, גם אם המחירון ישתנה.</span></p>}
      {error && <p className="banner banner--urgent" role="alert">{error}</p>}
      <div className="row"><button className="btn btn--primary" disabled={pending}>{pending ? "פותחת…" : confirm ? "אישור ופתיחת המסגרת" : "פתיחת מסגרת"}</button>{confirm && <button type="button" className="btn btn--quiet" onClick={() => setConfirm(false)}>ביטול</button>}</div>
    </form>
  );
}

export function ReplaceMembership({id,revision,plans}:{id:string;revision:number;plans:PriceVersion[]}) {
  const [plan,setPlan]=useState("");
  const [msg,setMsg]=useState<SaidText>(null);
  const [busy,start]=useTransition();
  const router=useRouter();
  return <form className="stack" onSubmit={event=>{
    event.preventDefault();
    start(async()=>{
      const result=await attempt(() => changePlan(id,revision,plan));
      setMsg({ok:result.ok,text:result.ok?"המסלול עודכן.":result.message});
      if(result.ok){setPlan("");router.refresh();}
    });
  }}>
    <label>מעבר למסלול חדש<select required className="select" value={plan} onChange={e=>setPlan(e.target.value)}>
      <option value="">בחירת מסלול</option>
      {plans.map(p=><option key={p.id} value={p.id}>{p.title} · {priceLine(p)}</option>)}
    </select></label>
    {plan&&<label key={plan}><input required type="checkbox"/> בדקתי את הבקשה ואת תנאי המסלול ואני מאשרת את החלפת המסגרת הפעילה.</label>}
    <button disabled={busy} className="btn btn--primary">אישור מעבר</button>
    <Said said={msg}/>
  </form>;
}
