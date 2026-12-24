"use client";
import { attempt } from "@/lib/attempt";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Ask } from "@/components/ask";
import { guideTo } from "@/components/required-guide";
import guide from "@/content/measurements.json";
import { dateText, doubt, parsed, refused, TAPE, withUnit, type Known, type MetricKey } from "@/lib/measurements";
import { recordMetrics, setSide } from "./actions";
import { TapeFigure } from "./figures";

type Draft = { owner: string; step: number; values: Record<string, string> };
// Kept while moving between the parts of the application, in this tab's memory only.
let kept: Draft | null = null;

const sideName = (s: string) => s === "right" ? "ימין" : "שמאל";

/** Circumferences one at a time: where the tape goes, what it was last time, and one field. Nothing is saved until the end. */
export function Tape({ owner, today, last, sides, start: open }: { owner: string; today: string; last: Partial<Record<MetricKey, Known>>; sides: { arm: string | null; leg: string | null }; start: boolean }) {
  const router = useRouter(); const [pending, run] = useTransition();
  // -1: the introduction. TAPE.length: the summary before saving.
  const [step, setStep] = useState(open ? 0 : -1);
  const [values, setValues] = useState<Record<string, string>>({});
  const [date, setDate] = useState(today);
  const [side, setSides] = useState(sides);
  const [picking, setPicking] = useState(false);
  const [asked, setAsked] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [fixing, setFixing] = useState(false);
  const moved = useRef(open);

  useEffect(() => { if (kept?.owner === owner) { setValues(kept.values); setStep(kept.step); } }, [owner]);
  // Each step starts at its field, so the whole round can be typed without searching for it.
  useEffect(() => {
    if (!moved.current) return;
    const target = document.getElementById("tape-value") ?? document.getElementById("tape-head");
    target?.focus({ preventScroll: true });
    document.getElementById("tape")?.scrollIntoView({ block: "start" });
  }, [step]);

  const go = (to: number, next = values) => { kept = { owner, step: to, values: next }; moved.current = true; setAsked(null); setPicking(false); setMsg(null); setStep(to); };
  const spot = TAPE[step], limb = spot?.key === "arm" ? "arm" : spot?.key === "thigh" ? "leg" : null;
  const chosen = limb && side[limb];
  const filled = TAPE.filter((m) => (values[m.key] ?? "").trim());

  const onward = (now = values) => { go(fixing ? TAPE.length : step + 1, now); setFixing(false); };
  const choose = (s: "right" | "left") => run(async () => {
    const r = await attempt(() => setSide(limb!, s));
    if (!r.ok) return setMsg({ ok: false, text: r.message });
    setMsg(null); setSides({ ...side, [limb!]: s }); setPicking(false);
    document.getElementById("tape-value")?.focus();
  });
  const next = (sure = false) => {
    const field = document.getElementById("tape-value"), v = parsed(values[spot.key]);
    if (limb && !chosen) return guideTo(document.querySelector<HTMLElement>("input[name=side]"), "צריך לבחור צד קבוע");
    if (v === null) return guideTo(field, "למלא מידה, או ללחוץ על דילוג");
    const why = refused(spot.key, v); if (why) return guideTo(field, why);
    const question = doubt(spot.key, v, last[spot.key]);
    if (question && !sure) return setAsked(question);
    onward();
  };
  const save = () => {
    if (!filled.length) return go(0);
    run(async () => {
      const r = await attempt(() => recordMetrics({ date, weight: null, steps: null, bodyFat: null, circumferences: Object.fromEntries(filled.map((m) => [m.key, parsed(values[m.key])!])) }));
      if (!r.ok) return setMsg({ ok: false, text: r.message });
      setValues({}); go(-1, {}); kept = null; setDate(today);
      setMsg({ ok: true, text: "ההיקפים נשמרו." }); router.refresh();
    });
  };
  const note = msg && <p className={`banner ${msg.ok ? "banner--ok" : "banner--urgent"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p>;

  if (step < 0) return (
    <div className="stack">
      {note}
      <p id="tape-head" tabIndex={-1}>שש מידות, אחת בכל פעם, עם ציור שמראה איפה מניחים את הסרט. אפשר לדלג על מה שלא מודדים.</p>
      <p className="meta">{guide.spots.tape}</p>
      <button type="button" id="tape-start" className="btn btn--strong" style={{ justifySelf: "start" }} onClick={() => go(0)}>התחלת מדידת היקפים</button>
    </div>
  );

  if (!spot) return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <h3 id="tape-head" tabIndex={-1}>{filled.length ? "בדיקה ושמירה" : "לא מולאה אף מידה"}</h3>
      {filled.length > 0 && <>
        <ul className="list tp-sum">{filled.map((m) => <li key={m.key}><span>{m.label}</span><b>{withUnit(m.key, parsed(values[m.key])!)}</b>
          <button type="button" className="btn btn--sm btn--ghost" aria-label={`תיקון ${m.label}`} onClick={() => { go(TAPE.indexOf(m)); setFixing(true); }}>תיקון</button></li>)}</ul>
        <div className="field" style={{ maxWidth: 220 }}><label htmlFor="tape-date">תאריך המדידה</label><input id="tape-date" type="date" className="input" required value={date} max={today} onChange={(e) => setDate(e.target.value)} /></div>
      </>}
      {note}
      <div className="row">{filled.length > 0 && <button className="btn btn--primary" disabled={pending}>{pending ? "שומר…" : "שמירת ההיקפים"}</button>}
        <button type="button" className="btn btn--quiet" onClick={() => go(filled.length ? TAPE.length - 1 : 0)}>{filled.length ? "חזרה" : "חזרה להתחלה"}</button></div>
    </form>
  );

  const before = last[spot.key];
  return (
    <form className="tp" noValidate onSubmit={(e) => { e.preventDefault(); next(); }}>
      <TapeFigure spot={spot.key} side={chosen} />
      <div className="stack">
        <div><p className="meta">מידה {step + 1} מתוך {TAPE.length}</p><h3>{spot.label}</h3></div>
        <p id="tape-how">{guide.spots[spot.key as keyof typeof guide.spots]}</p>
        {limb && (!chosen || picking) && <fieldset className="field"><legend>{limb === "arm" ? "באיזו יד למדוד תמיד?" : "באיזו רגל למדוד תמיד?"}</legend>
          <div className="choices">{(["right", "left"] as const).map((s) => <label key={s} className="choice"><input type="radio" name="side" disabled={pending} checked={chosen === s} onChange={() => choose(s)} onClick={() => { if (chosen === s) setPicking(false); }} /><span>{sideName(s)}</span></label>)}</div>
          <span className="hint">מודדים תמיד באותו צד, כדי שאפשר יהיה להשוות.{chosen ? " אחרי שינוי הצד, ההשוואה למדידות קודמות פחות מדויקת." : ""}</span></fieldset>}
        {limb && chosen && !picking && <p>צד קבוע: <b>{sideName(chosen)}</b> <button type="button" className="btn btn--sm btn--ghost" onClick={() => setPicking(true)}>שינוי צד</button></p>}
        <div className="field" style={{ maxWidth: 220 }}><label htmlFor="tape-value">{spot.label} (ס״מ)</label>
          <input id="tape-value" key={spot.key} className="input num" inputMode="decimal" autoComplete="off" aria-describedby="tape-how tape-before" value={values[spot.key] ?? ""} onChange={(e) => { const v = { ...values, [spot.key]: e.target.value }; setValues(v); kept = { owner, step, values: v }; setAsked(null); }} />
          <span className="hint" id="tape-before">{before ? `בפעם הקודמת: ${withUnit(spot.key, before.value)}, ב־${dateText(before.date)}` : "עוד לא נמדד"}</span></div>
        {note}
        {asked ? <Ask title="המספר הזה נכון?" yes="כן, להמשיך" no="תיקון" onYes={() => next(true)} onNo={() => { setAsked(null); document.getElementById("tape-value")?.focus(); }}><p>{asked}</p></Ask>
          : <div className="row"><button className="btn btn--primary" disabled={pending}>הבא</button>
            <button type="button" className="btn btn--quiet" onClick={() => { const v = { ...values, [spot.key]: "" }; setValues(v); onward(v); }}>דילוג</button>
            <button type="button" className="btn btn--ghost" onClick={() => { setFixing(false); go(step - 1); }}>חזרה</button></div>}
      </div>
    </form>
  );
}
