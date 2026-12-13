"use client";
import {useEffect,useRef} from "react";

// Confirms a sign-in address change. The one-use code stays in the URL fragment (never in the request URI or logs)
// and is posted once; the server applies the change only if the code is valid, unused and unexpired.
export default function EmailChange() {
  const started=useRef(false);
  useEffect(()=>{
    if(started.current) return;
    started.current=true;
    const code=new URLSearchParams(location.hash.slice(1)).get("code");
    history.replaceState(null,"","/auth/email");
    const fail=()=>location.replace("/login?email=expired");
    if(!code) {fail();return;}
    fetch("/auth/email/confirm",{method:"POST",body:code,redirect:"error",cache:"no-store"})
      .then(r=>r.ok?location.replace("/login?email=changed"):fail()).catch(fail);
  },[]);
  return <main id="main"><p role="status">מאשרים את הכתובת החדשה…</p><noscript>כדי להמשיך יש לאפשר JavaScript בדפדפן.</noscript></main>;
}
