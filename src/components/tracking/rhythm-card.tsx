"use client";
import { useId, useRef, useState } from "react";
import { guideTo } from "@/components/required-guide";
import { Choices, See, useAutosave } from "@/components/ui/choices";
import { measureKinds, measureLabel, presetOf, presets, rhythmText, unitLimit, type MeasureKind, type Rhythm, type RhythmVersion } from "@/lib/rhythm";
import { dateText } from "@/lib/measurements";
import { saveRhythm } from "./actions";

type Choice = "general" | keyof typeof presets | "other" | "off";
const legend: Record<MeasureKind, string> = { weight: "שקילה", circumferences: "היקפים", photos: "תמונות התקדמות" };
const units = { day: "ימים", week: "שבועות", month: "חודשים" } as const;

/** How often to weigh, measure and take photos: for everyone (`rel` null), or for one trainee. */
type Last = Partial<Record<MeasureKind, { last: string | null; dueOn: string; due: boolean }>>;
export function RhythmCard({ rel = null, value: initial, last = {} }: { rel?: string | null; value: RhythmVersion; last?: Last }) {
  const { value: v, change, error } = useAutosave(initial, (next, saved) => saveRhythm(rel, saved.revision, next.saved));
  const holds = { ...v.general, ...v.own };
  const set = (kind: MeasureKind, rhythm: Rhythm | null) => {
    // An older personal choice is not in `saved` yet, so it is written together with the first new one.
    const written = { ...(rel ? v.own : v.saved) }, own = { ...v.own };
    if (rhythm) { written[kind] = rhythm; own[kind] = rhythm; } else { delete written[kind]; delete own[kind]; }
    change({ ...v, saved: written, own, plans: v.plans.filter((k) => k !== kind) });
  };
  const due = measureKinds.filter((k) => holds[k]!.unit !== "off");
  return (
    <section className="panel set-card" id="measuring" aria-labelledby="ms-t">
      <h2 id="ms-t">מדידות</h2>
      {measureKinds.map((kind) => <Kind key={kind} kind={kind} own={v.own[kind]} general={rel ? v.general[kind]! : null} byPlan={v.plans.includes(kind)} last={last[kind]} set={(r) => set(kind, r)} />)}
      <See title={rel ? "מה יקרה" : undefined}>
        <p>{due.length ? <>תזכורת כשמגיע הזמן: {due.map((k) => `${measureLabel[k]} ${rhythmText(holds[k]!)}`).join(", ")}.</> : "לא מגיעות תזכורות מדידה. אפשר למדוד גם בלעדיהן."}</p>
      </See>
      {error}
      <p className="meta">{rel ? "הספירה מתחילה מהמדידה האחרונה." : "הספירה מתחילה מהמדידה האחרונה של כל אחד. אפשר לשנות למישהו אחד בכרטיס שלו."}</p>
    </section>
  );
}

function Kind({ kind, own, general, byPlan, last, set }: { kind: MeasureKind; own?: Rhythm; general: Rhythm | null; byPlan: boolean; last?: Last[MeasureKind]; set: (r: Rhythm | null) => void }) {
  const [open, setOpen] = useState(false);
  const now: Choice = own ? presetOf(own) : "general";
  const options: [Choice, string][] = [["week", "פעם בשבוע"], ["fortnight", "פעם בשבועיים"], ["month", "פעם בחודש"], ["other", "אחר"], ["off", "בלי"]];
  if (general) options.unshift(["general", `כמו לכולם (${rhythmText(general)})`]);
  const chosen = open ? "other" : now;
  return <div className="stack-sm">
    <Choices legend={legend[kind]} value={chosen} options={options} change={(c) => {
      setOpen(c === "other");
      if (c !== "other") set(c === "general" ? null : c === "off" ? { unit: "off" } : presets[c]);
    }} />
    {chosen === "other" && <Every key={JSON.stringify(own)} kind={kind} value={own?.unit === "off" ? undefined : own} set={(r) => { setOpen(false); set(r); }} />}
    {last && <p className="meta">{last.last ? `מדידה אחרונה ב־${dateText(last.last)}` : "עוד לא נמדד"} · {last.due ? "הגיע הזמן למדידה" : `הבאה ב־${dateText(last.dueOn)}`}</p>}
    {byPlan && <p className="meta">כרגע נשמרת התדירות שנקבעה לכל מסלול במחירון. בחירה כאן תחליף אותה לכולם.</p>}
  </div>;
}

function Every({ kind, value, set }: { kind: MeasureKind; value?: Rhythm; set: (r: Rhythm) => void }) {
  const [every, setEvery] = useState(String(value?.every ?? 3));
  const [unit, setUnit] = useState<keyof typeof units>(value && value.unit !== "off" ? value.unit : "week");
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  return <form className="stack-sm" noValidate onSubmit={(e) => {
    e.preventDefault();
    const n = Number(every);
    if (!Number.isInteger(n) || n < 1 || n > unitLimit[unit]) return guideTo(input.current!, `מספר בין 1 ל־${unitLimit[unit]}`);
    set({ every: n, unit });
  }}>
    <div className="set-pair">
      <div className="field"><label className="set-label" htmlFor={id}>כל</label><input id={id} ref={input} className="input" type="number" inputMode="numeric" min={1} max={unitLimit[unit]} required value={every} onChange={(e) => setEvery(e.target.value)} aria-label={`${legend[kind]}: כל כמה`} /></div>
      <div className="field"><label className="set-label" htmlFor={id + "u"}>יחידה</label><select id={id + "u"} className="select" value={unit} onChange={(e) => setUnit(e.target.value as typeof unit)} aria-label={`${legend[kind]}: יחידה`}>{Object.entries(units).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
    </div>
    <button className="btn btn--quiet btn--sm" style={{ justifySelf: "start" }}>שמירה</button>
  </form>;
}
