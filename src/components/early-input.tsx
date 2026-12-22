"use client";
import { useEffect } from "react";

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
type Early = { ready: boolean; target: HTMLElement | null; at: number; fields: Map<Field, string | boolean> };

// The page is painted, and looks ready, before React answers. On a slow connection a tap in that gap was lost,
// typed text was cleared, and a submitted form was sent by the browser itself, with its fields in the address
// (and so in server logs). This runs before any content: it keeps what was typed and the last such tap or
// submission, in memory only, and stops the browser's own submission.
// Forms with an `action` are React's own (server actions work without it), so they are left alone.
const CAPTURE = `(()=>{const q=window.__early={ready:false,target:null,at:0,fields:new Map()};
const keep=t=>{q.target=t;q.at=performance.now()};
const on=(type,f)=>addEventListener(type,e=>{if(!q.ready)f(e)},true);
on("input",e=>{const t=e.target,v=/^(checkbox|radio)$/.test(t.type)?t.checked:t.value;if(v!==undefined){q.fields.delete(t);q.fields.set(t,v)}});
on("click",e=>{const b=e.target instanceof Element&&e.target.closest("button");if(b&&(b.type==="button"||!b.form))keep(b)});
on("submit",e=>{const f=e.target;if(f.hasAttribute("action")||f.method!=="get")return;e.preventDefault();keep(e.submitter||f.querySelector("[type=submit]"))})})()`;

/**
 * Enters again what the visitor entered. After hydration the field may still show it while React does not know:
 * React compares with the last value it saw, so that value is moved away first.
 */
function restore(field: Field, value: string | boolean) {
  if (!field.isConnected || field.disabled) return;
  if (typeof value === "boolean") {
    (field as HTMLInputElement).checked = !value;
    field.click();
    return;
  }
  field.value = "";
  // The element's own setter, which React does not observe.
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")?.set?.call(field, value);
  field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
}

async function replay(early: Early) {
  const { target, at, fields } = early;
  early.target = null;
  early.fields = new Map();
  // One at a time: a form that keeps all its fields in one state must render between two changes.
  for (const [field, value] of fields) {
    restore(field, value);
    await new Promise(done => setTimeout(done));
  }
  // Something that opens long after the tap would only surprise.
  if (target?.isConnected && performance.now() - at < 15_000) target.click();
}

/** First in <body>. The nonce is the page's own CSP nonce (src/proxy.ts). */
export function EarlyInput({ nonce }: { nonce?: string }) {
  useEffect(() => {
    const early = (window as { __early?: Early }).__early;
    if (!early || early.ready) return;
    early.ready = true;
    void replay(early);
  }, []);
  return <script nonce={nonce} suppressHydrationWarning>{CAPTURE}</script>;
}
