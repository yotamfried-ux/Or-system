"use client";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";

const never = () => () => {};

/** The code stays in the part of the address after "#", so it does not reach the server until the button is pressed. */
export function TurnOff() {
  const code = useSyncExternalStore(never, () => new URLSearchParams(location.hash.slice(1)).get("code") ?? "", () => null);
  const [state, setState] = useState<"ask" | "off" | "on" | "bad" | "failed">("ask");
  const [busy, setBusy] = useState(false);
  const send = async (on: boolean) => {
    setBusy(true);
    const r = await fetch("/api/v1/mail/reminders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code, on }), cache: "no-store" }).catch(() => null);
    setBusy(false);
    setState(r?.ok ? (on ? "on" : "off") : r?.status === 400 ? "bad" : "failed");
  };
  if (code === "" || state === "bad") return <p role="alert">הקישור לא שלם. אפשר ללחוץ שוב על הקישור שבמייל, או לשנות את הבחירה <Link href="/app/account#mail">בחשבון שלך</Link>.</p>;
  return <>
    {state === "off" ? <p className="banner banner--ok" role="status">התזכורות הופסקו.</p>
      : state === "on" ? <p className="banner banner--ok" role="status">התזכורות יגיעו שוב.</p>
      : <p>להפסיק לקבל תזכורות על אימונים, שאלונים ומדידות?</p>}
    {state !== "on" && <p className="meta">כשאור מזיזה או מבטלת אימון עדיין יגיע מייל.</p>}
    {state === "failed" && <p className="banner banner--urgent" role="alert">זה לא נשמר. בודקים את החיבור ומנסים שוב.</p>}
    {state === "off" ? <button type="button" className="btn btn--quiet" disabled={busy} onClick={() => send(true)}>לקבל שוב תזכורות</button>
      : state !== "on" && <button type="button" className="btn btn--primary" disabled={busy || code === null} onClick={() => send(false)}>{busy ? "רגע…" : "להפסקת התזכורות"}</button>}
    <Link href="/app">לאפליקציה</Link>
  </>;
}
