"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useState, useTransition } from "react";
import { usePicker } from "./[id]/picker";
import { changeExerciseLink, linkedExercises, type Change, type Links, type Target } from "./exercise-links";

export function ExerciseLinksDialog({target,name}:{target:Target;name:string}) {
  const label=target.kind==="alternative" ? "ניהול חלופות" : "תרגילי בונוס";
  const [open,setOpen]=useState(false);
  return <Dialog.Root open={open} onOpenChange={setOpen}>
    <Dialog.Trigger asChild><button type="button" className="btn btn--sm btn--quiet">{label}</button></Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="dialog-overlay"/>
      <Dialog.Content className="dialog stack" dir="rtl">
        <Dialog.Title>{label} · {name}</Dialog.Title>
        <Dialog.Description className="muted">{target.kind==="alternative"
          ? "בחרי תרגילים מתאימים להחלפה לפני תחילת התיעוד. ההחלפה זמינה רק לתרגיל הזה."
          : "תרגילי הבונוס הם לבחירה ואינם תנאי להשלמת האימון. שינוי הרשימה לא ישנה סטים שכבר נוספו."}</Dialog.Description>
        <Editor target={target}/>
        <Dialog.Close asChild><button type="button" className="btn btn--quiet">סגירה</button></Dialog.Close>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

function Editor({target}:{target:Target}) {
  const {kind,id}=target;
  const picker=usePicker("exercise",null);
  const [choice,setChoice]=useState<{id:string;name:string}|null>(null);
  const [links,setLinks]=useState<Links|null>(null);
  const [page,setPage]=useState(1);
  const [version,setVersion]=useState(0);
  const [problem,setProblem]=useState("");
  const [notice,setNotice]=useState("");
  const [confirm,setConfirm]=useState<string|null>(null);
  const [pending,start]=useTransition();

  useEffect(()=>{
    let active=true;
    linkedExercises({kind,id},page).then(result=>{
      if(active) setLinks(result);
    }).catch(()=>{ if(active) setProblem("לא הצלחנו לטעון את הרשימה. אפשר לנסות שוב."); });
    return ()=>{ active=false; };
  },[kind,id,page,version]);

  function refresh(next:number) {
    setLinks(null);
    setProblem("");
    setConfirm(null);
    setPage(next);
    setVersion(v=>v+1);
  }
  function save(change:Change,added:boolean) {
    setNotice("");
    start(async()=>{
      try {
        const result=await changeExerciseLink(change);
        if(!result.ok) { setProblem(result.message); return; }
        setNotice(added ? "התרגיל נוסף לרשימה." : "התרגיל הוסר מהרשימה.");
        if(added) setChoice(null);
        refresh(added ? 1 : links?.rows.length===1 ? Math.max(1,page-1) : page);
      } catch { setProblem("לא התקבל אישור שמירה. יש לרענן את הרשימה ולבדוק את התוצאה."); }
    });
  }

  const busy=pending || !links || !!problem;
  return <>
    <div role="status" className="meta">{pending ? "בשמירה…" : !links && !problem ? "בטעינה…" : notice}</div>
    {problem && <div role="alert" className="banner banner--warn">{problem}
      <button className="btn btn--sm btn--quiet" onClick={()=>refresh(page)}>רענון הרשימה</button>
    </div>}
    <div className="stack-sm">
      <h3>תרגילים שנבחרו</h3>
      {links && !links.rows.length && <p className="muted">אין תרגילים ברשימה זו.</p>}
      {links?.rows.map(row=><div className="spread" key={row.id}>
        <span>{row.name}{row.count!==null && ` · ${row.count} סטים`}{row.archived && " · בארכיון"}</span>
        {confirm!==row.id
          ? <button disabled={busy} type="button" className="btn btn--quiet btn--sm" aria-label={"הסרת "+row.name} onClick={()=>setConfirm(row.id)}>הסרה</button>
          : <div className="row">
            <button disabled={busy} type="button" className="btn btn--danger btn--sm" onClick={()=>save(kind==="alternative"
              ? {kind,id,exercise:row.id,revision:links.revision!,add:false}
              : {kind:"removeBonus",id,exercise:row.id,stamp:row.stamp!},false)}>אישור הסרה</button>
            <button type="button" className="btn btn--quiet btn--sm" onClick={()=>setConfirm(null)}>ביטול</button>
          </div>}
      </div>)}
      {(page>1 || links?.more) && <div className="row">
        <button className="btn btn--quiet btn--sm" disabled={busy || page===1} onClick={()=>refresh(page-1)}>הקודם ברשימה</button>
        <span>עמוד {page}</span>
        <button className="btn btn--quiet btn--sm" disabled={busy || !links?.more} onClick={()=>refresh(page+1)}>הבא ברשימה</button>
      </div>}
    </div>
    <form className="stack-sm" onSubmit={e=>{
      e.preventDefault();
      if(!choice || busy) return;
      const form=new FormData(e.currentTarget);
      save(kind==="alternative"
        ? {kind,id,exercise:choice.id,revision:links!.revision!,add:true}
        : {kind,id,exercise:choice.id,add:true,sets:Number(form.get("sets")),reps:Number(form.get("reps")),rest:Number(form.get("rest"))},true);
    }}>
      <label className="field">חיפוש במאגר התרגילים<input className="input" type="search" {...picker.input}
        onChange={e=>{ setChoice(null); picker.input.onChange(e); }}/></label>
      {picker.controls}
      <label className="field">תרגיל להוספה
        <select className="input" value={choice?.id ?? ""} required disabled={busy}
          onChange={e=>setChoice(picker.items.find(item=>item.id===e.target.value) ?? null)}>
          <option value="">בחירת תרגיל</option>
          {picker.items.filter(item=>kind==="bonus"||item.id!==id).map(item=>
            <option key={item.id} value={item.id} disabled={links?.rows.some(r=>r.id===item.id)}>{item.name} · {item.category}</option>)}
        </select>
      </label>
      {kind==="bonus" && <div className="row">
        <label className="field">סטים<input type="number" className="input" name="sets" required min={1} max={50}/></label>
        <label className="field">חזרות בכל סט<input type="number" className="input" name="reps" required min={1} max={1000}/></label>
        <label className="field">מנוחה בשניות<input type="number" className="input" name="rest" required min={0} max={3600}/></label>
      </div>}
      <button className="btn btn--primary" type="submit" disabled={busy || !choice}>{kind==="bonus"?"הוספת בונוס":"הוספת חלופה"}</button>
    </form>
  </>;
}
