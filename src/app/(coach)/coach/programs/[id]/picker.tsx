"use client";
import { useEffect, useState } from "react";
import { options, type Options } from "./options";

export function usePicker(kind: "exercise"|"client"|"program", initial: Options | null) {
  const [request,setRequest] = useState({query:"",page:1,serial:initial ? 0 : 1});
  const [response,setResponse] = useState<{serial:number; data:Options|null}>({serial:0,data:initial});
  const {query,page,serial} = request;
  useEffect(() => {
    if (!serial) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const data = await options(kind,query,page);
        if (active) setResponse({serial,data});
      } catch {
        if (active) setResponse({serial,data:null});
      }
    },200);
    return () => { active=false; clearTimeout(timer); };
  },[kind,query,page,serial]);
  const refresh = (query:string,page:number) => setRequest(r=>({query,page,serial:r.serial+1}));
  const loading = response.serial !== serial;
  const data = loading ? null : response.data;
  const name = {exercise:"תרגילים",client:"לקוחות",program:"תוכניות"}[kind];
  return {
    items:data?.items ?? [],
    input: {value:query,maxLength:160,onChange:(e: React.ChangeEvent<HTMLInputElement>)=>refresh(e.target.value,1)},
    controls: <div className="row" role="group" aria-label={name}>
      <span className="meta" aria-live="polite">
        {loading ? "טוענים…" : !data ? "החיפוש נכשל." : !data.items.length ? "לא נמצאו תוצאות." :
          (page>1 || data.more) ? `עמוד ${page}` : ""}
      </span>
      {!loading && !data && <button type="button" className="btn btn--quiet" onClick={()=>refresh(query,page)}>ניסיון נוסף</button>}
      {page>1 && <button type="button" className="btn btn--sm btn--quiet" aria-label={`עמוד קודם של ${name}`} onClick={()=>refresh(query,page-1)}>הקודם</button>}
      {data?.more && <button type="button" className="btn btn--sm btn--quiet" aria-label={`עמוד הבא של ${name}`} onClick={()=>refresh(query,page+1)}>הבא</button>}
    </div>
  };
}
