"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { sync as syncOperation, canonical } from "./actions";
import { WorkoutQueue, type QueuedOp, type SendResult, type WorkoutCommand } from "@/lib/workout/queue";
import type { LoadedWorkout, WorkoutItem, WorkoutSet } from "@/lib/workout/load";
import { Icon } from "@/components/ui/icons";
import { Ring } from "@/components/ui/brand";
import { reportPain } from "./actions";

type SyncState = "saved" | "pending" | "offline" | "error" | "conflict";
const groupLabel = { superset: "סופר-סט · מבצעים ברצף", drop_set: "דרופ-סט · מורידים משקל בין סבבים", giant_set: "ג׳ייאנט-סט · רצף תרגילים" } as const;

export function WorkoutScreen({ initial }: { initial: LoadedWorkout }) {
  const router = useRouter();
  const [items, setItems] = useState<WorkoutItem[]>(initial.items);
  const [state, setState] = useState(initial.state);
  const [sync, setSync] = useState<SyncState>("saved");
  const [pending, setPending] = useState(0);
  const [conflict, setConflict] = useState<{ ops: QueuedOp[]; revision: number } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const queueRef = useRef<WorkoutQueue | null>(null);

  const send = useCallback(async (op: QueuedOp): Promise<SendResult> => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return { kind: "offline" };
    try {
      const { data, error } = await syncOperation(op);
      if (error) {
        if (error.code === "PT409") return { kind: "conflict" };
        if (!error.code || error.message?.includes("Failed to fetch")) return { kind: "offline" };
        return { kind: "rejected", code: error.message ?? error.code };
      }
      return { kind: "accepted", receipt: data as never };
    } catch {
      return { kind: "offline" };
    }
  }, []);

  const flush = useCallback(async () => {
    const q = queueRef.current; if (!q) return;
    if (!q.pending) { setSync("saved"); return; }
    const r = await q.flush();
    setPending(q.pending);
    if (!r.stoppedBy) { setSync("saved"); setErrorMsg(null); if (r.accepted.some((x) => x.state !== "active")) setState(r.accepted.at(-1)!.state as LoadedWorkout["state"]); return; }
    if (r.stoppedBy.kind === "offline") setSync("offline");
    else if (r.stoppedBy.kind === "conflict") {
      const {session:s,sets} = await canonical(initial.sessionId);
      if(!s || !sets) { setSync("error"); return; }
      const differing = q.snapshot().filter((op) => {
        if (op.command.type !== "set") return true;
        const c = op.command; const canon = sets?.find((x) => x.item_id === c.item_id && x.ordinal === c.ordinal);
        if (!canon) return true;
        return (c.completed !== undefined && c.completed !== canon.completed) || (c.weight_kg !== undefined && Number(c.weight_kg) !== Number(canon.weight_kg)) || (c.reps !== undefined && c.reps !== canon.reps);
      });
      setConflict({ ops: differing, revision: Number(s?.revision ?? 0) });
      setSync("conflict");
    } else { setSync("error"); setErrorMsg(r.stoppedBy.kind === "rejected" ? r.stoppedBy.code : null); }
  }, [initial.sessionId]);

  useEffect(() => {
    const q = new WorkoutQueue(initial.sessionId, initial.revision, send);
    queueRef.current = q;
    setPending(q.pending);
    if (q.pending) { setSync(navigator.onLine ? "pending" : "offline"); void flush(); }
    const online = () => void flush();
    const offline = () => setSync((s) => (queueRef.current?.pending ? "offline" : s));
    window.addEventListener("online", online); window.addEventListener("offline", offline);
    return () => { window.removeEventListener("online", online); window.removeEventListener("offline", offline); };
  }, [initial.sessionId, initial.revision, send, flush]);

  function enqueue(command: WorkoutCommand) {
    const q = queueRef.current; if (!q) return false;
    try { q.enqueue(command); } catch { setSync("error"); setErrorMsg("storage"); return false; }
    setPending(q.pending); setSync(navigator.onLine ? "pending" : "offline");
    void flush();
    return true;
  }

  function updateSet(itemId: string, ordinal: number, patch: Partial<WorkoutSet>) {
    setItems((prev) => prev.map((it) => it.id !== itemId ? it : { ...it, sets: it.sets.map((s) => s.ordinal === ordinal ? { ...s, ...patch } : s) }));
  }

  function toggleDone(it: WorkoutItem, s: WorkoutSet) {
    const completed = !s.completed;
    const weight_kg = s.weightKg ?? it.previous?.sets.find((p) => p.ordinal === s.ordinal)?.weightKg ?? null;
    const reps = s.reps ?? s.prescribedReps;
    if (enqueue({ type: "set", item_id: it.id, ordinal: s.ordinal, completed, ...(completed ? { weight_kg, reps } : {}) })) {
      updateSet(it.id, s.ordinal, { completed, ...(completed ? { weightKg: weight_kg, reps } : {}) });
      if (completed) timer.arm(s.restSeconds);
    }
  }

  function commitValue(it: WorkoutItem, s: WorkoutSet, field: "weight_kg" | "reps", raw: string) {
    const v = raw.trim() === "" ? null : Number(raw.replace(",", "."));
    if (v !== null && (!Number.isFinite(v) || v < 0 || (field === "reps" && !Number.isInteger(v)))) return;
    const current = field === "weight_kg" ? s.weightKg : s.reps;
    if (v === current) return;
    if (enqueue({ type: "set", item_id: it.id, ordinal: s.ordinal, [field]: v })) updateSet(it.id, s.ordinal, field === "weight_kg" ? { weightKg: v } : { reps: v });
  }

  const allSets = items.flatMap((i) => i.sets.map((s) => ({ i, s })));
  const doneCount = allSets.filter((x) => x.s.completed).length;
  const current = allSets.find((x) => !x.s.completed);
  const groups = useMemo(() => {
    const m = new Map<number, WorkoutItem[]>();
    for (const it of items) m.set(it.groupOrder, [...(m.get(it.groupOrder) ?? []), it]);
    return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v);
  }, [items]);

  const timer = useRestTimer(items[0]?.sets[0]?.restSeconds ?? 60);
  const finished = state !== "active";

  if (finished) return <Finished state={state} done={doneCount} total={allSets.length} onHome={() => router.push("/app")} />;

  return (
    <div className="wk">
      <div className="wk-top">
        <div className="wk-top__inner">
          <a className="btn btn--quiet btn--sm" href="/app" aria-label="חזרה לדף הבית (האימון נשמר)"><Icon name="back" />חזרה</a>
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
        {sync === "offline" && <p className="banner banner--warn" role="status"><Icon name="cloudOff" />אין חיבור. האימון נשמר במכשיר ויסונכרן כשהחיבור יחזור.</p>}
        {sync === "error" && <p className="banner banner--urgent" role="alert"><Icon name="alert" />{errorMsg === "storage" ? "השינוי לא נשמר במכשיר (אין מקום פנוי). אפשר לנסות שוב." : "השינוי לא נשמר. "}<button className="btn btn--sm btn--quiet" onClick={() => void flush()}>לנסות שוב</button></p>}
        {conflict && (
          <div className="banner banner--info" role="alert">
            <Icon name="info" />
            <div className="stack-sm">
              <p>האימון עודכן בינתיים ממקום אחר. {conflict.ops.length ? `יש ${conflict.ops.length} שינויים שלך שעוד לא נשמרו.` : "השינויים שלך כבר תואמים לגרסה השמורה."}</p>
              <div className="row">
                {conflict.ops.length > 0 && <button className="btn btn--sm btn--primary" onClick={() => { const ids = new Set(conflict.ops.map((o) => o.opId)); queueRef.current?.rebase(conflict.revision, (o) => ids.has(o.opId)); setConflict(null); void flush(); }}>לשמור את השינויים שלי</button>}
                <button className="btn btn--sm btn--quiet" onClick={() => { queueRef.current?.rebase(conflict.revision, () => false); setConflict(null); setPending(0); router.refresh(); }}>להציג את הגרסה השמורה</button>
              </div>
            </div>
          </div>
        )}

        {groups.map((g) => (
          <section key={g[0].groupOrder} className={`wk-group ${g.length > 1 || g[0].groupType !== "regular" ? "wk-group--linked" : ""}`} aria-label={g[0].groupType !== "regular" ? groupLabel[g[0].groupType as keyof typeof groupLabel] : undefined}>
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
                {(it.instructions||it.coaching)&&<details><summary>ביצוע ודגשים</summary>
                  <p>{[it.coaching?.category,it.coaching?.muscles].filter(Boolean).join(" · ")}</p>
                  {it.instructions&&<p>{it.instructions}</p>}
                  {it.coaching?.key_points&&<p><b>דגשים</b> · {it.coaching.key_points}</p>}
                  {it.coaching?.common_mistakes&&<p><b>טעויות נפוצות</b> · {it.coaching.common_mistakes}</p>}
                </details>}
                <div className="wk-setlabels" aria-hidden="true"><span>סט</span><span>ק״ג</span><span>חזרות</span><span>ביצוע</span></div>
                {it.sets.map((s) => {
                  const isCurrent = current?.i.id === it.id && current.s.ordinal === s.ordinal;
                  const prev = it.previous?.sets.find((p) => p.ordinal === s.ordinal);
                  return (
                    <div key={s.ordinal} className={`wk-set ${s.completed ? "is-done" : ""} ${isCurrent ? "is-current" : ""}`}>
                      <span className="wk-set__n num">{s.ordinal}</span>
                      <label className="sr-only" htmlFor={`kg-${it.id}-${s.ordinal}`}>משקל בקילוגרם, סט {s.ordinal}</label>
                      <input id={`kg-${it.id}-${s.ordinal}`} className="wk-input num" inputMode="decimal" enterKeyHint="next" defaultValue={s.weightKg ?? ""} placeholder={prev?.weightKg != null ? String(prev.weightKg) : "—"}
                        onBlur={(e) => commitValue(it, s, "weight_kg", e.currentTarget.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
                      <label className="sr-only" htmlFor={`rp-${it.id}-${s.ordinal}`}>חזרות, סט {s.ordinal} (מתוכנן {s.prescribedReps})</label>
                      <input id={`rp-${it.id}-${s.ordinal}`} className="wk-input num" inputMode="numeric" enterKeyHint="done" defaultValue={s.reps ?? ""} placeholder={String(s.prescribedReps)}
                        onBlur={(e) => commitValue(it, s, "reps", e.currentTarget.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
                      <button className="wk-done" aria-pressed={s.completed} onClick={() => toggleDone(it, s)}>
                        <Icon name="check" size={18} /><span>{s.completed ? "בוצע" : "בוצע?"}</span>
                        <span className="sr-only">{`סט ${s.ordinal}${s.completed ? " — לחיצה מבטלת" : ""}`}</span>
                      </button>
                      {(s.rpe || s.rir !== null || s.notes) && <p className="wk-set__hint meta">{[s.rpe ? `RPE ${s.rpe}` : null, s.rir !== null ? `RIR ${s.rir}` : null, s.notes].filter(Boolean).join(" · ")}</p>}
                    </div>
                  );
                })}
                <div className="row" style={{ marginTop: 10 }}>
                  {it.video && <a className="btn btn--sm btn--quiet" href={it.video.url} target="_blank" rel="noopener noreferrer"><Icon name="video" />סרטון הדגמה</a>}
                  {it.alternatives.length > 0 && <SwapDialog item={it} onSwap={(exerciseId) => { if (enqueue({ type: "swap", item_id: it.id, exercise_id: exerciseId })) { const alt = it.alternatives.find((a) => a.id === exerciseId); setItems((p) => p.map((x) => x.id === it.id ? { ...x, exerciseId, name: alt?.name ?? x.name } : x)); } }} />}
                </div>
              </article>
            ))}
          </section>
        ))}

        {initial.bonuses.length > 0 && (
          <section className="panel" aria-labelledby="bonus-t">
            <h2 id="bonus-t" style={{ fontSize: 18 }}>בונוס מאור לזמן פנוי</h2>
            <p className="meta" style={{ marginBottom: 10 }}>אפשר להוסיף אם נשאר כוח וזמן. לא חובה.</p>
            <div className="row">{initial.bonuses.map((b) => <button key={b.exerciseId} className="btn btn--sm btn--quiet" disabled={items.some((i) => i.exerciseId === b.exerciseId && i.kind === "bonus")} onClick={() => { if (enqueue({ type: "bonus", item_id: crypto.randomUUID(), exercise_id: b.exerciseId })) setTimeout(() => router.refresh(), 800); }}><Icon name="plus" />{b.name}</button>)}</div>
          </section>
        )}

      </div>

      <aside className="wk-side" aria-label="סיכום האימון">
        <div className="wk-side__card">
          <Ring value={doneCount} max={Math.max(1, allSets.length)} size={88} stroke={8} tone="ink" label={<b className="num" style={{ fontSize: 20 }}><bdi>{doneCount}/{allSets.length}</bdi></b>} />
          <div className="stack-sm">
            <p className="wk-side__k">{current ? "עכשיו" : "כל הסטים סומנו"}</p>
            {current && <p className="wk-side__v">{current.i.name} · סט <bdi className="num">{current.s.ordinal}</bdi> · <bdi className="num">{current.s.prescribedReps}</bdi> חזרות</p>}
          </div>
        </div>
      <div className="wk-timer" role="region" aria-label="טיימר מנוחה">
        <span className="wk-timer__time num" aria-live={timer.left === 0 && timer.wasRunning ? "polite" : "off"}><bdi>{fmt(timer.left)}</bdi></span>
        <span className="wk-timer__label">{timer.left === 0 && timer.wasRunning ? "המנוחה הסתיימה" : <>מנוחה · מתוכנן <bdi className="num">{fmt(timer.planned)}</bdi></>}</span>
        <button className="btn btn--sm btn--accent" onClick={timer.toggle} aria-pressed={timer.running}><Icon name={timer.running ? "pause" : "play"} />{timer.running ? "עצירה" : "הפעלה"}</button>
        <button className="iconbtn wk-timer__reset" onClick={timer.reset} aria-label="איפוס טיימר"><Icon name="reset" /></button>
      </div>
        <div className="wk-end">
          <FinishDialog done={doneCount} total={allSets.length} onFinish={(outcome) => enqueue({ type: "finish", outcome })} />
          <PainDialog calendarWorkoutId={initial.calendarWorkoutId} />
          <p className="meta" style={{ textAlign: "center" }}>אפשר לעצור באמצע. אימון חלקי נשמר ונספר כחלקי.</p>
        </div>
      </aside>
      </div>
    </div>
  );
}

