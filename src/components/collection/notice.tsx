"use client";
import {useId,useState,useTransition,type ReactNode} from "react";
import {useRouter} from "next/navigation";
import type {CollectionNotice} from "@/server/collection";
import {acknowledge} from "./action";

const purpose={
  onboarding:"שאלון ההיכרות",health:"מידע בריאותי",progress_media:"תמונות וסרטונים",
  measurement:"מדדים",chat:"הודעות",checkin:"שאלון מעקב",
};

export function Notice({notice,children}:{notice:CollectionNotice|null;children:ReactNode}) {
  const router=useRouter();
  const heading=useId();
  const [pending,start]=useTransition();
  const [error,setError]=useState("");
  const [recorded,setRecorded]=useState("");
  if(!notice||recorded===notice.id) return children;
  return <section className="panel stack" aria-labelledby={heading} style={{overflowWrap:"anywhere"}}>
    <h3 id={heading}>פרטיות · {purpose[notice.scope]} · גרסה {notice.version}</h3>
    <p>האחריות למידע בידי {notice.content.controller}</p>
    <p>מטרת האיסוף · {notice.content.purpose}</p>
    <p style={{whiteSpace:"pre-wrap"}}>{notice.content.text}</p>
    {error&&<p role="alert">{error}</p>}
    <button type="button" className="btn btn--primary" disabled={pending} onClick={()=>start(async()=>{
      setError("");
      const result=await acknowledge(notice.scope,notice.id).catch(()=>"error");
      if(result==="recorded") setRecorded(notice.id);
      else if(result==="stale") setError("הנוסח השתנה. יש לעיין בגרסה המעודכנת.");
      else {setError("לא התקבל אישור שמירה. אפשר לנסות שוב.");return;}
      router.refresh();
    })}>{pending?"שמירה…":"קראתי את ההודעה, אפשר להמשיך"}</button>
  </section>;
}
