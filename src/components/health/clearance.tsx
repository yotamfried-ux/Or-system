"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
import {Icon} from "@/components/ui/icons";
import type {ClearanceContext} from "@/server/clearance";

export function ClearanceUpload({context}:{context:ClearanceContext}) {
  const router=useRouter();
  const [phase,setPhase]=useState<"ready"|"sending"|"saved"|"unknown">("ready");
  const [error,setError]=useState("");
  const [file,setFile]=useState("");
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
    <h3>העלאת אישור רפואי</h3>
    {context.rejected&&<p className="banner banner--info" role="status">האישור הקודם לא התאים. אפשר להעלות כאן אישור אחר.</p>}
    <p>מצלמים את האישור כך שכולו נראה וקריא, ומעלים כאן. {context.coach?"רק אור רואה אותו, והיא בודקת ומאשרת. ":"המסמך אינו מוצג למאמנת. "}מתחילים להתאמן אחרי שהאישור נבדק.</p>
    <input type="hidden" name="declaration" value={context.declaration}/>
    <input type="hidden" name="notice" value={context.notice}/>
    <input type="hidden" name="policy" value={context.policy}/>
    <div className="field" style={{maxWidth:260}}><label htmlFor="cl-issued">תאריך הנפקת האישור</label>
      <input id="cl-issued" className="input" name="issued" type="date" max={context.today} required disabled={phase!=="ready"}/>
      <span className="hint">אישור תקף להגשה עד {context.months} חודשים מהנפקתו.</span>
    </div>
    <div className="field"><span className="label" id="cl-file-l">צילום האישור <span className="meta">JPEG או PNG, עד 10 מ״ב</span></span>
      <div className="file-pick">
        <input id="cl-file" className="file-pick__input" name="file" type="file" required aria-labelledby="cl-file-l" accept="image/jpeg,image/png" disabled={phase!=="ready"} onChange={e=>setFile(e.target.files?.[0]?.name??"")}/>
        <label htmlFor="cl-file" className="btn btn--sm btn--quiet"><Icon name="camera" size={18}/>צילום או בחירת קובץ</label>
        <span className="file-pick__name" dir="auto">{file||"לא נבחר קובץ"}</span>
      </div>
    </div>
    {error&&<p role="alert">{error}</p>}
    {phase==="unknown"?<>
      <p role="alert">לא התקבל אישור שמירה. יש לבדוק את המצב העדכני לפני ניסיון נוסף.</p>
      <button type="button" className="btn btn--quiet" onClick={()=>window.location.reload()}>טעינת המצב העדכני</button>
    </>:<button className="btn btn--primary" disabled={phase==="sending"}>{phase==="sending"?"בהעלאה…":"שליחת האישור לבדיקה"}</button>}
  </form>;
}
