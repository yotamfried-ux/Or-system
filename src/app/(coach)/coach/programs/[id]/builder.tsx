"use client";
import { attempt } from "@/lib/attempt";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { Icon } from "@/components/ui/icons";
import { guideTo } from "@/components/required-guide";
import { classifications, groupLabels, groupProblem, groupRule, toPayload, validate, type ExerciseRx, type Group, type GroupType, type Workout } from "@/lib/programs/model";
import Link from "next/link";
import { useMedia } from "@/lib/media-query";
import { Fold } from "@/components/ui/fold";
import { ExerciseCard } from "./exercise-card";
import { clearDraft, readDraft, writeDraft, type LocalDraft } from "./local-draft";
import { usePicker } from "./picker";
import type {Options, Choice} from "./options";
import { publishProgram,saveTemplate } from "../actions";
import { loadImpact } from "../assignment-actions";
import { ImpactText, outcomeText } from "../assignment";
import type { Impact } from "@/server/coach-training";
import * as Dialog from "@radix-ui/react-dialog";

type Lib = { id: string; name: string; category: string };
const uid = () => crypto.randomUUID();
import { prescribed, reducedVolume, type Defaults } from "@/lib/programs/training";

type Message = { kind: "ok" | "error"; text: string };
// Publishing or saving a new program moves to its own address, which mounts this screen again. The confirmation goes along.
let carried: { id: string; msg: Message; at: number } | null = null;

