"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { requestDeletion } from "./guide-actions";

const angles:Record<string,string>={front:"חזית",side:"פרופיל",back:"גב"};
export function Upload({kind}:{kind:"progress_photo"|"technique_video"|"professional"|"landing-media"}) {
  const video=kind==="technique_video"||kind==="professional";
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [fileName,setFileName]=useState("");
  const router=useRouter();
  return <form className="stack" onSubmit={async e=>{
    e.preventDefault();
    const form=e.currentTarget;
    const chosen=new FormData(form).get("file");
    const limit=video?24:10;
    if(chosen instanceof File&&chosen.size>limit*1024*1024) {
      setMessage(`הקובץ גדול מדי (${Math.ceil(chosen.size/1024/1024)} מ״ב). אפשר להעלות עד ${limit} מ״ב.${video?" כדאי לקצר את הסרטון לסט אחד ולנסות שוב.":""}`);
      return;
    }
    setBusy(true);setMessage("");
    try {
      const response=await fetch("/api/v1/media",{method:"POST",body:new FormData(form)});
      if(response.ok) {
        const result=await response.json();
        setMessage(result.url?"להדבקה בשדה סרטון הדגמה בעריכת התרגיל · "+result.url:result.object?"מזהה הנכס שהועלה · "+result.object:"הקובץ נשמר.");
        form.reset();setFileName("");router.refresh();
      } else setMessage(response.status===429?"מכסת ההעלאות נוצלה.":response.status===400||response.status===413?"יש לבדוק את סוג הקובץ וגודלו.":"ההעלאה לא הושלמה. בדקו הרשאות וזמינות אחסון.");
    } catch {setMessage("החיבור נותק. בדקו אם הקובץ נשמר לפני העלאה נוספת.");}
    finally {setBusy(false);}
  }}>
    <input type="hidden" name="kind" value={kind}/>
    <div className="field">
      <span id={`${kind}-file-l`}>{video?"סרטון · MP4, MOV או WebM עד 24 מ״ב":"תמונה · JPEG, PNG או WebP עד 10 מ״ב"}</span>
      <div className="file-pick">
        <input id={`${kind}-file`} className="file-pick__input" type="file" name="file" required aria-labelledby={`${kind}-file-l`} onChange={e=>setFileName(e.target.files?.[0]?.name??"")} accept={video?"video/mp4,video/quicktime,video/webm":"image/jpeg,image/png,image/webp"}/>
        <label htmlFor={`${kind}-file`} className="btn btn--sm btn--quiet">בחירת קובץ</label>
        <span className="file-pick__name" dir="auto">{fileName||"לא נבחר קובץ"}</span>
      </div>
    </div>
    {kind==="progress_photo"&&<label>זווית צילום<select className="select" name="angle" required><option value="">בחירה</option>{Object.entries(angles).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>}
    {(kind==="progress_photo"||kind==="technique_video")&&<label><input type="checkbox" name="share"/> לשתף עם אור לצורך מעקב מקצועי בלבד</label>}
    <button disabled={busy} className="btn btn--primary">{busy?"בהעלאה…":"העלאה"}</button>
    {message&&<p role="status" style={{overflowWrap:"anywhere"}}>{message}</p>}
  </form>;
}

const imageLabel = (angle:string) => angles[angle] ?? "תמונת התקדמות ישנה";

export function MediaItem({id,angle,owner,date}:{id:string;angle:string|null;owner:boolean;date:string}) {
  const [url,setUrl]=useState("");
  const [error,setError]=useState(false);
  return <div className="stack-sm">
    <div className="row"><b>{angle?imageLabel(angle):"סרטון טכניקה"} · {date}</b>
      <button className="btn btn--sm" onClick={async()=>{
        if(url) {setUrl("");return;}
        setError(false);
        try {
          const r=await fetch("/api/v1/media/"+id+"/download",{cache:"no-store"});
          if(!r.ok) throw Error();
          setUrl((await r.json()).url);
        } catch { setError(true); }
      }}>{url?"סגירה":"צפייה"}</button>
      {owner&&<form action={requestDeletion}><input type="hidden" name="id" value={id}/><button className="btn btn--sm">בקשת מחיקה</button></form>}
    </div>
    {url&&(angle?<img alt={imageLabel(angle)} src={url} referrerPolicy="no-referrer" onError={()=>setError(true)}/>:<video controls src={url} onError={()=>setError(true)}/>)}
    {error&&<p role="alert">הקובץ אינו זמין כרגע.</p>}
  </div>;
}
