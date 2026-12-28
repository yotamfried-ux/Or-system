"use client";
import { PageTitle } from "@/components/ui/page-title";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { guideTo } from "@/components/required-guide";
import { Icon } from "@/components/ui/icons";
import { useUndo } from "@/components/ui/undo-bar";
import { attempt } from "@/lib/attempt";
import { copyWorkout, join, lettered, onExercise, onWorkout, onDay, putBack, regroup, shift, single, split, uid } from "@/lib/programs/edit";
import { besideLetter, groupLabels, letter, linked, MAX_WORKOUTS, setProblem, wrongField, type Group, type Workout } from "@/lib/programs/model";
import { areaOf, defaultsLine, prescribed, reducedVolume, type Defaults } from "@/lib/programs/training";
import type { Choice, SavedDraft } from "@/server/programs";
import { discardDraft, saveDraft } from "../../actions";
import { Day, rowName, type Actions } from "./day";
import { Details } from "./details";
import { Picker } from "./picker";
import { Send } from "./send";
import { Sheet } from "./sheet";
import { Show } from "./show";
import { useDraft } from "./use-draft";

type Open = { kind: "menu" | "details" | "swap" | "show"; exercise: string } | { kind: "pick" | "empty"; workout: string } | { kind: "send" | "options" };
const done = { ok: true as const, data: null };
const exercisesText = (n: number) => n === 0 ? "בלי תרגילים" : n === 1 ? "תרגיל אחד" : `${n} תרגילים`;
export const countOf = (w: Workout) => w.groups.reduce((n, g) => n + g.exercises.length, 0);

