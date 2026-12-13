"use client";
import {useEffect,useRef} from "react";

// Confirms a new account's email address. The one-use code stays in the URL fragment (never in the request URI or
// access logs) and is posted once; the server creates and signs in the account only if the code is valid.
export default function VerifyEmail() {
  const started=useRef(false);
  useEffect(()=>{
    if(started.current) return;
    started.current=true;
    const code=new URLSearchParams(location.hash.slice(1)).get("code");
    history.replaceState(null,"","/auth/verify");
    const fail=()=>location.replace("/register/check?link=expired");
    if(!code) {fail();return;}
    fetch("/auth/verify/confirm",{method:"POST",body:code,redirect:"error",cache:"no-store"})
      .then(r=>r.ok?location.replace("/onboarding?welcome=1"):fail()).catch(fail);
  },[]);
  return <main id="main" className="auth-verify"><p role="status" aria-live="polite">מאשרים את כתובת האימייל ופותחים את החשבון…</p><noscript>כדי להמשיך יש לאפשר JavaScript בדפדפן.</noscript></main>;
}
