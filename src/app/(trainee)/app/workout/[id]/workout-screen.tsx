"use client";
import { attempt } from "@/lib/attempt";
import {Notice} from "@/components/collection/notice";
import type {CollectionNotice} from "@/server/collection";
import Link from "next/link";
import { formatShortDate, workoutTime } from "@/lib/dates";
import * as Dialog from "@radix-ui/react-dialog";
import { useRouter } from "next/navigation";
import { useRestTimer } from "./use-rest-timer";
import { useEffect, useMemo, useState, useRef, type ReactNode } from "react";
import { useWorkoutSync, type SyncState } from "./use-workout-sync";
import type { ExerciseNote, LoadedWorkout, WorkoutItem, WorkoutSet, WorkoutChoices } from "@/lib/workout/load";
import { Icon } from "@/components/ui/icons";
import { Ring, Sunrise } from "@/components/ui/brand";
import { ExerciseDemo } from "@/components/exercise-demo";
import { EffortHelp } from "@/components/effort";
import { effortOf, effortText } from "@/lib/workout/effort";
import { NoteForm, NotesSent } from "./exercise-note";
import { choices, reportPain, summary } from "./actions";
import type { WorkoutSummary } from "@/server/workout-summary";
import { isHeaviest } from "@/lib/workout/compare";
import { weekText } from "@/lib/week-progress";
import { WeekSun } from "@/components/ui/week-sun";
import { sendMessage } from "@/components/chat/actions";
import { guideTo } from "@/components/required-guide";
import { unusualWeight } from "@/lib/workout/weight";
import { amount, doneText, sharedNote, summarize, target, timed, unit } from "@/lib/workout/measure";

const groupLabel = { superset: "סופר-סט · מבצעים ברצף", triset: "שלושה ברצף · מנוחה אחרי השלישי", drop_set: "דרופ-סט · מורידים משקל בין סבבים", giant_set: "ג׳ייאנט-סט · רצף תרגילים" } as const;

type Doubt = { weight: number; before: number; complete: boolean };
const setKey = (it: WorkoutItem, s: WorkoutSet) => `${it.id}-${s.ordinal}`;
/** What a set is written down as when nothing was typed: the last time, or what is in the program. */
function usual(it: WorkoutItem, s: WorkoutSet) {
  const before = it.previous?.sets.find((p) => p.ordinal === s.ordinal);
  return timed(s) ? { seconds: s.seconds ?? before?.seconds ?? s.prescribedSeconds } : { reps: s.reps ?? before?.reps ?? s.prescribedReps };
}
/** How hard the sets should be, said once above them. Sets that differ are explained one by one, beside each. */
function effortLine(it: WorkoutItem) {
  const effort = effortOf(it.sets);
  return effort && <EffortHelp values={effort.values}><button type="button" className="wk-effort"><span><b><bdi dir="ltr" className="num">{effort.label}</bdi></b> · {effort.same ? effortText(effort.values[0], it.sets.every(timed)) : "המאמץ שונה בין הסטים, וכתוב ליד כל סט"}</span>
    <i aria-hidden="true">?</i><span className="sr-only">, הסבר על RPE</span></button></EffortHelp>;
}
const weights = (sets: { weightKg: number | null }[]) => sets.map((s) => s.weightKg ?? 0);