export function Builder({ trainee, draft, present, identities, exercises, areas, prefs, reasons }: {
  trainee: { id: string; name: string }; draft: SavedDraft; present: string[]; identities: string[]; exercises: Choice[]; areas: string[]; prefs: Defaults; reasons: string[];
}) {
  const router = useRouter(), undo = useUndo();
  const { doc, edit, saving, message, flush, settle, close, revision, source, editor } = useDraft(trainee.id, draft);
  const [library, setLibrary] = useState(() => new Map(exercises.map((e) => [e.id, e])));
  const [active, setActive] = useState(0), [open, setOpen] = useState<Open | null>(null), [busy, setBusy] = useState(false), [failed, setFailed] = useState("");
  const workouts = doc.workouts, at = Math.min(active, workouts.length - 1);
  const change = (fn: (all: Workout[]) => Workout[]) => edit((d) => ({ ...d, workouts: lettered(fn(d.workouts)) }));
  const groups = (id: string, fn: (all: Group[]) => Group[]) => change((all) => onWorkout(all, id, (w) => ({ ...w, groups: fn(w.groups) })));
  /** Takes back one change and leaves everything that was done after it. */
  const offer = (text: string, back: (all: Workout[]) => Workout[]) => undo({ text, undo: async () => { change(back); return done; } });

  const place = (exercise: string) => { for (const w of workouts) { const index = w.groups.findIndex((g) => g.exercises.some((e) => e.uid === exercise)); if (index >= 0) { const g = w.groups[index]; return { w, g, index, e: g.exercises.find((e) => e.uid === exercise)!, inside: g.exercises.findIndex((e) => e.uid === exercise) }; } } return null; };

  function addWorkout() {
    // A new workout takes the place of one she has now under the same letter, when nothing else in the draft did.
    const free = identities[workouts.length], id = free && !workouts.some((w) => w.id === free) ? free : uid();
    change((all) => [...all, { uid: uid(), id, key: "", name: "", classification: "other", groups: [] }]);
    setActive(workouts.length);
  }
  function copy(w: Workout) {
    const next = copyWorkout(w), i = workouts.indexOf(w);
    change((all) => [...all.slice(0, i + 1), next, ...all.slice(i + 1)]);
    setActive(i + 1);
    offer(`אימון ${w.key} שוכפל לאימון ${letter(i + 1)}`, (all) => all.filter((x) => x.uid !== next.uid));
  }
  function remove(w: Workout) {
    const i = workouts.indexOf(w);
    if (workouts.length === 1) {
      if (!w.groups.length) return;
      change((all) => onWorkout(all, w.uid, (x) => ({ ...x, groups: [] })));
      return offer(`אימון ${w.key} רוקן`, (all) => onWorkout(all, w.uid, (x) => ({ ...x, groups: [...w.groups, ...x.groups] })));
    }
    change((all) => all.filter((x) => x.uid !== w.uid));
    setActive(Math.max(0, i - 1));
    offer(`אימון ${w.key} נמחק`, (all) => { setActive(Math.min(i, all.length)); return putBack(all, w, i); });
  }
  function removeExercise(exercise: string) {
    const p = place(exercise);
    if (!p) return;
    groups(p.w.uid, (all) => all.flatMap((g) => g.uid === p.g.uid ? regroup(g, g.exercises.filter((e) => e.uid !== exercise)) : [g]));
    // Back into the same row when it is still there as it was left, and into the same place in any case.
    offer(`${p.e.name} נמחק`, (all) => onWorkout(all, p.w.uid, (w) => {
      const now = w.groups.find((g) => g.uid === p.g.uid);
      if (!now) return { ...w, groups: putBack(w.groups, { ...p.g, exercises: [p.e], type: p.g.exercises.length === 1 ? p.g.type : "regular" }, p.index) };
      const exercises = putBack(now.exercises, p.e, p.inside);
      return { ...w, groups: w.groups.map((g) => g === now ? { ...g, exercises, type: linked(exercises.length) } : g) };
    }));
  }
  function add(w: Workout, chosen: Choice[], together: boolean, accessory: boolean) {
    const fresh = chosen.map((x) => ({ uid: uid(), exercise_id: x.id, name: x.name, sets: prescribed(prefs, accessory) }));
    setLibrary((all) => new Map([...all, ...chosen.map((x) => [x.id, x] as const)]));
    groups(w.uid, (all) => [...all, ...(together ? [{ uid: uid(), type: linked(fresh.length), exercises: fresh }] : fresh.map(single))]);
    setOpen(null);
    const ids = new Set(fresh.map((e) => e.uid));
    offer(`${fresh.length === 1 ? "נוסף תרגיל אחד" : `נוספו ${fresh.length} תרגילים`} לאימון ${w.key}`, (all) => onWorkout(all, w.uid, (x) => ({ ...x, groups: x.groups.flatMap((g) => g.exercises.some((e) => ids.has(e.uid)) ? regroup(g, g.exercises.filter((e) => !ids.has(e.uid))) : [g]) })));
  }
  function exchange(exercise: string, next: Choice) {
    const p = place(exercise);
    if (!p) return;
    setLibrary((all) => new Map(all).set(next.id, next));
    const put = (id: string, name: string) => (all: Workout[]) => onExercise(all, exercise, (e) => ({ ...e, exercise_id: id, name }));
    change(put(next.id, next.name));
    setOpen(null);
    offer("התרגיל הוחלף, המספרים נשארו", put(p.e.exercise_id, p.e.name));
  }
  function lighten() {
    const before = new Map(workouts.flatMap((w) => w.groups.flatMap((g) => g.exercises.map((e) => [e.uid, e.sets] as const))));
    const less = reducedVolume(workouts), after = new Map(less.flatMap((w) => w.groups.flatMap((g) => g.exercises.map((e) => [e.uid, JSON.stringify(e.sets)] as const))));
    edit((d) => ({ ...d, workouts: less, deload: true }));
    setOpen(null);
    undo({ text: "שבוע הקלה: סט אחד פחות בכל תרגיל", undo: async () => {
      edit((d) => ({ ...d, deload: false, workouts: d.workouts.map((w) => ({ ...w, groups: w.groups.map((g) => ({ ...g, exercises: g.exercises.map((e) => after.get(e.uid) === JSON.stringify(e.sets) ? { ...e, sets: before.get(e.uid)! } : e) })) })) }));
      return done;
    } });
  }
  async function discard() {
    setBusy(true); setFailed("");
    if (!await flush()) { setBusy(false); setOpen(null); return; }
    const kept = { ...doc, ...source() }, by = editor(), r = await attempt(() => discardDraft(trainee.id, revision()));
    setBusy(false);
    if (!r.ok) return setFailed(r.message);
    close();
    setOpen(null);
    undo({ text: "הטיוטה נמחקה", undo: async () => { const back = await saveDraft(trainee.id, 0, by, kept); return back.ok ? done : back; } });
    router.refresh();
  }

  /** Leads to the first thing that keeps the program from being sent. */
  function send() {
    const empty = workouts.find((w) => !w.groups.length);
    if (empty) { setActive(workouts.indexOf(empty)); return setOpen({ kind: "empty", workout: empty.uid }); }
    for (const [i, w] of workouts.entries()) for (const g of w.groups) for (const e of g.exercises) {
      const bad = e.sets.find(setProblem);
      if (!bad) continue;
      const [key, why] = wrongField(bad)!;
      setActive(i);
      setTimeout(() => {
        const field = document.querySelector<HTMLElement>(`#ex-${e.uid} [data-f="${key}"]`);
        if (field) return guideTo(field, why);
        setOpen({ kind: "details", exercise: e.uid });
        setTimeout(() => guideTo(document.querySelector<HTMLElement>(`.pp-more [data-f="${key}"][aria-invalid=true]`), why), 60);
      }, 60);
      return;
    }
    setOpen({ kind: "send" });
  }

  const act = (w: Workout): Actions => ({
    name: (value) => change((all) => onWorkout(all, w.uid, (x) => ({ ...x, name: value }))),
    day: (d) => change((all) => onWorkout(all, w.uid, (x) => onDay(x, d))), show: (exercise) => setOpen({ kind: "show", exercise }),
    copy: () => copy(w), remove: () => remove(w), pick: () => setOpen({ kind: "pick", workout: w.uid }),
    move: (from, to) => groups(w.uid, (all) => shift(all, from, to)),
    menu: (exercise) => setOpen({ kind: "menu", exercise }), more: (exercise) => setOpen({ kind: "details", exercise }),
    split: (i) => apart(w, i),
    sets: (exercise, fn) => change((all) => onExercise(all, exercise, (e) => ({ ...e, sets: fn(e.sets) }))),
  });
  function apart(w: Workout, i: number) {
    const row = w.groups[i];
    groups(w.uid, (all) => split(all, i));
    setOpen(null);
    offer("הרצף פורק", (all) => onWorkout(all, w.uid, (x) => {
      const ids = new Set(row.exercises.map((e) => e.uid)), first = x.groups.findIndex((g) => g.exercises.some((e) => ids.has(e.uid)));
      const now = x.groups.flatMap((g) => g.exercises).filter((e) => ids.has(e.uid));
      if (now.length < 2) return x;
      const rest = x.groups.filter((g) => !g.exercises.some((e) => ids.has(e.uid)));
      return { ...x, groups: [...rest.slice(0, first), { ...row, exercises: now, type: linked(now.length) }, ...rest.slice(first)] };
    }));
  }

  const p = open && "exercise" in open ? place(open.exercise) : null;
  const w = open && "workout" in open ? workouts.find((x) => x.uid === open.workout) : p?.w;
  const status = { saved: ["check", "הטיוטה נשמרת לבד"], saving: ["cloud", "שומרים…"], offline: ["cloudOff", "אין חיבור. נשמר בדפדפן ויישלח כשהחיבור יחזור"], changed: ["alert", "לא נשמר"], gone: ["alert", "לא נשמר"], refused: ["alert", "לא נשמר"] } as const;

  return <div className="stack pp pp-building">
    <header className="page-head pp-head"><div><PageTitle parent="/coach/programs">תוכנית ל<bdi>{trainee.name}</bdi></PageTitle>
      <p className={`status-line ${saving === "saved" ? "status-line--ok" : saving === "saving" || saving === "offline" ? "status-line--pending" : "status-line--error"}`} role="status"><Icon name={status[saving][0]} size={16} />{status[saving][1]}</p></div>
      <div className="row"><button type="button" className="iconbtn" data-k="options" aria-label="עוד אפשרויות לתוכנית" onClick={() => setOpen({ kind: "options" })}><Icon name="more" /></button>
        <button type="button" className="btn btn--primary pp-wide" onClick={send}>סיום ושליחה</button></div></header>

    {(saving === "changed" || saving === "gone") && <div className="banner banner--info" role="alert"><Icon name="info" /><div className="stack-sm">
      <p>{saving === "changed" ? "הטיוטה הזו נערכה בינתיים במקום אחר. מה שכאן עוד לא נשמר." : "הטיוטה הזו כבר נשלחה או נמחקה במקום אחר. מה שכאן עוד לא נשמר."}</p>
      <div className="row"><button type="button" className="btn btn--sm btn--primary" onClick={() => settle(true)}>להמשיך עם מה שכאן</button>
        <button type="button" className="btn btn--sm btn--quiet" onClick={async () => { if (await settle(false)) { if (saving === "gone") close(); router.refresh(); } }}>{saving === "changed" ? "להציג את הגרסה האחרת" : "לוותר על מה שכאן"}</button></div></div></div>}
    {saving === "refused" && <p className="banner banner--urgent" role="alert"><Icon name="alert" /><span>{message} מה שכתבת נשאר כאן. <button type="button" className="btn btn--sm btn--quiet" onClick={() => void flush()}>ניסיון נוסף</button></span></p>}
    {doc.deload && <p className="banner banner--info pp-deload"><Icon name="info" /><span>שבוע הקלה: פחות סטים מהרגיל. אחריו שולחים שוב תוכנית מלאה.</span></p>}

    <nav className="pp-lets" aria-label="האימונים בתוכנית">{workouts.map((x, i) => <button type="button" key={x.uid} className="pp-let" aria-current={i === at ? "true" : undefined} aria-label={`אימון ${x.key}, ${besideLetter(x.name, x.key)}, ${exercisesText(countOf(x))}`} onClick={() => setActive(i)}>{x.key}</button>)}
      {workouts.length < MAX_WORKOUTS && <button type="button" className="pp-let pp-let--add" aria-label="הוספת אימון" onClick={addWorkout}><Icon name="plus" /></button>}</nav>
    <div className="pp-board">{workouts.map((x, i) => <Day key={x.uid} w={x} current={i === at} only={workouts.length === 1} library={library} usual={defaultsLine(prefs)} act={act(x)} />)}
      {workouts.length < MAX_WORKOUTS && <button type="button" className="pp-newday" onClick={addWorkout}><Icon name="plus" size={24} />הוספת אימון</button>}</div>
    <div className="pp-bar"><button type="button" className="btn btn--accent" data-k="bar-add" onClick={() => setOpen({ kind: "pick", workout: workouts[at].uid })}><Icon name="plus" />הוספת תרגילים</button>
      <button type="button" className="btn btn--primary" data-k="bar-send" onClick={send}>סיום ושליחה</button></div>

    {open?.kind === "options" && <Sheet title={`התוכנית של ${trainee.name}`} step="options" close={() => setOpen(null)}>
      {reasons.length > 0 && !doc.deload && <p className="banner banner--info"><Icon name="info" /><span>כדאי לשקול שבוע הקלה: {reasons.join(" · ")}</span></p>}
      {failed && <p className="banner banner--urgent" role="alert"><Icon name="alert" />{failed}</p>}
      <div className="pp-acts">
        {!doc.deload && <button type="button" onClick={lighten}><Icon name="minus" size={22} /><span>שבוע הקלה<span className="meta">סט אחד פחות בכל תרגיל</span></span></button>}
        <button type="button" className="is-danger" disabled={busy} onClick={discard}><Icon name="trash" size={22} /><span>{busy ? "מוחקים…" : "מחיקת הטיוטה והתחלה מחדש"}<span className="meta">{present.length ? "התוכנית הנוכחית לא משתנה" : "עוד לא נשלח כלום"}</span></span></button></div></Sheet>}

    {open?.kind === "show" && p && <Sheet title={p.e.name} step="show" close={() => setOpen(null)}><Show id={p.e.exercise_id} name={p.e.name} />
      <button type="button" className="btn btn--quiet" onClick={() => setOpen({ kind: "swap", exercise: p.e.uid })}><Icon name="swap" />החלפה בתרגיל אחר</button></Sheet>}
    {open?.kind === "menu" && p && <Sheet title={p.e.name} step="menu" close={() => setOpen(null)}><ExerciseMenu p={p} go={setOpen}
      move={(to) => { groups(p.w.uid, (all) => shift(all, p.index, to)); setOpen(null); }}
      inside={(to) => { groups(p.w.uid, (all) => all.map((g) => g.uid === p.g.uid ? { ...g, exercises: shift(g.exercises, p.inside, to) } : g)); setOpen(null); }}
      join={() => { groups(p.w.uid, (all) => join(all, p.index)); setOpen(null); }} split={() => apart(p.w, p.index)} remove={() => { setOpen(null); removeExercise(p.e.uid); }} /></Sheet>}
    {open?.kind === "details" && p && <Sheet title={p.e.name} step="details" close={() => setOpen(null)}><Details key={p.e.uid} e={p.e} person={trainee.name.split(" ")[0]} done={() => setOpen(null)}
      drop={p.g.exercises.length === 1 && (p.e.sets.length > 1 || p.g.type === "drop_set") ? p.g.type === "drop_set" : null}
      setDrop={(on) => groups(p.w.uid, (all) => all.map((g) => g.uid === p.g.uid ? { ...g, type: on ? "drop_set" : "regular" } : g))}
      change={(fn) => change((all) => onExercise(all, p.e.uid, (e) => ({ ...e, sets: fn(e.sets) })))} /></Sheet>}
    {(open?.kind === "pick" || open?.kind === "swap") && w && <Sheet tall title={open.kind === "swap" ? "במה להחליף?" : <>תרגילים לאימון <bdi>{w.key}</bdi></>} step={open.kind} close={() => setOpen(null)}>
      <Picker areas={areas} area={p ? library.get(p.e.exercise_id)?.area ?? "" : areaOf(w.classification)} present={new Set(w.groups.flatMap((g) => g.exercises.map((e) => e.exercise_id)))} swap={p?.e.exercise_id}
        rest={prefs.rest === prefs.accessory ? null : { main: prefs.rest, accessory: prefs.accessory }} add={(chosen, together, accessory) => p ? exchange(p.e.uid, chosen[0]) : add(w, chosen, together, accessory)} /></Sheet>}
    {open?.kind === "empty" && w && <Sheet title={<>באימון <bdi>{w.key}</bdi> עוד אין תרגילים</>} step="empty" close={() => setOpen(null)}>
      <p className="muted">{workouts.length > 1 ? "מוסיפים לו תרגילים או מוחקים אותו, ואז אפשר לשלוח." : "מוסיפים תרגילים, ואז אפשר לשלוח."}</p>
      <div className="pp-dacts"><button type="button" className="btn btn--primary" onClick={() => setOpen({ kind: "pick", workout: w.uid })}>הוספת תרגילים לאימון {w.key}</button>
        {workouts.length > 1 && <button type="button" className="btn btn--quiet" onClick={() => { setOpen(null); remove(w); }}>מחיקת אימון {w.key}</button>}</div></Sheet>}
    {open?.kind === "send" && <Sheet title={<>לשלוח ל<bdi>{trainee.name}</bdi>?</>} step="send" close={() => setOpen(null)}>
      <Send trainee={trainee} doc={doc} rename={(name) => edit((d) => ({ ...d, name }))} flush={flush} revision={revision} back={() => setOpen(null)}
        sent={(assignment) => { close(); router.replace(`/coach/programs/for/${trainee.id}?sent=${assignment}`); router.refresh(); }} /></Sheet>}
  </div>;
}