function summarize(sets: { weightKg: number | null; reps: number | null }[]) {
  const s = sets.filter((x) => x.reps !== null);
  if (!s.length) return "—";
  const w = s[0].weightKg; const r = s[0].reps;
  const same = s.every((x) => x.weightKg === w && x.reps === r);
  if (same) return `${s.length} סטים של ${r} חזרות${w !== null ? ` · ${w} ק״ג` : ""}`;
  return s.map((x) => `${x.reps} חזרות${x.weightKg !== null ? ` ב-${x.weightKg} ק״ג` : ""}`).join(" · ");
}
const fmt = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;

function useRestTimer(initialPlanned: number) {
  const [planned, setPlanned] = useState(initialPlanned);
  const [left, setLeft] = useState(initialPlanned);
  const [running, setRunning] = useState(false);
  const [wasRunning, setWasRunning] = useState(false);
  useEffect(() => {
    if (!running) return;
    const end = Date.now() + left * 1000;
    const id = setInterval(() => {
      const l = Math.max(0, Math.round((end - Date.now()) / 1000));
      setLeft(l);
      if (l === 0) { setRunning(false); if ("vibrate" in navigator) navigator.vibrate?.(200); }
    }, 250);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);
  return {
    planned, left, running, wasRunning,
    toggle: () => { setWasRunning(true); if (left === 0) setLeft(planned); setRunning((r) => !r); },
    reset: () => { setRunning(false); setWasRunning(false); setLeft(planned); },
    // Arms the next rest period without starting it (manual timer, R16).
    arm: (seconds: number) => { if (!running && seconds > 0) { setPlanned(seconds); setLeft(seconds); setWasRunning(false); } },
  };
}

function SyncBadge({ sync, pending }: { sync: SyncState; pending: number }) {
  const map = {
    saved: ["status-line status-line--ok", "cloud", "נשמר בשרת"],
    pending: ["status-line status-line--pending", "cloud", "נשמר במכשיר · נשלח לשרת…"],
    offline: ["status-line status-line--pending", "cloudOff", `נשמר במכשיר בלבד · ${pending} ממתינים לחיבור`],
    error: ["status-line status-line--error", "alert", "לא נשמר"],
    conflict: ["status-line status-line--pending", "info", "נדרשת בחירה"],
  } as const;
  const [cls, icon, text] = map[sync];
  return <span className={cls} role="status" aria-live="polite"><Icon name={icon} size={16} />{text}</span>;
}

function SwapDialog({ item, onSwap }: { item: WorkoutItem; onSwap: (exerciseId: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild><button className="btn btn--sm btn--quiet"><Icon name="swap" />תרגיל חלופי</button></Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog" dir="rtl">
          <Dialog.Title>החלפת {item.name}</Dialog.Title>
          <Dialog.Description className="muted">חלופות שאור הגדירה לתרגיל הזה. הסטים שכבר סימנת נשארים.</Dialog.Description>
          <div className="stack-sm" style={{ marginTop: 16 }}>{item.alternatives.map((a) => <button key={a.id} className="btn btn--quiet btn--block" onClick={() => { onSwap(a.id); setOpen(false); }}>{a.name}</button>)}</div>
          <div className="dialog-actions"><Dialog.Close asChild><button className="btn btn--ghost">ביטול</button></Dialog.Close></div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function FinishDialog({ done, total, onFinish }: { done: number; total: number; onFinish: (o: "completed" | "partial") => boolean }) {
  const all = done === total && total > 0;
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild><button className="btn btn--primary btn--block">סיום אימון</button></Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog" dir="rtl">
          <Dialog.Title>{all ? "לסיים את האימון?" : "לסיים חלקית?"}</Dialog.Title>
          <Dialog.Description className="muted">
            {all ? <>כל <bdi className="num">{total}</bdi> הסטים סומנו. אור תראה שהאימון הושלם.</> : <>סומנו <bdi className="num">{done}</bdi> מתוך <bdi className="num">{total}</bdi> סטים. הסטים שלא סומנו יישמרו כ״לא בוצעו״ והאימון ייספר כחלקי. אחרי הסיום אי אפשר לפתוח אותו שוב.</>}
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

function PainDialog({ calendarWorkoutId }: { calendarWorkoutId: string }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [opId] = useState(() => crypto.randomUUID());
  return (
    <Dialog.Root onOpenChange={(o) => { if (!o && state !== "sending") setState(state === "sent" ? "sent" : "idle"); }}>
      <Dialog.Trigger asChild><button className="btn btn--danger btn--block"><Icon name="alert" />דיווח על כאב או אי-נוחות</button></Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog" dir="rtl">
          <Dialog.Title>דיווח לאור על כאב</Dialog.Title>
          <Dialog.Description className="muted">אם יש כאב חד או חשד לפציעה, יש לעצור את התרגיל. במצב חירום יש לפנות לעזרה רפואית. הדיווח נשלח לאור מיד.</Dialog.Description>
          {state === "sent" ? (
            <p className="banner banner--ok" role="status" style={{ marginTop: 16 }}><Icon name="check" />הדיווח התקבל אצל אור.</p>
          ) : (
            <form className="stack" style={{ marginTop: 16 }} onSubmit={async (e) => {
              e.preventDefault(); setState("sending");
              const notes = String(new FormData(e.currentTarget).get("notes") ?? "");
              const r = await reportPain(calendarWorkoutId, notes, opId);
              setState(r.ok ? "sent" : "error");
            }}>
              <div className="field"><label htmlFor="pain-notes">מה מרגישים ואיפה?</label><textarea id="pain-notes" name="notes" className="textarea" required maxLength={2000} /></div>
              {state === "error" && <p className="error" role="alert" style={{ color: "var(--urgent)", fontWeight: 600 }}>הדיווח לא נשלח. אפשר לנסות שוב; אם אין חיבור, כדאי לכתוב לאור כשהחיבור יחזור.</p>}
              <div className="dialog-actions"><button className="btn btn--primary" disabled={state === "sending"}>{state === "sending" ? "שולח…" : "שליחת הדיווח"}</button><Dialog.Close asChild><button type="button" className="btn btn--quiet">ביטול</button></Dialog.Close></div>
            </form>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Finished({ state, done, total, onHome }: { state: string; done: number; total: number; onHome: () => void }) {
  return (
    <div className="panel stack" style={{ maxWidth: 560, margin: "32px auto", textAlign: "center", justifyItems: "center" }} role="status">
      <h1 className="display" style={{ fontSize: 32 }}>{state === "completed" ? "האימון נשמר כמושלם" : "האימון נשמר כחלקי"}</h1>
      <p className="muted">סומנו <bdi className="num">{done}</bdi> מתוך <bdi className="num">{total}</bdi> סטים. {state === "completed" ? "עבודה טובה — אור תראה את הסיכום." : "גם אימון חלקי נחשב. אור תראה מה בוצע."}</p>
      <button className="btn btn--primary" onClick={onHome}>חזרה לדף הבית</button>
    </div>
  );
}
