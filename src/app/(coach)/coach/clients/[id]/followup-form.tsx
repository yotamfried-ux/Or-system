"use client";
import {useState,useTransition,type ReactNode} from "react";
import {useRouter} from "next/navigation";
import {attempt} from "@/lib/attempt";
import {saveFollowup} from "./actions";

export function FollowupForm({id,children}:{id:string;children:ReactNode}) {
  const router=useRouter();
  const [pending,start]=useTransition();
  const [message,setMessage]=useState<{ok:boolean;text:string}|null>(null);
  return <form className="stack" onSubmit={e=>{
    e.preventDefault();
    const form=new FormData(e.currentTarget);
    setMessage(null);
    start(async()=>{
      const r=await attempt(()=>saveFollowup(id,form));
      setMessage({ok:r.ok,text:r.ok?"התזמון נשמר.":r.message});
      if(r.ok) router.refresh();
    });
  }}>
    {children}
    {message&&<p className={"banner "+(message.ok?"banner--ok":"banner--urgent")} role={message.ok?"status":"alert"}>{message.text}</p>}
    <button className="btn btn--primary" disabled={pending}>{pending?"שומרת…":"שמירת תזמון"}</button>
  </form>;
}
