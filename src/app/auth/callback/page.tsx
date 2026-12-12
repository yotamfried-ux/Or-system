"use client";
import {useEffect,useRef} from "react";

// The one-use recovery challenge stays out of the request URI and access logs.
// It grants no login. Only the server sets an HttpOnly cookie.
export default function Recovery() {
  const started=useRef(false);
  useEffect(()=>{
    if(started.current) return;
    started.current=true;
    const code=new URLSearchParams(location.hash.slice(1)).get("code");
    history.replaceState(null,"","/auth/callback");
    const fail=()=>location.replace("/login?link=expired");
    if(!code) {fail();return;}
    fetch("/auth/exchange",{method:"POST",body:code,redirect:"error",cache:"no-store"})
      .then(response=>response.ok?location.replace("/reset/update"):fail()).catch(fail);
  },[]);
  return <main id="main"><p role="status">הקישור בבדיקה…</p><noscript>כדי להמשיך יש לאפשר JavaScript בדפדפן.</noscript></main>;
}