type Place = { w: Workout; g: Group; index: number; e: Group["exercises"][number]; inside: number };
function ExerciseMenu({ p, go, move, inside, join, split, remove }: { p: Place; go: (o: Open) => void; move: (to: number) => void; inside: (to: number) => void; join: () => void; split: () => void; remove: () => void }) {
  const n = p.g.exercises.length, row = n > 1, next = p.w.groups[p.index + 1], total = n + (next?.exercises.length ?? 0);
  const name = next ? next.exercises.length === 1 ? next.exercises[0].name : rowName(next) : "";
  const item = (icon: "up" | "down" | "link" | "swap" | "edit" | "trash", text: string, run: () => void, off = false, cls = "") => <button type="button" className={cls} disabled={off} onClick={run}><Icon name={icon} size={22} /><span>{text}</span></button>;
  return <div className="pp-acts">
    {row && item("up", "למעלה בתוך הרצף", () => inside(p.inside - 1), p.inside === 0)}
    {row && item("down", "למטה בתוך הרצף", () => inside(p.inside + 1), p.inside === n - 1)}
    {item("up", row ? "להזיז את כל הרצף למעלה" : "להזיז למעלה", () => move(p.index - 1), p.index === 0)}
    {item("down", row ? "להזיז את כל הרצף למטה" : "להזיז למטה", () => move(p.index + 1), p.index === p.w.groups.length - 1)}
    {row && item("link", `פירוק: ${groupLabels[p.g.type]}`, split)}
    {next && total <= 12 && item("link", total === 2 ? `סופר סט עם ${name}` : `${total === 3 ? "שלושה ברצף" : `${total} ברצף`}, יחד עם ${name}`, join)}
    {item("swap", "החלפה בתרגיל אחר", () => go({ kind: "swap", exercise: p.e.uid }))}
    {item("edit", "שניות, טווח, מאמץ וסטים שונים", () => go({ kind: "details", exercise: p.e.uid }))}
    {item("trash", "מחיקה מהאימון", remove, false, "is-danger")}
  </div>;
}
