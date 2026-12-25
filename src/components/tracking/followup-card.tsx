"use client";
import { useEffect, useId, useRef, useState } from "react";
import { attempt } from "@/lib/attempt";
import { cadenceLabel, nextOccurrence } from "@/lib/cadence";
import { formatDate, formatTime, localDate } from "@/lib/dates";
import { guideTo } from "@/components/required-guide";
import { Choices, See, Switch, useAutosave } from "@/components/ui/choices";
import type { Followup } from "@/server/followup";
import { saveFollowup, sendFollowup } from "./actions";

const often = { weekly: "פעם בשבוע", fortnightly: "פעם בשבועיים", monthly: "פעם בחודש" } as const satisfies Record<keyof typeof cadenceLabel, string>;

/** The day of the next questionnaire. Today counts until its hour has passed. */
function nextDay(v: Followup) {
  const now = new Date(), today = localDate(now);
  const next = nextOccurrence(v.date, v.cadence, today);
  if (next !== today || formatTime(now) < v.hour) return next;
  return nextOccurrence(v.date, v.cadence, localDate(new Date(now.getTime() + 86_400_000)));
}

/** The follow-up questionnaire: for everyone (`rel` null), or for one trainee. */
export function FollowupCard({ rel = null, value: initial, premium = false, active = true, generalOn = false }: {
  rel?: string | null; value: Followup; premium?: boolean; active?: boolean; generalOn?: boolean;
}) {
  const { value: v, change, error } = useAutosave(initial, (next) => saveFollowup(rel, next));
  const day = nextDay(v);
  const on = v.mode === "own" || (v.mode === "general" && generalOn);
  const weekly = v.cadence === "weekly";
  return (
    <section className="panel set-card" id="followup" aria-labelledby="fu-t">
      <h2 id="fu-t">שאלון מעקב</h2>
      {rel
        ? <Choices legend="לפי איזה תזמון" value={v.mode} options={[["general", "כמו לכולם"], ["own", "תזמון אישי"], ["off", "בלי שאלון קבוע"]]} change={(mode) => change({ ...v, mode })} />
        : <Switch label="לשלוח שאלון קבוע לכולם" on={v.mode === "own"} change={(yes) => change({ ...v, mode: yes ? "own" : "off" })} />}
      {v.mode === "own" && <>
        <Choices legend="כל כמה זמן" value={v.cadence} change={(cadence) => change({ ...v, cadence })}
          options={(rel ? ["weekly", "fortnightly", "monthly"] as const : ["fortnightly", "monthly"] as const).map((k) => [k, often[k]] as const)} />
        <div className="set-pair">
          <Later key={"d" + day} label="השאלון הבא" type="date" value={day} min={localDate(new Date())} max="2100-12-31" save={(date) => change({ ...v, date })} />
          <Later key={"h" + v.hour} label="בשעה" type="time" value={v.hour} save={(hour) => change({ ...v, hour })} />
        </div>
      </>}
      <See title={rel ? "מה יקרה" : undefined}>
        {on ? <p>שאלון מעקב מחכה באפליקציה {often[v.cadence]}. הבא: {formatDate(day + "T12:00:00Z", { weekday: "long", day: "numeric", month: "long" })} בשעה <bdi className="num">{v.hour}</bdi>. יש 48 שעות למלא.{weekly && " פעם בחודש מגיע גם שאלון חודשי."}</p>
          : <p>לא מגיע שאלון קבוע.{!rel && " שאלון אישי שהגדרת בכרטיס של מישהו ממשיך כרגיל."}</p>}
      </See>
      {error}
      {rel && !active && <p className="meta">שאלונים נשלחים רק כשיש מסלול פעיל.</p>}
      {rel && active && v.mode === "own" && weekly && !premium && <p className="meta">שאלון שבועי שייך למסלול PREMIUM. כאן הוא נשלח כי בחרת בו.</p>}
      {!rel && on && <p className="meta">במסלול PREMIUM נשלחים תמיד שאלון שבועי ושאלון חודשי, באותו יום ובאותה שעה. אפשר לקבוע תזמון אחר בכרטיס של כל אחד.</p>}
      {rel && active && <><hr className="set-rule" /><SendNow rel={rel} /></>}
    </section>
  );
}

/** A date or an hour. It is saved when the typing stops, and only when it is a possible value. */
export function Later({ label, type, value, min, max, save }: { label: string; type: "date" | "time"; value: string; min?: string; max?: string; save: (value: string) => void }) {
  const [text, setText] = useState(value);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const settle = (left: boolean) => {
    clearTimeout(timer.current);
    const box = input.current;
    if (!box || box.value === value) return;
    if (box.validity.valid && box.value) return save(box.value);
    if (left) guideTo(box, !box.value ? type === "date" ? "צריך לבחור תאריך" : "צריך לבחור שעה" : "אפשר לבחור מהיום והלאה");
  };
  return <div className="field"><label className="set-label" htmlFor={id}>{label}</label>
    <input id={id} ref={input} className="input" type={type} required min={min} max={max} value={text}
      onChange={(e) => { setText(e.target.value); clearTimeout(timer.current); timer.current = setTimeout(() => settle(false), 1200); }} onBlur={() => settle(true)} /></div>;
}

function SendNow({ rel }: { rel: string }) {
  const [state, setState] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  return <div className="stack-sm">
    <button type="button" className="btn btn--quiet" style={{ justifySelf: "start" }} disabled={busy} onClick={async () => {
      setBusy(true);
      const r = await attempt(() => sendFollowup(rel));
      setBusy(false);
      setState(r.ok ? { ok: true, text: "השאלון נשלח. יש 48 שעות למלא אותו." } : { ok: false, text: r.message });
    }}>{busy ? "שולחת…" : "לשלוח שאלון עכשיו"}</button>
    {state && <p className={`banner ${state.ok ? "banner--ok" : "banner--warn"}`} role={state.ok ? "status" : "alert"}>{state.text}</p>}
  </div>;
}