export function Builder({ reviewPage, prefs, suggestions, programId, initialName, initialWorkouts, version, library, clients, template, children }: {
  children?: React.ReactNode;
  reviewPage:number; prefs:Defaults; suggestions:{id:string;name:string;reasons:string[]}[]; programId: string; initialName: string; initialWorkouts: Workout[]; version: number; library: Options; clients: Options; template:{kind:string;who:string;revision:number}|null;
}) {
  const [accessory,setAccessory]=useState(false);
  const [original,setOriginal]=useState<Workout[]|null>(null);
  const [approved,setApproved]=useState(false);
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [workouts, changeWorkouts] = useState<Workout[]>(initialWorkouts.length ? initialWorkouts : [{ uid: uid(), key: "A", name: "אימון A", classification: "full_body", groups: [] }]);
  const [draftRevision,setDraftRevision]=useState(template?.revision??0);
  const [reviewable,setReviewable]=useState(Boolean(template?.revision));
  // What was not published stays in this browser, so a refresh or a closed tab does not lose it.
  const draftKey = version ? programId : template ? "template-" + template.kind : "new";
  const [changed, setChanged] = useState(false);
  const [found, setFound] = useState<LocalDraft | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the browser's storage can be read only after mounting
  useEffect(() => { setFound(readDraft(draftKey, version)); }, [draftKey, version]);
  useEffect(() => { if (changed) writeDraft(draftKey, { version, name, workouts }); }, [changed, draftKey, version, name, workouts]);
  const published = () => { clearDraft(draftKey); setChanged(false); setFound(null); };
  function setWorkouts(value: React.SetStateAction<Workout[]>) { setChanged(true); setFound(null); setApproved(false); setReviewable(false); changeWorkouts(value); }
  const [active, setActive] = useState(0);
  const exercises = usePicker("exercise",library);
  const customers = usePicker("client",clients);
  const [selected,setSelected] = useState<Choice|null>(null);
  const assignTo = selected?.id;
  const choices = selected && !customers.items.some(c=>c.id===selected.id) ? [selected,...customers.items] : customers.items;
  const [msg, show] = useState<Message | null>(() => carried?.id === programId && Date.now() - carried.at < 10_000 ? carried.msg : null);
  const setMsg = (next: Message | null) => { carried = next && { id: programId, msg: next, at: Date.now() }; show(next); };

  // The library stands beside the program where there is room, and is a sheet where there is not.
  const narrow = useMedia("(max-width: 1099px)");
  const [picking, setPicking] = useState(false), [added, setAdded] = useState(0);
  const [asking, setAsking] = useState(false);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setOpen((all) => { const next = new Set(all); if (!next.delete(id)) next.add(id); return next; });
  const [replacing, setReplacing] = useState<Impact | null>(null);
  const [pending, start] = useTransition();
  const w = workouts[active];
  const problems = useMemo(() => validate(name, workouts), [name, workouts]);
  function patchWorkout(fn: (w: Workout) => Workout) { setWorkouts((all) => all.map((x, i) => (i === active ? fn(x) : x))); setMsg(null); }
  function patchGroup(gi: number, fn: (g: Group) => Group) { patchWorkout((x) => ({ ...x, groups: x.groups.map((g, i) => (i === gi ? fn(g) : g)) })); }
  function patchExercise(gi: number, ei: number, fn: (e: ExerciseRx) => ExerciseRx) { patchGroup(gi, (g) => ({ ...g, exercises: g.exercises.map((e, i) => (i === ei ? fn(e) : e)) })); }
  function move<T>(arr: T[], i: number, d: -1 | 1) { const j = i + d; if (j < 0 || j >= arr.length) return arr; const c = [...arr]; [c[i], c[j]] = [c[j], c[i]]; return c; }

  function addExercise(l: Lib) {
    setAdded((n) => n + 1);
    // Append to the last linked group if it still needs exercises, otherwise start a regular group.
    patchWorkout((x) => {
      const last = x.groups.at(-1);
      const needsMore = last && ((last.type === "superset" && last.exercises.length < 2) || (last.type === "giant_set" && last.exercises.length < 4));
      const ex: ExerciseRx = { uid: uid(), exercise_id: l.id, name: l.name, sets: prescribed(prefs,accessory) };
      if (needsMore && last) return { ...x, groups: x.groups.map((g) => (g === last ? { ...g, exercises: [...g.exercises, ex] } : g)) };
      return { ...x, groups: [...x.groups, { uid: uid(), type: "regular", exercises: [ex] }] };
    });
  }

  function storeDraft(){
    if(!template||pending) return;
    if(problems.length){setMsg({kind:"error",text:"השלימי את התרגילים והסטים לפני שמירה לבדיקה."});showProblem();return;}
    start(async()=>{
      try {
        const r=await saveTemplate(programId,draftRevision,name.trim(),toPayload(workouts),template.who,template.kind);
        if(!r.ok){setMsg({kind:"error",text:r.message});return;}
        published();
        setApproved(false);
        setDraftRevision(r.data.revision);
        setReviewable(false);
        setMsg({kind:"ok",text:"הטיוטה נשמרה לבדיקה. טרם פורסמה."});
        router.replace("/coach/programs/new?draft="+programId,{scroll:false});
      } catch {setMsg({kind:"error",text:"לא התקבל אישור שמירה. בדקי את רשימת הטיוטות."});}
    });
  }
  /** Opens the first workout that is not ready and leads to the exact place. */
  function showProblem() {
    if(!name.trim()) return guideTo(document.getElementById("pname"),"שדה חובה");
    const index=workouts.findIndex(x=>validate("-",[x]).length);
    const bad=workouts[index];
    if(!bad) return guideTo(document.getElementById("wkey"),"המזהה מופיע פעמיים");
    setActive(index);
    const why=validate("-",[bad])[0];
    if(narrow&&bad.name.trim()&&!bad.groups.length) setPicking(true);
    setTimeout(()=>{
      if(!bad.name.trim()) guideTo(document.getElementById("wname"),"שדה חובה");
      else if(!bad.groups.length) guideTo(document.getElementById("libq"),`אימון ${bad.key}: צריך להוסיף תרגיל`);
      else guideTo(document.querySelector<HTMLElement>("[role=tabpanel] input[aria-invalid=true]")
        ?? document.querySelector<HTMLElement>("[role=tabpanel] .pb-group:has(.pb-warn) select") ?? document.getElementById("wkey"),why.replace(/\.$/,""));
    },narrow?250:50);
  }
  function save() {
    if(template&&!reviewable) return;
    if((original || template) && !approved) return;
    if (problems.length) { setMsg({ kind: "error", text: "יש לתקן את הנקודות שמסומנות לפני פרסום." }); showProblem(); return; }
    setAsking(true);
  }
  function confirmPublish() {
    start(async () => {
      if (assignTo && version) {
        // Ask before a trainee's current version is replaced.
        const found = await attempt(() => loadImpact(assignTo, programId, null, workouts.map((x) => x.key)));
        if (!found.ok) { setAsking(false); return setMsg({ kind: "error", text: found.message }); }
        if (found.data.replaces.length) { setAsking(false); return setReplacing(found.data); }
      }
      await publish([]);
    });
  }
  async function publish(replaces: string[]) {
      const r = await attempt(() => publishProgram(programId, name.trim(), version, toPayload(workouts), assignTo || null, original ? {approved} : null, template ? {approved,revision:draftRevision} : null, replaces));
      setReplacing(null); setAsking(false);
      if (r.ok) { published(); setOriginal(null); setApproved(false); setMsg({ kind: "ok", text: [`גרסה ${r.data.version} פורסמה${assignTo ? " ושויכה" : ""}.`, r.data.assigned && outcomeText(r.data.assigned), version && "מתאמנות אחרות ממשיכות עם הגרסה שלהן עד שמעדכנים אותן."].filter(Boolean).join(" ") }); router.replace(`/coach/programs/${programId}`); router.refresh(); }
      else setMsg({ kind: "error", text: r.message });
  }

  const shelf = <>
          <div className="field"><label className="sr-only" htmlFor="libq">חיפוש תרגיל</label><input id="libq" className="input" type="search" placeholder="חיפוש לפי שם או אזור" {...exercises.input} /></div>
          <label className="pb-acc"><input type="checkbox" checked={accessory} onChange={e=>setAccessory(e.target.checked)}/> תרגיל עזר · {accessory?prefs.accessory:prefs.rest} שניות מנוחה</label>
          <p className="meta" style={{ margin: "8px 0" }}>לחיצה מוסיפה לאימון <bdi>{w?.key}</bdi>. אם הקבוצה האחרונה היא סופר-סט או ג׳ייאנט-סט שעוד לא מלאה, התרגיל מצטרף אליה.</p>
          {exercises.controls}
          <ul className="pb-libl">{exercises.items.map(l => <li key={l.id}><button type="button" onClick={() => addExercise(l)}><span><b>{l.name}</b><span className="meta">{l.category}</span></span><Icon name="plus" /></button></li>)}</ul>
  </>;
  return (
    <div className="pb" aria-busy={pending}>
      <fieldset disabled={pending} style={{border:0,padding:0,minWidth:0,margin:0,display:"grid",gap:16,gridTemplateColumns:"minmax(0,1fr)"}}>
      <header className="page-head">
        <div className="stack-sm" style={{ flex: "1 1 320px" }}>
          <p className="meta"><Link href="/coach/programs">תוכניות</Link> / {version ? <>גרסה מפורסמת אחרונה: <bdi className="num">{version}</bdi> · פרסום יוצר גרסה <bdi className="num">{version + 1}</bdi></> : template?"תוכנית חדשה · טיוטה לבדיקה":"תוכנית חדשה · טיוטה במכשיר עד הפרסום"}</p>
          <h1 className="sr-only">{isNewTitle(name)}</h1>
          <label className="sr-only" htmlFor="pname">שם התוכנית</label>
          <input id="pname" className="pb-title" value={name} onChange={(e) => { setChanged(true); setFound(null); setApproved(false); setReviewable(false); setName(e.target.value); setMsg(null); }} placeholder="שם התוכנית" maxLength={160} />
        </div>
        <div className="row">
          {template&&<div className="stack-sm">
            <p>טיוטה מוצעת · {draftRevision?"גרסה "+draftRevision:"טרם נשמרה"} · נדרשת בדיקת מאמנת</p>
            <button id="pb-draft" className="btn btn--quiet" onClick={storeDraft} disabled={pending}>שמירת טיוטה לבדיקה</button>
          </div>}
          {template && <label><input id="pb-approve" type="checkbox" disabled={!reviewable||pending} checked={approved} onChange={e=>setApproved(e.target.checked)} /> בדקתי את התרגילים והעומסים בטיוטה ואני מאשרת פרסום</label>}
          <div className="pb-bar">
            <button type="button" className="btn btn--accent pb-bar__add" onClick={() => { setAdded(0); setPicking(true); }}><Icon name="plus" />הוספת תרגיל</button>
            <button type="button" className="btn btn--primary" onClick={save} disabled={pending} data-needs={(original || template)&&!approved ? template&&!reviewable ? "pb-draft" : "pb-approve" : undefined} aria-describedby="pb-status">{pending ? "רגע…" : "פרסום"}</button>
          </div>
        </div>
      </header>

      {children && <Fold title={"שיוך, גרסאות וארכיון"}>{children}</Fold>}
      <Dialog.Root open={asking} onOpenChange={(next) => { if (!pending) setAsking(next); }}>
        <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content className="dialog dialog--sheet stack" dir="rtl" aria-describedby={undefined}>
            <Dialog.Title>פרסום ״<bdi>{name.trim()}</bdi>״</Dialog.Title>
            <p className="muted">{workouts.length === 1 ? "אימון אחד" : <><bdi className="num">{workouts.length}</bdi> אימונים</>} · גרסה <bdi className="num">{version + 1}</bdi></p>
            <div className="stack-sm pb-clients">
              <label htmlFor="clientq">למי לשייך? (רשות)</label>
              <input id="clientq" type="search" className="input" {...customers.input} />
              {customers.controls}
              <label className="sr-only" htmlFor="assign">שיוך אחרי פרסום</label>
              <select id="assign" className="select" disabled={pending} value={assignTo ?? ""} onChange={e=>setSelected(choices.find(c=>c.id===e.target.value) ?? null)}>
                <option value="">בלי שיוך עכשיו</option>
                {choices.map(c=><option key={c.id} value={c.id}>לשייך ל{c.name}</option>)}
              </select>
            </div>
            <div className="dialog-actions">
              <button type="button" className="btn btn--primary" disabled={pending} onClick={confirmPublish}>{pending ? "מפרסמת…" : `פרסום גרסה ${version + 1}`}</button>
              <Dialog.Close asChild><button type="button" className="btn btn--ghost" disabled={pending}>חזרה לעריכה</button></Dialog.Close>
            </div>
          </Dialog.Content></Dialog.Portal>
      </Dialog.Root>
      <Dialog.Root open={!!replacing} onOpenChange={(open) => { if (!open && !pending) setReplacing(null); }}>
        <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content className="dialog stack" dir="rtl">
            <Dialog.Title>פרסום והחלפת הגרסה הקודמת</Dialog.Title>
            <Dialog.Description className="muted">מה ישתנה אחרי האישור:</Dialog.Description>
            {replacing && <ImpactText impact={replacing} />}
            <div className="dialog-actions">
              <button type="button" className="btn btn--primary" disabled={pending} onClick={() => start(() => publish((replacing?.replaces ?? []).map((a) => a.id)))}>{pending ? "מפרסמת…" : "פרסום והחלפה"}</button>
              <button type="button" className="btn btn--ghost" disabled={pending} onClick={() => setReplacing(null)}>חזרה לעריכה</button>
            </div>
          </Dialog.Content></Dialog.Portal>
      </Dialog.Root>
      {version>0&&<Fold key={original?"on":"off"} open={!!original||reviewPage>1} title="שבוע הקלה (Deload)" value={suggestions.length?`${suggestions.length>20?"20+":suggestions.length} המלצות`:undefined}>
        {(reviewPage>1||suggestions.length>20)&&<nav className="row" aria-label="עמודי המלצות">
          {reviewPage>1&&<button className="btn" onClick={()=>router.replace("?review="+(reviewPage-1),{scroll:false})}>הקודם</button>}
          <span>המלצות · עמוד {reviewPage}</span>
          {suggestions.length>20&&<button className="btn" onClick={()=>router.replace("?review="+(reviewPage+1),{scroll:false})}>הבא</button>}
        </nav>}
        {suggestions.slice(0,20).map(s=><p key={s.id}>כדאי לשקול שבוע Deload עבור {s.name} · {s.reasons.join(" · ")}</p>)}
        {!original?<button className="btn btn--quiet" onClick={()=>{setOriginal(workouts);setApproved(false);setWorkouts(reducedVolume(workouts));}}>יצירת טיוטת Deload</button>:<>
          <p>טיוטה מקומית לעריכה · סט אחד פחות בכל תרגיל, עד למינימום המותר. בדקי את העומס ובחרי למי לשייך את הגרסה.</p>
          <label><input id="pb-approve" type="checkbox" checked={approved} onChange={e=>setApproved(e.target.checked)}/> בדקתי את הטיוטה ואני מאשרת פרסום Deload</label>
          <button className="btn btn--quiet" onClick={()=>{setWorkouts(original);setActive(0);setOriginal(null);}}>חזרה לתוכנית לפני ההפחתה</button>
        </>}
      </Fold>}
      {found && <div className="banner banner--info" role="status"><Icon name="info" /><div className="stack-sm">
        <span>נשמרו במכשיר הזה שינויים שלא פורסמו{found.name.trim() ? <> ב״<bdi>{found.name.trim()}</bdi>״</> : null}.</span>
        <span className="row"><button type="button" className="btn btn--sm btn--quiet" onClick={() => { const d = found; setActive(0); setName(d.name); setWorkouts(d.workouts); }}>המשך מהשינויים האלה</button>
          <button type="button" className="btn btn--sm btn--ghost" onClick={published}>מחיקה</button></span></div></div>}
      <div id="pb-status" aria-live="polite">
        {msg && <p className={`banner ${msg.kind === "ok" ? "banner--ok" : "banner--urgent"}`} role={msg.kind === "ok" ? "status" : "alert"}><Icon name={msg.kind === "ok" ? "check" : "alert"} />{msg.text}</p>}
      </div>

      <div className="pb-grid">
        <section className="stack" aria-label="מבנה האימונים">
          <div className="tabs" role="tablist" aria-label="אימונים בתוכנית">
            {workouts.map((x, i) => <button key={x.uid} role="tab" aria-selected={i === active} onClick={() => setActive(i)}>{"אימון\u00a0"}<bdi>{x.key}</bdi></button>)}
          </div>
          <button className="btn btn--sm btn--quiet" style={{ justifySelf: "start" }} onClick={() => { const key = nextKey(workouts); setWorkouts((a) => [...a, { uid: uid(), key, name: `אימון ${key}`, classification: "full_body", groups: [] }]); setActive(workouts.length); }}><Icon name="plus" size={16} /> הוספת אימון לתוכנית</button>

          {w && (
            <div className="panel stack" role="tabpanel">
              <Fold key={w.uid} className="fold--flat" title={w.name.trim() || "אימון בלי שם"} value={classifications.find(([v]) => v === w.classification)?.[1]} open={!w.name.trim()}><div className="pb-wmeta">
                <div className="field"><label htmlFor="wname">שם האימון</label><input id="wname" className="input" value={w.name} onChange={(e) => patchWorkout((x) => ({ ...x, name: e.target.value }))} maxLength={160} /></div>
                <div className="field"><label htmlFor="wclass">סיווג</label><select id="wclass" className="select" value={w.classification} onChange={(e) => patchWorkout((x) => ({ ...x, classification: e.target.value }))}>{classifications.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
                <div className="field"><label htmlFor="wkey">מזהה</label><input id="wkey" className="input ltr" value={w.key} onChange={(e) => patchWorkout((x) => ({ ...x, key: e.target.value.toUpperCase() }))} maxLength={16} /></div>
              </div>{workouts.length > 1 && <button type="button" className="btn btn--sm btn--ghost" style={{ justifySelf: "start" }} onClick={() => {
                if (w.groups.length && !window.confirm(`להסיר את אימון ${w.key} עם כל התרגילים שבו?`)) return;
                setWorkouts((all) => all.filter((_, i) => i !== active)); setActive(Math.max(0, active - 1)); setMsg(null);
              }}><Icon name="trash" size={16} />הסרת האימון</button>}</Fold>
              {w.groups.length === 0 && <div className="empty"><Icon name="dumbbell" size={28} /><h3>עדיין אין תרגילים</h3><p>מוסיפים תרגילים מהמאגר, והם נכנסים עם הסטים והמנוחה הקבועים שלך.</p></div>}

              {w.groups.map((g, gi) => {
                const gp = groupProblem(g);
                const tools = g.type !== "regular" || !!gp || g.exercises.some((e) => open.has(e.uid));
                return (
                  <section key={g.uid} className={`pb-group ${g.type !== "regular" ? "pb-group--linked" : ""}`} aria-label={`קבוצה ${gi + 1}: ${groupLabels[g.type]}`}>
                    {tools && <div className="pb-group__head">
                      <div className="row">
                        <span className="pb-group__n num">{gi + 1}</span>
                        <label className="sr-only" htmlFor={`gt-${g.uid}`}>סוג הקבוצה</label>
                        <select id={`gt-${g.uid}`} className="select pb-select" value={g.type} onChange={(e) => patchGroup(gi, (x) => ({ ...x, type: e.target.value as GroupType }))}>
                          {(Object.keys(groupLabels) as GroupType[]).map((t) => <option key={t} value={t}>{groupLabels[t]}</option>)}
                        </select>
                        <span className="meta">{groupRule[g.type]}</span>
                      </div>
                      <div className="row">
                        <button className="iconbtn" aria-label={`הזזת קבוצה ${gi + 1} למעלה`} onClick={() => patchWorkout((x) => ({ ...x, groups: move(x.groups, gi, -1) }))}><Icon name="up" /></button>
                        <button className="iconbtn" aria-label={`הזזת קבוצה ${gi + 1} למטה`} onClick={() => patchWorkout((x) => ({ ...x, groups: move(x.groups, gi, 1) }))}><Icon name="down" /></button>
                        {gi > 0 && <button className="btn btn--sm btn--ghost" onClick={() => patchWorkout((x) => { const prev = x.groups[gi - 1]; const merged: Group = { ...prev, type: prev.type === "regular" ? "superset" : prev.type, exercises: [...prev.exercises, ...g.exercises] }; return { ...x, groups: x.groups.filter((_, i) => i !== gi).map((y, i) => (i === gi - 1 ? merged : y)) }; })}><Icon name="link" size={16} />צירוף לקבוצה הקודמת</button>}
                      </div>
                    </div>}
                    {gp && <p className="pb-warn" role="note"><Icon name="info" size={16} />{gp}</p>}
                    {g.exercises.map((e, ei) => (
                      <ExerciseCard key={e.uid} e={e} open={open.has(e.uid)} toggle={() => toggle(e.uid)} change={(fn) => patchExercise(gi, ei, fn)} extra={() => prescribed(prefs, accessory)[0]} tools={<>
                            {g.exercises.length > 1 && <><button className="iconbtn" aria-label={`הזזת ${e.name} למעלה בקבוצה`} onClick={() => patchGroup(gi, (x) => ({ ...x, exercises: move(x.exercises, ei, -1) }))}><Icon name="up" /></button><button className="iconbtn" aria-label={`פיצול ${e.name} לקבוצה נפרדת`} onClick={() => patchWorkout((x) => { const grp = x.groups[gi]; const rest = grp.exercises.filter((_, i) => i !== ei); const groups = [...x.groups]; groups.splice(gi, 1, { ...grp, exercises: rest }, { uid: uid(), type: "regular", exercises: [e] }); return { ...x, groups }; })}><Icon name="x" /></button></>}
                            <button className="iconbtn" aria-label={`הסרת ${e.name}`} onClick={() => patchWorkout((x) => ({ ...x, groups: x.groups.map((y, i) => (i === gi ? { ...y, exercises: y.exercises.filter((_, j) => j !== ei) } : y)).filter((y) => y.exercises.length) }))}><Icon name="trash" /></button>
                      </>} />
                    ))}
                  </section>
                );
              })}
            </div>
          )}
          {problems.length > 0 && (
            <div className="banner banner--warn" role="note"><Icon name="info" /><div><b>לפני פרסום:</b><ul style={{ margin: "4px 0 0", paddingInlineStart: 18 }}>{problems.slice(0, 6).map((p) => <li key={p}>{p}</li>)}</ul></div></div>
          )}
        </section>

        {narrow ? <Dialog.Root open={picking} onOpenChange={setPicking}><Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content className="dialog dialog--sheet pb-sheet" dir="rtl" aria-describedby={undefined}>
            <div className="spread"><Dialog.Title>הוספת תרגילים</Dialog.Title><Dialog.Close asChild><button type="button" className="btn btn--sm btn--primary">{added ? `סיום · נוספו ${added}` : "סגירה"}</button></Dialog.Close></div>
            <p className="sr-only" role="status">{added ? `נוספו ${added} תרגילים` : ""}</p>
            {shelf}
          </Dialog.Content></Dialog.Portal></Dialog.Root>
          : <aside className="panel pb-lib" aria-labelledby="lib-t"><h2 id="lib-t">מאגר תרגילים</h2>{shelf}</aside>}
      </div>
      </fieldset>
    </div>
  );
}

/** The first free letter: after a removal the number of workouts no longer says which one that is. */
const nextKey = (all: Workout[]) => Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i)).find((k) => !all.some((x) => x.key === k)) ?? `W${all.length + 1}`;
const isNewTitle = (name: string) => (name.trim() ? `עריכת תוכנית: ${name.trim()}` : "תוכנית חדשה");
