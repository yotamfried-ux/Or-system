"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
import type {ClearanceContext} from "@/server/clearance";

export function ClearanceUpload({context}:{context:ClearanceContext}) {
  const router=useRouter();
  const [phase,setPhase]=useState<"ready"|"sending"|"saved"|"unknown">("ready");
  const [error,setError]=useState("");
  if(phase==="saved") return <p role="status">המסמך התקבל וממתין לבדיקה.</p>;
  return <form className="stack" onSubmit={async e=>{
    e.preventDefault();
    const payload=new FormData(e.currentTarget);
    setPhase("sending");setError("");
    try {
      const res=await fetch("/api/v1/health/clearance",{method:"POST",body:payload,signal:AbortSignal.timeout(45000)});
      if(res.status===201) {setPhase("saved");router.refresh();return;}
      if(res.status===400||res.status===413||res.status===429) {
        setError(res.status===429?"הגעת למגבלת ההעלאות. אפשר לנסות שוב מאוחר יותר.":"יש לבדוק את תאריך ההנפקה, סוג התמונה והגודל.");
        setPhase("ready");return;
      }
    } catch { /* Recheck durable state before offering another upload. */ }
    setPhase("unknown");router.refresh();
  }}>
    <h3>צירוף אישור רפואי</h3>
    <p>יש לצרף צילום ברור ומלא של האישור. המסמך נשמר בנפרד מתמונות ההתקדמות ואינו מוצג למאמנת. העלאה אינה אישור להתחלת אימון.</p>
    <input type="hidden" name="declaration" value={context.declaration}/>
    <input type="hidden" name="notice" value={context.notice}/>
    <input type="hidden" name="policy" value={context.policy}/>
    <label className="field">תאריך הנפקת האישור
      <input className="input" name="issued" type="date" max={context.today} required disabled={phase!=="ready"}/>
    </label>
    <p>יש להגיש את המסמך לפני שחלפו {context.months} חודשים מתאריך ההנפקה.</p>
    <label className="field">צילום אישור רפואי · JPEG או PNG עד 10 מ״ב
      <input style={{maxWidth:"100%"}} name="file" type="file" required accept="image/jpeg,image/png" disabled={phase!=="ready"}/>
    </label>
    {error&&<p role="alert">{error}</p>}
    {phase==="unknown"?<>
      <p role="alert">לא התקבל אישור שמירה. יש לבדוק את המצב העדכני לפני ניסיון נוסף.</p>
      <button type="button" className="btn btn--quiet" onClick={()=>window.location.reload()}>טעינת המצב העדכני</button>
    </>:<button className="btn btn--primary" disabled={phase==="sending"}>{phase==="sending"?"בהעלאה…":"הגשת אישור לבדיקה"}</button>}
  </form>;
}
