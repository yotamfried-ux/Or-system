"use client";
import {useActionState} from "react";
import {saveCadence} from "./measurement-actions";

export type Cadence = {revision:number;weight:number|null;circ:number|null};
export function MeasurementEditor({plan,rel,value}:{plan:string|null;rel:string|null;value:Cadence}) {
  const [state,action,busy]=useActionState(saveCadence.bind(null,plan,rel),{...value,message:"",error:false});
  return <form key={state.revision} action={action} className="stack">
    <input type="hidden" name="revision" value={state.revision}/>
    <p className="meta">גרסה {state.revision}. שדה ריק מחזיר את ברירת המחדל {rel?"של המסלול":"של המערכת"}. ברירת המחדל היא שקילה כל 7 ימים והיקפים כל 30 ימים. התאמה אישית קודמת לערכי המסלול.</p>
    <div className="row" style={{flexWrap:"wrap"}}>
      <label>ימים בין שקילות<input className="input" type="number" name="weight" defaultValue={state.weight??""} min={1} max={365}/></label>
      <label>ימים בין מדידות היקפים<input className="input" type="number" name="circ" defaultValue={state.circ??""} min={1} max={365}/></label>
    </div>
    <button className="btn btn--quiet" disabled={busy}>שמירת תדירות מדידות</button>
    {state.message&&<p role={state.error?"alert":"status"}>{state.message}</p>}
  </form>;
}
