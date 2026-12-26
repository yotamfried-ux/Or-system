"use client";
import {startTransition,useActionState,useEffect,useRef,type ReactNode} from "react";
import {attemptState,noAnswer} from "@/lib/attempt";
import {guideTo} from "@/components/required-guide";
import {manageBusiness,type ConsoleResult} from "./console-actions";
import { Said } from "@/components/ui/said";

export function ConsoleForm({action,id,children,label}:{action:string;id:string;children:ReactNode;label:string}) {
  const [result,submit,pending]=useActionState<ConsoleResult|null,FormData>(attemptState<ConsoleResult|null>(manageBusiness,()=>({ok:false,text:noAnswer})),null);
  const ref=useRef<HTMLFormElement>(null);
  useEffect(()=>{
    const field=result?.field&&ref.current?.elements.namedItem(result.field);
    if(result&&field instanceof HTMLElement) guideTo(field,result.text);
  },[result]);
  // Submitted by hand: a form with an action is emptied by React even when the server refuses it.
  return <form ref={ref} className="stack" onSubmit={e=>{
    e.preventDefault();
    const form=new FormData(e.currentTarget);
    startTransition(()=>submit(form));
  }}>
    <input type="hidden" name="action" value={action}/>
    <input type="hidden" name="id" value={id}/>
    <fieldset className="stack" style={{border:0,minWidth:0,padding:0}} disabled={pending}>
      <legend className="sr-only">{label}</legend>
      {children}
      {action!=="draft"&&<label><input type="checkbox" required name="confirmed"/> בדקתי את הפרטים ואני מאשרת את הפעולה</label>}
      <button className="btn btn--quiet">{pending?"שומרת…":label}</button>
    </fieldset>
    <Said said={result??null}/>
  </form>;
}
