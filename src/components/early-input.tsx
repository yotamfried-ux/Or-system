"use client";
import { useEffect } from "react";

type Early = { ready: boolean; target: HTMLElement | null; at: number };

// The page is painted, and looks ready, before React answers. On a slow connection a tap in that gap was lost,
// and a submitted form was sent by the browser itself, with its fields in the address (and so in server logs).
// This runs before any content: it keeps the last such tap or submission and stops the browser's own submission.
// Forms with an `action` are React's own (server actions work without it), so they are left alone.
const CAPTURE = `(()=>{const q=window.__early={ready:false,target:null,at:0};
const keep=t=>{q.target=t;q.at=performance.now()};
addEventListener("click",e=>{if(q.ready)return;const b=e.target instanceof Element&&e.target.closest("button");if(b&&(b.type==="button"||!b.form))keep(b)},true);
addEventListener("submit",e=>{const f=e.target;if(q.ready||f.hasAttribute("action")||f.method!=="get")return;e.preventDefault();keep(e.submitter||f.querySelector("[type=submit]"))},true)})()`;

/** First in <body>. The nonce is the page's own CSP nonce (src/proxy.ts). */
export function EarlyInput({ nonce }: { nonce?: string }) {
  useEffect(() => {
    const early = (window as { __early?: Early }).__early;
    if (!early || early.ready) return;
    early.ready = true;
    const target = early.target;
    early.target = null;
    // Something that opens long after the tap would only surprise.
    if (target?.isConnected && performance.now() - early.at < 15_000) target.click();
  }, []);
  return <script nonce={nonce} suppressHydrationWarning>{CAPTURE}</script>;
}
