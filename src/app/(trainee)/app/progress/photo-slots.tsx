"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Ask } from "@/components/ask";
import { angles, MediaItem } from "@/components/media";
import { heicHelp, readable, refusedUpload, tooLarge } from "@/lib/send-media";
import { StanceFigure } from "./figures";

type Angle = "front" | "side" | "back";
export type SlotPhoto = { id: string; shared: boolean };

/** The three photos of one month. Choosing a picture sends it: there is nothing else to fill in. */
export function PhotoSlots({ month, photos }: { month: string; photos: Partial<Record<Angle, SlotPhoto>> }) {
  const [share, setShare] = useState(false);
  const name = month.split("-").reverse().join(".");
  return (
    <div className="stack">
      <fieldset className="field"><legend>מי תראה את התמונות שמעלים עכשיו?</legend>
        <div className="choices">{[false, true].map((s) => <label key={String(s)} className="choice"><input type="radio" name="share" checked={share === s} onChange={() => setShare(s)} /><span>{s ? "גם אור" : "רק אני"}</span></label>)}</div>
        <span className="hint">{share ? "אור תראה את התמונות החדשות, לצורך מעקב מקצועי בלבד." : "אור לא תראה את התמונות החדשות."} אפשר לשנות בכל תמונה גם אחרי ההעלאה.</span></fieldset>
      <ul className="slots">{(Object.keys(angles) as Angle[]).map((a) => <Slot key={a} angle={a} month={month} name={name} share={share} photo={photos[a]} />)}</ul>
    </div>
  );
}

function Slot({ angle, month, name, share, photo }: { angle: Angle; month: string; name: string; share: boolean; photo?: SlotPhoto }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [state, setState] = useState<"" | "asking" | "sending" | "failed" | "done">("");
  const [text, setText] = useState("");
  const label = angles[angle], id = `slot-${angle}`;

  async function send(chosen: File) {
    setState("sending"); setText("");
    const fail = (why: string) => { setState("failed"); setText(why); };
    try {
      const ready = await readable(chosen);
      if (!ready) return fail(heicHelp);
      const large = tooLarge(ready.size);
      if (large) return fail(large);
      const body = new FormData();
      body.set("kind", "progress_photo"); body.set("angle", angle); body.set("month", month); body.set("file", ready);
      if (share) body.set("share", "on");
      const response = await fetch("/api/v1/media", { method: "POST", body });
      if (!response.ok) return fail(await refusedUpload(response));
      setFile(null); setState("done"); setText(share ? "נשמר. אור רואה את התמונה." : "נשמר. רק אני רואה את התמונה."); router.refresh();
    } catch { fail("החיבור נותק. התמונה שנבחרה עדיין כאן, ואפשר לנסות שוב. אם היא כבר נשמרה, היא תוחלף ולא תוכפל."); }
  }

  return (
    <li className="slot">
      <div className="slot__fig"><StanceFigure angle={angle} /></div>
      <div className="stack-sm">
        <div className="row"><h3>{label}</h3><span className={photo ? "chip chip--ok" : "chip"}>{photo ? "נשמר" : "חסר"}</span></div>
        {photo && <MediaItem key={photo.id} id={photo.id} angle={angle} month={name} owner date={photo.shared ? "אור רואה" : "רק אני רואה"} shared={photo.shared} />}
        {state === "asking" && file ? <Ask title={`להחליף את תמונת ${label} של ${name}?`} yes="כן, להחליף" no="להשאיר את הקיימת" onYes={() => send(file)} onNo={() => { setFile(null); setState(""); }}><p>התמונה הקודמת לא תוצג יותר.</p></Ask>
          : <div className="file-pick">
            <input id={id} className="file-pick__input" type="file" accept="image/*" disabled={state === "sending"} aria-label={`${photo ? "החלפת" : "הוספת"} תמונת ${label}`} onChange={(e) => {
              const chosen = e.target.files?.[0]; e.target.value = "";
              if (!chosen) return;
              setFile(chosen); setText("");
              if (photo) setState("asking"); else void send(chosen);
            }} />
            <label htmlFor={id} className={`btn btn--sm ${photo ? "btn--ghost" : "btn--strong"}`}>{state === "sending" ? "בהעלאה…" : photo ? "החלפה" : "צילום או בחירה"}</label>
            {state === "failed" && file && <button type="button" className="btn btn--sm btn--primary" onClick={() => send(file)}>ניסיון נוסף</button>}
          </div>}
        {text && <p role={state === "failed" ? "alert" : "status"} className="slot__msg">{text}</p>}
      </div>
    </li>
  );
}
