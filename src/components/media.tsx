"use client";
import { attempt } from "@/lib/attempt";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { heicHelp, lostUpload, readable, refusedUpload, tooLarge } from "@/lib/send-media";
import { Ask } from "./ask";
import { requestDeletion, setSharing } from "./guide-actions";
import "./media.css";
import { Said, type SaidText } from "@/components/ui/said";

export const angles:Record<string,string>={front:"חזית",side:"פרופיל",back:"גב"};
export function Upload({kind}:{kind:"progress_photo"|"technique_video"|"professional"}) {
  const video=kind==="technique_video"||kind==="professional";
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState<SaidText>(null);
  const [fileName,setFileName]=useState("");
  const router=useRouter();
  return <form className="stack" onSubmit={async e=>{
    e.preventDefault();
    const form=e.currentTarget;
    const body=new FormData(form);
    const chosen=body.get("file");
    setMessage(null);
    if(!(chosen instanceof File)) return;
    setBusy(true);
    try {
      const file=video?chosen:await readable(chosen);
      if(!file) {setMessage({ok:false,text:heicHelp});return;}
      const large=tooLarge(file.size,video);
      if(large) {setMessage({ok:false,text:large});return;}
      body.set("file",file);
      const response=await fetch("/api/v1/media",{method:"POST",body});
      if(response.ok) {
        const result=await response.json();
        setMessage({ok:true,text:result.url?"להדבקה בשדה סרטון הדגמה בעריכת התרגיל · "+result.url:result.object?"מזהה הנכס שהועלה · "+result.object:"הקובץ נשמר."});
        form.reset();setFileName("");router.refresh();
      } else setMessage({ok:false,text:await refusedUpload(response)});
    } catch {setMessage({ok:false,text:lostUpload});}
    finally {setBusy(false);}
  }}>
    <input type="hidden" name="kind" value={kind}/>
    <div className="field">
      <span id={`${kind}-file-l`}>{video?"סרטון · MP4, MOV או WebM עד 24 מ״ב":"תמונה · JPEG, PNG או WebP עד 10 מ״ב"}</span>
      <div className="file-pick">
        <input id={`${kind}-file`} className="file-pick__input" type="file" name="file" required aria-labelledby={`${kind}-file-l`} onChange={e=>setFileName(e.target.files?.[0]?.name??"")} accept={video?"video/mp4,video/quicktime,video/webm":"image/*"}/>
        <label htmlFor={`${kind}-file`} className="btn btn--sm btn--quiet">בחירת קובץ</label>
        <span className="file-pick__name" dir="auto">{fileName||"לא נבחר קובץ"}</span>
      </div>
    </div>
    {kind==="progress_photo"&&<label>זווית צילום<select className="select" name="angle" required><option value="">בחירה</option>{Object.entries(angles).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>}
    {(kind==="progress_photo"||kind==="technique_video")&&<label><input type="checkbox" name="share"/> לשתף עם אור לצורך מעקב מקצועי בלבד</label>}
    <button disabled={busy} className="btn btn--primary">{busy?"בהעלאה…":"העלאה"}</button>
    <Said said={message}/>
  </form>;
}

const imageLabel = (angle:string) => angles[angle] ?? "תמונת התקדמות ישנה";

/** A short-lived private address of one file, or null. */
export async function privateFile(id:string):Promise<string|null> {
  try {
    const r=await fetch("/api/v1/media/"+id+"/download",{cache:"no-store"});
    return r.ok?(await r.json()).url:null;
  } catch { return null; }
}

/** Whether Or sees the file. It says what is true now, and one press changes it. */
export function ShareSwitch({id,shared,what}:{id:string;shared:boolean;what:string}) {
  const router=useRouter();
  const [on,setOn]=useState(shared);
  const [error,setError]=useState("");
  const [pending,start]=useTransition();
  return <div className="stack-sm">
    <button type="button" role="switch" aria-checked={on} aria-label={`שיתוף עם אור: ${what}`} className="switch" disabled={pending} onClick={()=>start(async()=>{
      setError("");
      const r=await attempt(()=>setSharing(id,!on));
      if(r.ok) {setOn(!on);router.refresh();} else setError(r.message);
    })}><span className="switch__track" aria-hidden="true"/><span>שיתוף עם אור</span></button>
    <p className="meta" role="status">{on?"אור רואה את הקובץ הזה.":"רק אני רואה את הקובץ הזה."}</p>
    <Said said={error?{ok:false,text:error}:null}/>
  </div>;
}

export function DeleteMedia({id,what}:{id:string;what:string}) {
  const router=useRouter();
  const [asked,ask]=useState(false);
  const [error,setError]=useState("");
  const [pending,start]=useTransition();
  if(!asked) return <button type="button" className="btn btn--sm btn--ghost" aria-label={`מחיקה: ${what}`} onClick={()=>ask(true)}>מחיקה</button>;
  return <Ask title={`למחוק את ${what}?`} danger yes={pending?"מוחק…":"כן, למחוק"} no="להשאיר" busy={pending} onNo={()=>{ask(false);setError("");}} onYes={()=>start(async()=>{
    setError("");
    const r=await attempt(()=>requestDeletion(id));
    if(r.ok) router.refresh(); else setError(r.message);
  })}>
    <p>הקובץ ייעלם מיד מכאן וגם אצל אור, ויועבר למחיקה. אי אפשר להחזיר אותו.</p>
    <Said said={error?{ok:false,text:error}:null}/>
  </Ask>;
}

export function MediaItem({id,angle,owner,date,shared=false,month}:{id:string;angle:string|null;owner:boolean;date:string;shared?:boolean;month?:string}) {
  const [url,setUrl]=useState("");
  const [open,setOpen]=useState(false);
  const [error,setError]=useState(false);
  const label=angle?imageLabel(angle):"סרטון טכניקה";
  const what=angle?`${angles[angle]?"תמונת ":""}${label}${month?` של ${month}`:""}`:`הסרטון מ־${date}`;
  return <div className="stack-sm">
    <div className="row"><span><b>{label}</b> <span className="meta">{date}</span></span>
      <button type="button" className="btn btn--sm" aria-expanded={open} aria-label={`${open?"סגירה":"צפייה"}: ${what}`} onClick={async()=>{
        setUrl("");setError(false);
        if(open) {setOpen(false);return;}
        setOpen(true);
        const address=await privateFile(id);
        if(address) setUrl(address); else setError(true);
      }}>{open?"סגירה":"צפייה"}</button>
    </div>
    {open&&<>
      {url&&!error&&(angle?<img alt={what} src={url} referrerPolicy="no-referrer" onError={()=>setError(true)}/>:<video controls src={url} onError={()=>setError(true)}/>)}
      {!url&&!error&&<p className="meta" role="status">טוען…</p>}
      {error&&<p role="alert">הקובץ אינו זמין כרגע.</p>}
      {owner&&<><ShareSwitch id={id} shared={shared} what={what}/><DeleteMedia id={id} what={what}/></>}
    </>}
  </div>;
}
