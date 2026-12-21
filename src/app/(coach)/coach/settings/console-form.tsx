"use client";
import {useActionState,type ReactNode} from "react";
import {manageBusiness} from "./console-actions";

export function ConsoleForm({action,id,children,label}:{action:string;id:string;children:ReactNode;label:string}) {
  const [message,submit,pending]=useActionState(manageBusiness,"");
  return <form className="stack" action={submit}>
    <input type="hidden" name="action" value={action}/>
    <input type="hidden" name="id" value={id}/>
    <fieldset className="stack" style={{border:0,minWidth:0,padding:0}} disabled={pending}>
      <legend className="sr-only">{label}</legend>
      {children}
      {action!=="draft"&&<label><input type="checkbox" required name="confirmed"/> בדקתי את הפרטים ואני מאשרת את הפעולה</label>}
      <button className="btn btn--quiet">{pending?"שומרת…":label}</button>
    </fieldset>
    {message&&<p role="status">{message}</p>}
  </form>;
}
