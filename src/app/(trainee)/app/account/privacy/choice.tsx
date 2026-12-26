"use client";

import {useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import {decide} from "./decision";
import { Said, type SaidText } from "@/components/ui/said";

export type Purpose={
  purpose:Parameters<typeof decide>[0]["purpose"]|"service_operation"|"service_notifications";
  active:boolean;category:string;decision:string;
  published?:{id:string;version:number;content:{text:string;controller:string;purpose:string}}|null;
};

export function Choice({value,label}:{value:Purpose;label:string}) {
  const [busy,start]=useTransition();
  const [message,show]=useState<SaidText>(null);
  const router=useRouter();
  const {published,decision,active,purpose}=value;
  const withdraw=decision==="granted"||decision==="outdated";
  const grant=active&&published&&decision!=="granted"&&purpose!=="testimonial_media";
  if(purpose==="service_operation"||purpose==="service_notifications"||value.category==="essential")
    return <li className="priv-row"><span>{label}</span><span className="meta">חלק מהשירות</span></li>;
  const change=(yes:boolean)=>start(async()=>{
    show(null);
    try {
      const status=await decide({purpose,request:crypto.randomUUID(),grant:yes,notice:yes?published?.id:undefined});
      show({ok:status==="saved",text:status==="saved"?(yes?"ההסכמה נשמרה.":"ההסכמה בוטלה."):status==="changed"
        ?"הנוסח או זמינות השירות השתנו. יש לבדוק את המצב המעודכן לפני בחירה חדשה."
        :"לא התקבל אישור שמירה. יש לבדוק את המצב המעודכן."});
    } catch { show({ok:false,text:"לא התקבל אישור שמירה. יש לבדוק את המצב המעודכן."}); }
    router.refresh();
  });
  return <li className="priv-row">
    <strong>{label}</strong>
    <span className="meta">{!active?"לא פעיל — ממתין לאישור מדיניות":decision==="outdated"?"הנוסח השתנה · נדרשת הסכמה חדשה":
      decision==="granted"?"מאושר":decision==="withdrawn"?"ההסכמה בוטלה":"לא מאושר"}</span>
    {active&&published&&<details style={{gridColumn:"1 / -1"}} key={published.id}>
      <summary>פרטי השימוש · גרסה {published.version}</summary>
      <div className="stack-sm">
        <p>{published.content.controller} · {published.content.purpose}</p>
        <p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{published.content.text}</p>
        {grant&&<button className="btn btn--quiet" disabled={busy} onClick={()=>change(true)}>אני מסכימ/ה לשימוש זה בלבד</button>}
      </div>
    </details>}
    {withdraw&&<button className="btn btn--quiet" style={{justifySelf:"start",gridColumn:"1 / -1"}} disabled={busy} onClick={()=>change(false)}>ביטול ההסכמה עבור {label}</button>}
    <Said said={message}/>
  </li>;
}
