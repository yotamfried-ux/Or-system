"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import copy from "@/content/welcome.json";
import { remember } from "./guide-actions";

export function Guide({tier,name,start}:{tier:string|null;name:string;start:"welcome"|"tour"|"help"}) {
  const welcome=tier==="premium"||tier==="basic"||tier==="personal"||tier==="group"?copy[tier]:null;
  const premium=tier==="premium";
  const [step,setStep]=useState(start==="help"?-2:start==="welcome"&&welcome?-1:0);
  const [pending,run]=useTransition();
  const [failed,fail]=useState(false);
  const steps=[
    ["תוכנית האימונים","בלשונית התוכנית רואים את השבוע, מתחילים אימון ומעדכנים משקל וחזרות בכל סט.","/app/program"],
    ["שאלוני מעקב",premium?"שאלון שבועי ושאלון חודשי יופיעו במסך היום.":"כשהשאלון החודשי מוכן, הוא יופיע במסך היום.","/app#checkins"],
    ["התקדמות","כאן רואים מה השתנה, מודדים משקל והיקפים ומעלים תמונות."+(premium?" אפשר להעלות עד שלושה סרטוני טכניקה בשבוע.":""),"/app/progress"],
    ["קשר עם אור","כאן קוראים הערות והתאמות ושולחים הודעות למאמנת.","/app/messages"]
  ];
  function move(next:number) {
    if(step>=0 && next>=0 || start==="help") { setStep(next); return; }
    run(async()=>{
      fail(false);
      try { if(await remember(next===-2?"tour":"welcome")) {setStep(next);return;} } catch {}
      fail(true);
    });
  }
  if(step===-2) return start==="help"?<div className="row">
    {welcome&&<button className="btn" onClick={()=>setStep(-1)}>הודעת הפתיחה</button>}
    <button className="btn" onClick={()=>setStep(0)}>סיור באפליקציה</button></div>:null;
  return <section className="panel stack" aria-live="polite">
    {step===-1 && welcome ? <>
      {welcome.map((line,i)=>i===0?<h2 key={i}>{line.replace("[שם]",name)}</h2>:<p key={i}>{line}</p>)}
      {(tier==="basic"||tier==="premium")&&<p>{copy.hours}</p>}<p>{copy.links}</p>
      <div className="row"><Link className="btn btn--sm btn--quiet" href="/app/program">לתוכנית</Link><Link className="btn btn--sm btn--quiet" href="/app/account#service">לפרטי הליווי</Link></div>
    </> : <><span className="meta">{step+1} מתוך {steps.length}</span><h2>{steps[step][0]}</h2>
      <p>{steps[step][1]}</p><Link href={steps[step][2]}>מעבר אל {steps[step][0]}</Link></>}
    {failed&&<p role="alert">השמירה לא הצליחה. נסו שוב.</p>}
    <div className="row">
      {step>0&&<button className="btn" onClick={()=>setStep(step-1)}>חזרה</button>}
      <button disabled={pending} className="btn btn--primary" onClick={()=>move(step===3?-2:step+1)}>{step===-1?"הבנתי, נתחיל":step===3?"סיום":"הבא"}</button>
      <button disabled={pending} className="btn btn--quiet" onClick={()=>move(-2)}>דילוג</button>
    </div>
  </section>;
}