/** `offline`: opened from the device without a connection (src/app/offline), with what to say about it. */
export function WorkoutScreen({ initial, saved = null, healthNotice, chatNotice = null, relationshipId = "", account = "", until = 0, offline }: {
  initial: LoadedWorkout; /** Of a workout that was finished before this page opened. */ saved?: WorkoutSummary | null; healthNotice: CollectionNotice | null; chatNotice?: CollectionNotice | null; relationshipId?: string; account?: string; until?: number; offline?: ReactNode;
}) {
  const router = useRouter();
  const { items, state, sync, pending, problem, conflict, enqueue, retry, resolve, locked, structural, generation } = useWorkoutSync(initial, offline ? null : { account, until, healthNotice });
  const [invalid, setInvalid] = useState<string | null>(null);
  // A weight that looks like a slip is asked about, beside its set. It waits there and nothing else stops.
  const [doubts, setDoubts] = useState<Record<string, Doubt>>({});
  const settle = (key: string) => setDoubts((d) => key in d ? Object.fromEntries(Object.entries(d).filter(([k]) => k !== key)) : d);
  // The mark is drawn only for a set that was written down now, on this screen, and only after it was kept.
  const [marked, setMarked] = useState<string | null>(null);
  const [pain, setPain] = useState(false);
  // Notes that were sent from this screen, and the exercise a note is being written about.
  const [sent, setSent] = useState<Record<string, ExerciseNote[]>>({});
  const [noting, setNoting] = useState<string | null>(null);
  const notes = (it: WorkoutItem) => [...it.notes ?? [], ...sent[it.id] ?? []];
  const wrote = (it: WorkoutItem) => (n: ExerciseNote) => { setSent((all) => ({ ...all, [it.id]: [...all[it.id] ?? [], n] })); setNoting(null); document.getElementById(`ask-${it.id}`)?.focus(); };
  const heaviest = (it: WorkoutItem, s: WorkoutSet) => s.completed && isHeaviest(s.weightKg, it.best) &&
    it.sets.find((x) => x.completed && x.weightKg === Math.max(...it.sets.map((y) => y.completed ? y.weightKg ?? 0 : 0))) === s;
  function confirmWeight(it: WorkoutItem, s: WorkoutSet, { weight, complete }: Doubt) {
    if (!enqueue({ type: "set", item_id: it.id, ordinal: s.ordinal, weight_kg: weight, ...(complete ? { completed: true, ...usual(it, s) } : {}) })) return;
    if (complete) { timer.arm(s.restSeconds); setMarked(setKey(it, s)); }
    settle(setKey(it, s));
    document.getElementById(`done-${setKey(it, s)}`)?.focus();
  }

  function toggleDone(it: WorkoutItem, s: WorkoutSet) {
    const completed = !s.completed, key = setKey(it, s), doubt = doubts[key];
    if (doubt && completed) {
      setDoubts({ ...doubts, [key]: { ...doubt, complete: true } });
      document.getElementById(`yes-${key}`)?.focus();
      return;
    }
    const weight_kg = s.weightEntered ? s.weightKg : s.weightKg ?? it.previous?.sets.find((p) => p.ordinal === s.ordinal)?.weightKg ?? null;
    if (enqueue({ type: "set", item_id: it.id, ordinal: s.ordinal, completed, ...(completed ? { weight_kg, ...usual(it, s) } : {}) })) {
      if (completed) timer.arm(s.restSeconds);
      setMarked(completed ? key : null);
    }
  }

  function commitValue(it: WorkoutItem, s: WorkoutSet, field: "weight_kg" | "reps" | "seconds", input: HTMLInputElement) {
    const raw = input.value.trim().replace(",", ".");
    const n = raw === "" ? null : Number(raw);
    const current = field === "weight_kg" ? s.weightKg : field === "seconds" ? s.seconds ?? null : s.reps;
    if ((n !== null && (!/^\d+(?:\.\d+)?$/.test(raw) || !Number.isFinite(n) ||
        (field === "weight_kg" ? n > 2000 : !Number.isInteger(n) || n > (field === "reps" ? 1000 : 7200)))) ||
        (field !== "weight_kg" && s.completed && n === null)) {
      input.value = String(current ?? "");
      setInvalid(field === "weight_kg" ? "המשקל לא נשמר. יש להזין מספר בין 0 ל־2,000." : field === "seconds" ?
        "מספר השניות לא נשמר. יש להזין מספר שלם בין 0 ל־7,200. בסט שבוצע נדרש מספר שניות." :
        "מספר החזרות לא נשמר. יש להזין מספר שלם בין 0 ל־1,000. בסט שבוצע נדרש מספר חזרות.");
      return;
    }
    setInvalid(null);
    input.value = String(n ?? "");
    if (field === "weight_kg") {
      const today = weights(it.sets.filter((x) => x.ordinal !== s.ordinal)), before = weights(it.previous?.sets ?? []);
      if (n !== null && n !== current && unusualWeight(n, before, today)) {
        setDoubts((d) => ({ ...d, [setKey(it, s)]: { weight: n, before: Math.max(0, ...before), complete: false } }));
        return;
      }
      settle(setKey(it, s));
    }
    if (n !== current) enqueue({ type: "set", item_id: it.id, ordinal: s.ordinal, [field]: n });
  }

  const allSets = items.flatMap((i) => i.sets.map((s) => ({ i, s })));
  const required = allSets.filter(x => x.i.kind === "prescribed");
  const doneCount = allSets.filter((x) => x.s.completed).length;
  const current = allSets.find((x) => !x.s.completed);
  const groups = useMemo(() => {
    const m = new Map<number, WorkoutItem[]>();
    for (const it of items) m.set(it.groupOrder, [...(m.get(it.groupOrder) ?? []), it]);
    return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v);
  }, [items]);

  const finished = state !== "active";
  const timer = useRestTimer(initial.sessionId,initial.items[0]?.sets[0]?.restSeconds ?? 60,finished);

  if (finished && sync === "saved") return <Finished saved={saved} fresh={initial.state === "active"} pain={pain} relationshipId={relationshipId} notice={chatNotice} workout={{ ...initial, items: items.map((it) => ({ ...it, notes: notes(it) })) }} state={state} done={doneCount} total={allSets.length} onHome={() => router.push("/app")} />;

  return (
    <div className="wk">
      <div className="wk-top">
        <div className="wk-top__inner">
          <a className="btn btn--quiet btn--sm" href="/app" aria-label="חזרה לדף הבית"><Icon name="back" />חזרה</a>
          <div className="wk-top__progress">
            <div className="spread" style={{ fontSize: 14, fontWeight: 600 }}>
              <h1 className="wk-title">{initial.title}</h1>
              <span className="num" aria-live="polite"><bdi>{doneCount}/{allSets.length}</bdi> סטים</span>
            </div>
            <div className="bar" role="progressbar" aria-label="התקדמות באימון" aria-valuemin={0} aria-valuemax={allSets.length} aria-valuenow={doneCount}><span style={{ width: `${allSets.length ? (doneCount / allSets.length) * 100 : 0}%` }} /></div>
          </div>
          <SyncBadge sync={sync} pending={pending} />
        </div>
      </div>

      <div className="wk-layout">
      <div className="wk-body">
        {offline}
        {sync === "offline" && !offline && <p className="banner banner--warn" role="status"><Icon name="cloudOff" />אין חיבור. האימון נשמר במכשיר ויסונכרן כשהחיבור יחזור.</p>}
        {invalid && <p className="banner banner--urgent" role="alert">{invalid}</p>}
        {structural && pending > 0 && <p className="banner banner--info" role="status">עריכת האימון תתאפשר אחרי אישור השינוי בשרת.</p>}
        {problem && <div className="banner banner--urgent" role="alert">
          <Icon name="alert" />
          <div className="stack-sm">
            <p>{{
              storage: "השינוי לא נשמר במכשיר. יש לבדוק מקום פנוי והרשאות אחסון ולנסות שוב לפני היציאה.",
              unreadable: "לא ניתן לקרוא את השינויים שבמכשיר. יש לבדוק הרשאות אחסון. המידע לא נמחק.",
              delivery: "לא ניתן לאשר את השמירה. השינויים עדיין ממתינים במכשיר.",
              rejected: "השרת לא קיבל את השינוי. אפשר לנסות שוב או לוותר על השינויים הממתינים במכשיר.",
            }[problem]}</p>
            <button className="btn btn--sm btn--quiet" onClick={retry}>לנסות שוב</button>
            {problem === "rejected" && <button className="btn btn--sm btn--quiet" onClick={() => resolve(false)}>לוותר על השינויים הממתינים ולטעון מהשרת</button>}
          </div>
        </div>}
        {conflict && (
          <div className="banner banner--info" role="alert">
            <Icon name="info" />
            <div className="stack-sm">
              <p>האימון עודכן בינתיים ממקום אחר. במכשיר ממתינים {pending} שינויים. {conflict.state === "active" ? "שמירת השינויים שלך תעדכן את השדות שערכת בגרסה שבשרת." : "האימון כבר הסתיים ואי אפשר לשנות אותו."}</p>
              <details><summary>מה נשמר בשרת?</summary>
                {conflict.items.map(it => <div key={it.id}>
                  <b>{it.name}</b>
                  {it.sets.map(set => <p key={set.ordinal}>סט {set.ordinal} · {set.completed ? "בוצע" : "לא בוצע"} · {set.weightKg ?? "—"} ק״ג · {doneText(set) ?? "לא נרשם"}</p>)}
                </div>)}
              </details>
              <div className="row">
                {conflict.state === "active" && <button className="btn btn--sm btn--primary" onClick={() => resolve(true)}>לשמור את השינויים שלי</button>}
                <button className="btn btn--sm btn--quiet" onClick={() => resolve(false)}>להציג את הגרסה השמורה ולוותר על השינויים שבמכשיר</button>
              </div>
            </div>
          </div>
        )}

        {groups.map((g) => (
          <section key={generation + "-" + g[0].groupOrder} className={`wk-group ${g.length > 1 || g[0].groupType !== "regular" ? "wk-group--linked" : ""}`} aria-label={g[0].groupType !== "regular" ? groupLabel[g[0].groupType as keyof typeof groupLabel] : undefined}>
            {g[0].groupType !== "regular" && <p className="chip chip--progress wk-group__label"><Icon name="link" size={15} />{groupLabel[g[0].groupType as keyof typeof groupLabel]}</p>}
            {g.map((it) => (
              <article key={it.id} className="wk-ex" aria-labelledby={`ex-${it.id}`}>
                <div className="spread" style={{ alignItems: "start" }}>
                  <div>
                    <h2 id={`ex-${it.id}`} className="wk-ex__name">{it.name}{it.kind === "bonus" && <span className="chip chip--schedule" style={{ marginInlineStart: 8 }}>בונוס</span>}</h2>
                    {it.coaching?.name_en&&<p className="meta"><bdi lang="en">{it.coaching.name_en}</bdi></p>}
                    <p className="meta">{it.previous ? <>בפעם הקודמת: <span className="num">{summarize(it.previous.sets)}</span></> : "אין עדיין ביצוע קודם לתרגיל הזה"}</p>
                  </div>
                </div>
                {(it.instructions||it.coaching||it.demo)&&<details className={it.demo?"wk-how wk-how--demo":"wk-how"}><summary>{it.demo&&<ExerciseDemo slug={it.demo} name=""/>}<span>ביצוע ודגשים</span></summary>
                  {it.demo&&<ExerciseDemo slug={it.demo} name={it.name}/>}
                  <p>{[it.coaching?.category,it.coaching?.muscles].filter(Boolean).join(" · ")}</p>
                  {it.instructions&&<p>{it.instructions}</p>}
                  {it.coaching?.key_points&&<p><b>דגשים</b> · {it.coaching.key_points}</p>}
                  {it.coaching?.common_mistakes&&<p><b>טעויות נפוצות</b> · {it.coaching.common_mistakes}</p>}
                </details>}
                {sharedNote(it.sets) && <p className="wk-from"><Icon name="chat" size={16} /><span><b>מאור:</b> {sharedNote(it.sets)}</span></p>}
                {effortLine(it)}
                <div className="wk-setlabels" aria-hidden="true"><span>סט</span><span>ק״ג</span><span>{it.sets.length ? unit(it.sets[0]) : "חזרות"}</span><span>ביצוע</span></div>
                {it.sets.map((s) => {
                  const isCurrent = current?.i.id === it.id && current.s.ordinal === s.ordinal;
                  const prev = it.previous?.sets.find((p) => p.ordinal === s.ordinal);
                  const key = setKey(it, s), doubt = doubts[key];
                  return (
                    <div key={s.ordinal} className={`wk-set ${s.completed ? "is-done" : ""} ${isCurrent ? "is-current" : ""}`}>
                      <span className="wk-set__n num">{s.ordinal}</span>
                      <label className="sr-only" htmlFor={`kg-${it.id}-${s.ordinal}`}>משקל בקילוגרם, סט {s.ordinal}</label>
                      <input disabled={locked} key={`kg-${s.weightKg}`} id={`kg-${it.id}-${s.ordinal}`} className="wk-input num" inputMode="decimal" enterKeyHint="next" defaultValue={s.weightKg ?? ""} placeholder={!s.weightEntered && prev?.weightKg != null ? String(prev.weightKg) : "—"}
                        onBlur={(e) => commitValue(it, s, "weight_kg", e.currentTarget)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
                      <label className="sr-only" htmlFor={`rp-${it.id}-${s.ordinal}`}>{unit(s)}, סט {s.ordinal} (מתוכנן {target(s)})</label>
                      <input disabled={locked} key={`rp-${amount(s)}`} id={`rp-${it.id}-${s.ordinal}`} className="wk-input num" inputMode="numeric" enterKeyHint="done" dir="ltr" defaultValue={amount(s) ?? ""} placeholder={String((timed(s) ? prev?.seconds : prev?.reps) ?? target(s))}
                        onBlur={(e) => commitValue(it, s, timed(s) ? "seconds" : "reps", e.currentTarget)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
                      <button id={`done-${key}`} disabled={locked} className={`wk-done ${marked === key ? "is-new" : ""}`} aria-pressed={s.completed} onClick={() => toggleDone(it, s)}>
                        <Icon name="check" size={18} /><span>{s.completed ? "בוצע" : "בוצע?"}</span>
                        <span className="sr-only">{`סט ${s.ordinal}${s.completed ? " — לחיצה מבטלת" : ""}`}</span>
                      </button>
                      {doubt && <div className="wk-ask" role="alert">
                        <p><b><bdi className="num">{doubt.weight}</bdi> ק״ג?</b> {doubt.before > 0 ? <>באימון הקודם המשקל הגבוה ביותר היה <bdi className="num">{doubt.before}</bdi> ק״ג.</> : "זה משקל גבוה במיוחד."}</p>
                        <div className="row">
                          <button id={`yes-${key}`} className="btn btn--sm btn--primary" disabled={locked} onClick={() => confirmWeight(it, s, doubt)}>נכון, לשמור</button>
                          <button className="btn btn--sm btn--quiet" onClick={() => { const input = document.getElementById(`kg-${key}`) as HTMLInputElement | null; input?.focus(); input?.select(); }}>לתקן</button>
                        </div>
                      </div>}
                      {heaviest(it, s) && <p className="wk-best"><Sunrise />הכי כבד שלך בתרגיל הזה</p>}
                      {prev && <p className="wk-set__hint meta">באימון הקודם · {prev.weightKg === null ? "ללא משקל מתועד" : `${prev.weightKg} ק״ג`} · {doneText(prev) ?? "לא נרשם"}. בתוכנית · <bdi className="num">{target(s)}</bdi> {unit(s)}</p>}
                      {!prev && !s.completed && s.prescribedRepsMax != null && <p className="wk-set__hint meta">בתוכנית · <bdi className="num">{target(s)}</bdi> {unit(s)}</p>}
                      {((s.rpe && !effortOf(it.sets)?.same) || s.rir !== null || (s.notes && !sharedNote(it.sets))) && <p className="wk-set__hint meta">{[s.rpe && !effortOf(it.sets)?.same ? `RPE ${s.rpe}, ${effortText(s.rpe, timed(s))}` : null, s.rir !== null ? `RIR ${s.rir}` : null, sharedNote(it.sets) ? null : s.notes].filter(Boolean).join(" · ")}</p>}
                    </div>
                  );
                })}
                <div className="row" style={{ marginTop: 10 }}>
                  {it.video && <a className="btn btn--sm btn--quiet" href={it.video.url} target="_blank" rel="noopener noreferrer"><Icon name="video" />סרטון הדגמה</a>}
                  {!locked && it.hasAlternatives && !it.sets.some(s => s.completed || s.weightEntered || amount(s) !== null) &&
                    <SwapDialog sessionId={initial.sessionId} item={it} onSwap={exerciseId => enqueue({ type: "swap", item_id: it.id, exercise_id: exerciseId })} />}
                  {initial.bonuses.items.length>0 && it.kind!=="bonus" && <a href="#bonus-t" className="btn btn--sm btn--quiet">תרגילי בונוס</a>}
                  {!offline && <button type="button" id={`ask-${it.id}`} className="btn btn--sm btn--quiet" aria-expanded={noting === it.id} onClick={() => setNoting(noting === it.id ? null : it.id)}><Icon name="chat" />הערה לאור<span className="sr-only"> על {it.name}</span></button>}
                </div>
                <NotesSent notes={notes(it)} />
                {noting === it.id && <NoteForm key={it.id} sessionId={initial.sessionId} itemId={it.id} name={it.name} notice={chatNotice} onSent={wrote(it)} onClose={() => setNoting(null)} />}
              </article>
            ))}
          </section>
        ))}

        {initial.bonuses.items.length > 0 && (
          <section className="panel" aria-labelledby="bonus-t">
            <h2 id="bonus-t" tabIndex={-1} style={{scrollMarginTop:200,fontSize:18}}>בונוס מאור לזמן פנוי</h2>
            <p className="meta" style={{ marginBottom: 10 }}>אפשר להוסיף אם נשאר כוח וזמן. לא חובה.</p>
            <ExerciseChoices sessionId={initial.sessionId} itemId={null} first={initial.bonuses}
              disabled={id=>locked || items.some(it=>it.kind==="bonus" && it.exerciseId===id)}
              select={exercise_id=>enqueue({type:"bonus",item_id:crypto.randomUUID(),exercise_id})}/>
          </section>
        )}

      </div>

      <aside className="wk-side" aria-label="סיכום האימון">
        <div className="wk-side__card">
          <Ring value={doneCount} max={Math.max(1, allSets.length)} size={88} stroke={8} tone="ink" label={<b className="num" style={{ fontSize: 20 }}><bdi>{doneCount}/{allSets.length}</bdi></b>} />
          <div className="stack-sm">
            <p className="wk-side__k">{current ? "עכשיו" : "כל הסטים סומנו"}</p>
            {current && <p className="wk-side__v">{current.i.name} · סט <bdi className="num">{current.s.ordinal}</bdi> · <bdi className="num">{target(current.s)}</bdi> {unit(current.s)}</p>}
          </div>
        </div>
      <div className="wk-timer" role="region" aria-label="טיימר מנוחה">
        <span className="wk-timer__time num" role="timer"><bdi>{fmt(timer.left)}</bdi></span>
        <span className="wk-timer__label" aria-live="polite">{timer.left === 0 && timer.wasRunning ? "המנוחה הסתיימה" : <>מנוחה<span className="wk-timer__dot"> · </span><span className="wk-timer__plan">מתוכנן <bdi className="num">{fmt(timer.planned)}</bdi></span></>}</span>
        <button className="btn btn--sm btn--accent" disabled={!timer.planned} onClick={timer.toggle} aria-pressed={timer.running}><Icon name={timer.running ? "pause" : "play"} />{timer.running ? "עצירה" : "הפעלה"}</button>
        <button className="iconbtn wk-timer__reset" onClick={timer.reset} aria-label="איפוס טיימר"><Icon name="reset" /></button>
      </div>
        <div className="wk-end">
          <FinishDialog disabled={locked} open={() => {
            const waiting = Object.keys(doubts)[0];
            if (waiting) guideTo(document.getElementById(`yes-${waiting}`), "קודם צריך לאשר או לתקן את המשקל");
            return !waiting;
          }} done={required.filter(x => x.s.completed).length} total={required.length} onFinish={(outcome) => enqueue({ type: "finish", outcome })} />
          <PainDialog onSent={() => setPain(true)} notice={healthNotice} calendarWorkoutId={initial.calendarWorkoutId} />
          <p className="meta" style={{ textAlign: "center" }}>אפשר לעצור באמצע. אימון חלקי נשמר ונספר כחלקי.</p>
        </div>
      </aside>
      </div>
    </div>
  );
}

const fmt = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;

function SyncBadge({ sync, pending }: { sync: SyncState; pending: number }) {
  const map = {
    loading: ["status-line status-line--pending", "cloud", "בודקים שינויים במכשיר…"],
    saved: ["status-line status-line--ok", "cloud", "נשמר בשרת"],
    pending: ["status-line status-line--pending", "cloud", "נשמר במכשיר · נשלח לשרת…"],
    offline: ["status-line status-line--pending", "cloudOff", `נשמר במכשיר בלבד · ${pending} ממתינים לחיבור`],
    error: ["status-line status-line--error", "alert", "לא נשמר"],
    conflict: ["status-line status-line--pending", "info", "נדרשת בחירה"],
  } as const;
  const [cls, icon, text] = map[sync];
  return <span className={cls} role="status" aria-live="polite"><Icon name={icon} size={16} />{text}</span>;
}

function ExerciseChoices({sessionId,itemId,first,disabled,select}:{
  sessionId:string;itemId:string|null;first?:WorkoutChoices;disabled?:(id:string)=>boolean;select:(id:string)=>void
}) {
  const [page,setPage]=useState(1);
  const [current,setCurrent]=useState<WorkoutChoices|null>(first ?? null);
  const [error,setError]=useState(false);
  const [retry,setRetry]=useState(0);
  const [selection,setSelection]=useState(0);
  useEffect(()=>{
    if(first && !selection) return;
    let active=true;
    choices(sessionId,itemId,page).then(result=>{ if(active) setCurrent(result); })
      .catch(()=>{ if(active) setError(true); });
    return ()=>{active=false;};
  },[first,selection,sessionId,itemId,page,retry]);
  const move=(n:number)=>{
    setPage(n);
    setCurrent(null);
    setError(false);
    setSelection(v=>v+1);
  };
  const label=itemId?"חלופות":"בונוסים";
  return <div className="stack-sm">
    {error ? <div role="alert">לא הצלחנו לטעון את התרגילים.
      <button className="btn btn--quiet" onClick={()=>{setError(false);setRetry(n=>n+1);}}>ניסיון נוסף</button>
    </div> : !current ? <p role="status">בטעינה…</p> : <>
      {current.items.length===0 && <p role="status">אין תרגילים זמינים בעמוד הזה.</p>}
      <div className={itemId?"stack-sm":"row"}>{current.items.map(row=>
        <button key={row.id} className={itemId?"btn btn--quiet btn--block":"btn btn--sm btn--quiet"}
          disabled={disabled?.(row.id)} onClick={()=>select(row.id)}>{!itemId&&<Icon name="plus"/>}{row.name}</button>)}</div>
    </>}
    {(page>1 || current?.more) && <nav className="row" aria-label={label}>
      <button className="btn btn--quiet btn--sm" disabled={page<=1} onClick={()=>move(page-1)}>הקודם</button>
      <span role="status">עמוד {page}</span>
      <button className="btn btn--quiet btn--sm" disabled={!current?.more} onClick={()=>move(page+1)}>הבא</button>
    </nav>}
  </div>;
}

function SwapDialog({ sessionId, item, onSwap }: { sessionId:string; item: WorkoutItem; onSwap: (exerciseId: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild><button className="btn btn--sm btn--quiet"><Icon name="swap" />תרגיל חלופי</button></Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog" dir="rtl">
          <Dialog.Title>החלפת {item.name}</Dialog.Title>
          <Dialog.Description className="muted">חלופות שאור הגדירה לתרגיל הזה. אפשר להחליף לפני הזנת נתונים לתרגיל.</Dialog.Description>
          <div style={{marginTop:16}}>
            <ExerciseChoices sessionId={sessionId} itemId={item.id} select={id=>{onSwap(id);setOpen(false);}}/>
          </div>
          <div className="dialog-actions"><Dialog.Close asChild><button className="btn btn--ghost">ביטול</button></Dialog.Close></div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function FinishDialog({ disabled, open, done, total, onFinish }: { disabled: boolean; open: () => boolean; done: number; total: number; onFinish: (o: "completed" | "partial") => boolean }) {
  const all = done === total && total > 0;
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild><button disabled={disabled} className="btn btn--primary btn--block" onClick={(e) => { if (!open()) e.preventDefault(); }}>סיום אימון</button></Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog" dir="rtl">
          <Dialog.Title>{all ? "לסיים את האימון?" : "לסיים חלקית?"}</Dialog.Title>
          <Dialog.Description className="muted">
            {all ? <>כל <bdi className="num">{total}</bdi> הסטים בתוכנית סומנו. סטים של בונוס הם לבחירה. אור תראה שהאימון הושלם.</> : <>סומנו <bdi className="num">{done}</bdi> מתוך <bdi className="num">{total}</bdi> סטים. הסטים שלא סומנו יישמרו כ״לא בוצעו״ והאימון ייספר כחלקי. אחרי הסיום אי אפשר לפתוח אותו שוב.</>}
          </Dialog.Description>
          <div className="dialog-actions">
            <Dialog.Close asChild><button className="btn btn--primary" onClick={() => onFinish(all ? "completed" : "partial")}>{all ? "סיום ושמירה" : "סיום חלקי ושמירה"}</button></Dialog.Close>
            <Dialog.Close asChild><button className="btn btn--quiet">להמשיך באימון</button></Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function PainDialog({ calendarWorkoutId,notice,onSent }: { onSent: () => void; notice:CollectionNotice|null;calendarWorkoutId: string }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  // One id per text: sending the same report again never doubles it, and another report is a new one.
  const report = useRef<{ id: string; notes: string } | null>(null);
  return (
    <Dialog.Root onOpenChange={(o) => { if (o && state !== "sending") { if (state === "sent") report.current = null; setState("idle"); } }}>
      <Dialog.Trigger asChild><button className="btn btn--danger btn--block"><Icon name="alert" />דיווח על כאב או אי-נוחות</button></Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog" dir="rtl">
          <Dialog.Title>דיווח לאור על כאב</Dialog.Title>
          <Dialog.Description className="muted">אם יש כאב חד או חשד לפציעה, יש לעצור את התרגיל. במצב חירום יש לפנות לעזרה רפואית. הדיווח נשלח לאור מיד.</Dialog.Description>
          {state === "sent" ? (
            <p className="banner banner--ok" role="status" style={{ marginTop: 16 }}><Icon name="check" />הדיווח התקבל אצל אור.</p>
          ) : (
            <Notice notice={notice}>
            <form className="stack" style={{ marginTop: 16 }} onSubmit={async (e) => {
              e.preventDefault(); setState("sending");
              const notes = String(new FormData(e.currentTarget).get("notes") ?? "");
              if (report.current?.notes !== notes) report.current = { id: crypto.randomUUID(), notes };
              const { id } = report.current;
              const r = await attempt(() => reportPain(calendarWorkoutId, notes, id));
              setState(r.ok ? "sent" : "error");
              if (r.ok) onSent();
            }}>
              <div className="field"><label htmlFor="pain-notes">מה מרגישים ואיפה?</label><textarea id="pain-notes" name="notes" className="textarea" required maxLength={2000} /></div>
              {state === "error" && <p className="error" role="alert" style={{ color: "var(--urgent)", fontWeight: 600 }}>הדיווח לא נשלח. אפשר לנסות שוב; אם אין חיבור, כדאי לכתוב לאור כשהחיבור יחזור.</p>}
              <div className="dialog-actions"><button className="btn btn--primary" disabled={state === "sending"}>{state === "sending" ? "שולח…" : "שליחת הדיווח"}</button><Dialog.Close asChild><button type="button" className="btn btn--quiet">ביטול</button></Dialog.Close></div>
            </form>
            </Notice>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** A finished workout is not opened again. What was written wrong reaches Or as a message, with the workout's name and date. */
function CorrectionDialog({ workout, relationshipId, notice }: { workout: LoadedWorkout; relationshipId: string; notice: CollectionNotice | null }) {
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  // One id per text: sending the same note again never doubles it.
  const note = useRef<{ id: string; text: string } | null>(null);
  return (
    <Dialog.Root onOpenChange={(open) => { if (open && state === "sent") setState("idle"); }}>
      <Dialog.Trigger asChild><button className="btn btn--quiet">משהו לא נרשם נכון?</button></Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog" dir="rtl">
          <Dialog.Title>תיקון באימון שהסתיים</Dialog.Title>
          <Dialog.Description className="muted">הרישום של האימון נשאר כמו שנשמר. מה שנכתב כאן נשלח לאור בהודעות, עם שם האימון והתאריך.</Dialog.Description>
          {state === "sent" ? <>
            <p className="banner banner--ok" role="status" style={{ marginTop: 16 }}><Icon name="check" />התיקון נשלח לאור. הוא מופיע גם בהודעות.</p>
            <div className="dialog-actions"><Dialog.Close asChild><button className="btn btn--primary">סגירה</button></Dialog.Close></div>
          </> : (
            <Notice notice={notice}>
            <form className="stack" style={{ marginTop: 16 }} onSubmit={async (e) => {
              e.preventDefault(); setError(""); setState("sending");
              if (note.current?.text !== text) note.current = { id: crypto.randomUUID(), text };
              const { id } = note.current;
              const r = await attempt(() => sendMessage(relationshipId, id, `תיקון לאימון ״${workout.title}״ מ-${formatShortDate(workout.scheduledAt)}: ${text.trim()}`));
              if (r.ok) { setText(""); note.current = null; setState("sent"); } else { setError(r.message); setState("idle"); }
            }}>
              <div className="field"><label htmlFor="fix-note">מה צריך לתקן?</label><textarea id="fix-note" className="textarea" required maxLength={2000} readOnly={state === "sending"}
                placeholder="למשל: בסקוואט, סט 2, הרמתי 40 ק״ג ולא 400" value={text} onChange={(e) => setText(e.target.value)} /></div>
              {error && <p className="banner banner--urgent" role="alert">{error}</p>}
              <div className="dialog-actions"><button className="btn btn--primary" disabled={state === "sending"}>{state === "sending" ? "שולחים…" : "שליחה לאור"}</button><Dialog.Close asChild><button type="button" className="btn btn--quiet">ביטול</button></Dialog.Close></div>
            </form>
            </Notice>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** `fresh`: it ended on this screen a moment ago. The server has saved it before this appears (see `sync` above). */
function Finished({ relationshipId, notice, workout, state, done, total, onHome, saved, fresh, pain }: { relationshipId: string; notice: CollectionNotice | null; workout: LoadedWorkout; state: string; done: number; total: number; onHome: () => void; saved: WorkoutSummary | null; fresh: boolean; pain: boolean }) {
  const [sum, setSum] = useState(saved), [waiting, setWaiting] = useState(fresh && !saved);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!fresh) return;
    title.current?.focus({ preventScroll: true }); window.scrollTo(0, 0);
    let here = true;
    // The record below is complete without it, so nothing is said when it does not arrive.
    summary(workout.calendarWorkoutId).then((s) => { if (here) setSum(s); }).catch(() => {}).finally(() => { if (here) setWaiting(false); });
    return () => { here = false; };
  }, [fresh, workout.calendarWorkoutId]);
  const [sent, setSent] = useState<Record<string, ExerciseNote[]>>({}), [noting, setNoting] = useState<string | null>(null);
  const quiet = pain || !!sum?.pain, words = sum?.week && weekText(sum.week.now, "now");
  return (
    <div className="wk-fin">
      <div role="status">
        <h1 ref={title} tabIndex={-1} className="display">{state === "completed" ? "האימון נשמר כמושלם" : "האימון נשמר כחלקי"}</h1>
        <p><b>{workout.title}</b></p>
        <p className="muted"><bdi>{formatShortDate(workout.scheduledAt)} · {workoutTime(workout.scheduledAt)}</bdi></p>
        <p className="muted">סומנו <bdi className="num">{done}</bdi> מתוך <bdi className="num">{total}</bdi> סטים. {quiet ? "" : state === "completed" ? "אור תראה את הסיכום." : "גם אימון חלקי נחשב. אור תראה מה בוצע."}</p>
      </div>
      {quiet ? <section className="panel" aria-label="אחרי דיווח על כאב">
        <p><b>הדיווח על הכאב נמצא אצל אור.</b></p>
        <p>אין צורך להשלים את האימון. במצב חירום יש לפנות לעזרה רפואית.</p>
        <Link className="btn btn--quiet" href="/app/messages">לכתוב לאור</Link>
      </section> : waiting ? <div className="wk-fin__wait" aria-hidden="true" /> : sum && <>
        {sum.week && words && <WeekSun progress={sum.week.now} from={fresh ? sum.week.before : undefined}><b>{words.title}</b>{words.note && <span className="muted">{words.note}</span>}</WeekSun>}
        {sum.sets > 0 && <ul className="wk-facts" aria-label="האימון במספרים">
          <li><b className="num">{sum.sets}</b> {sum.sets === 1 ? "סט" : "סטים"}</li>
          {sum.reps > 0 && <li><b className="num">{sum.reps}</b> חזרות</li>}
          {sum.minutes && <li><b className="num">{sum.minutes}</b> {sum.minutes === 1 ? "דקה" : "דקות"}</li>}
        </ul>}
        {sum.exercises.length > 0 && <section className="panel" aria-labelledby="cmp-t">
          <h2 id="cmp-t">לעומת הפעם הקודמת</h2>
          <ul className="wk-cmp">{sum.exercises.map((e) => <li key={e.id}><b>{e.name}</b><span>{e.text}</span>{e.best && <span className="wk-best"><Sunrise />{e.best}</span>}</li>)}</ul>
        </section>}
        {fresh && sum.next && <p>הבא בתור: <b>{sum.next}</b></p>}
      </>}
      <div className="wk-fin__acts">
        <button className="btn btn--primary" onClick={onHome}>חזרה לדף הבית</button>
        <Link className="btn btn--quiet" href="/app/program">לתוכנית</Link>
        <CorrectionDialog workout={workout} relationshipId={relationshipId} notice={notice} />
      </div>
      <details className="panel fold" open={!fresh}>
        <summary><h2 className="fold__t">כל מה שנרשם</h2></summary>
        <div className="fold__in">{workout.items.map(item => (
          <section className="wk-rec" key={item.id} aria-labelledby={item.id}>
            <h3 id={item.id}>{item.name}{item.kind === "bonus" ? " · בונוס" : ""}</h3>
            {item.instructions && <p className="meta">{item.instructions}</p>}
            <ul>
              {item.sets.map(set => (
                <li key={set.ordinal}>
                  <b>סט {set.ordinal} · {set.completed ? "בוצע" : "לא בוצע"}</b>
                  <div>תכנון · <bdi className="num">{target(set)}</bdi> {unit(set)}</div>
                  <div>תיעוד · {set.weightKg === null ? "ללא משקל מתועד" : `${set.weightKg} ק״ג`} · {doneText(set) ?? (timed(set) ? "ללא זמן מתועד" : "ללא חזרות מתועדות")}</div>
                </li>
              ))}
            </ul>
            <NotesSent notes={[...item.notes ?? [], ...sent[item.id] ?? []]} />
            {noting === item.id ? <NoteForm sessionId={workout.sessionId} itemId={item.id} name={item.name} notice={notice} onClose={() => setNoting(null)}
              onSent={(n) => { setSent((all) => ({ ...all, [item.id]: [...all[item.id] ?? [], n] })); setNoting(null); }} />
              : <button type="button" className="btn btn--sm btn--quiet wk-rec__ask" onClick={() => setNoting(item.id)}><Icon name="chat" />הערה לאור<span className="sr-only"> על {item.name}</span></button>}
          </section>
        ))}</div>
      </details>
    </div>
  );
}
