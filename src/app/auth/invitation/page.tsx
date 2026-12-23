"use client";
import {useEffect,useRef} from "react";

// The invitation's token, address and proof stay out of the request URI and access logs.
export default function Invitation() {
  const started=useRef(false);
  useEffect(()=>{
    if(started.current) return;
    started.current=true;
    const body=location.hash.slice(1);
    history.replaceState(null,"","/auth/invitation");
    const fail=()=>location.replace("/join?state=invalid");
    if(!body) {fail();return;}
    fetch("/auth/invitation/open",{method:"POST",body,redirect:"error",cache:"no-store"})
      .then(async response=>response.ok?location.replace(await response.text()):fail()).catch(fail);
  },[]);
  return <main id="main"><p role="status">ההזמנה נפתחת…</p><noscript>כדי להמשיך יש לאפשר JavaScript בדפדפן.</noscript></main>;
}
