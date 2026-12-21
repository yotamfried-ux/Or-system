"use client";
import {Notice} from "@/components/collection/notice";
import type {CollectionNotice} from "@/server/collection";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { acceptTerms, saveOnboarding } from "./actions";
import { HealthForm } from "@/components/health/health-form";
import type { HealthContent, TermsContent } from "@/lib/onboarding";

type Draft = Record<string, unknown>;
import intake from "@/content/intake.json";
import termsV2 from "@/content/terms-v2.json";
import { localDate } from "@/lib/dates";
const {background:b,training:t,identity:a}=intake;
const goals:[string,string][]=[["composition",b[5]],["weight",b[6]],["performance",b[7]],["habits",b[8]]];
const levels:[string,string][]=[["beginner",t[2]],["returning",t[3]],["intermediate",t[4]],["advanced",t[5]]];
const locations:[string,string][]=[["studio",t[18]],["gym",t[19]],["home",t[20]],["hybrid",t[21]]];
const tiers:[string,string][]=[["basic",a[7]],["premium",a[8]],["personal","PRIVATE · אימונים אישיים"],["group","SHARED · אימונים קבוצתיים"]];
export function Wizard({ onboardingNotice,healthNotice,initial, revision: rev0, assignedTier, health, healthDone, clearanceState, termsByTier, termsDone }: { onboardingNotice:CollectionNotice|null;healthNotice:CollectionNotice|null;initial: Draft; revision: number; assignedTier: string | null; health: HealthContent | null; healthDone: boolean; clearanceState:string|null; termsByTier: Record<string, TermsContent | null>; termsDone: boolean }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [step, setStep] = useState<1 | 2 | 3>(1); const [rev, setRev] = useState(rev0);
  const [d, setD] = useState<Draft>({ ...initial, tier: assignedTier ?? initial.tier ?? "" });
  const [hDone, setHDone] = useState(healthDone); const [tDone, setTDone] = useState(termsDone);
  const [sig, setSig] = useState(String(initial.full_name ?? "")); const [err, setErr] = useState<string | null>(null);
  const [saved,setSaved]=useState(false);
  const [clearance,setClearance]=useState(clearanceState);
  const section=useRef<HTMLDivElement>(null);
  const previous=useRef(step);
  useEffect(()=>{
    if(previous.current!==step) {
      section.current?.querySelector("h2")?.focus();
      previous.current=step;
    }
  },[step]);
  const set = (k: string, v: unknown) => {setSaved(false);setD(old=>({ ...old, [k]: v }));};
  const arr = (k: string) => (d[k] as string[] | undefined) ?? [];
  const toggle = (k: string, v: string) => set(k, arr(k).includes(v) ? arr(k).filter((x) => x !== v) : [...arr(k), v].slice(0, 4));
  const txt = (k: string, label: string, opts: { area?: boolean; type?: string; required?: boolean; mode?: "numeric"; hint?: string } = {}) => (
    <div className="field"><label htmlFor={`ob-${k}`}>{label}{opts.required === false && <span className="meta"> (רשות)</span>}</label>
      {opts.hint && <span className="hint" id={`ob-${k}-hint`}>{opts.hint}</span>}
      {opts.area ? <textarea id={`ob-${k}`} aria-describedby={opts.hint ? `ob-${k}-hint` : undefined} className="textarea" maxLength={4000} value={String(d[k] ?? "")} onChange={(e) => set(k, e.target.value)} />
        : <input id={`ob-${k}`} className="input" type={opts.type ?? "text"} inputMode={opts.mode} value={String(d[k] ?? "")} onChange={(e) => set(k, e.target.value)} />}</div>
  );
  const terms = termsByTier[String(d.tier)] ?? null;
  // Mirrors the server's completion check (save_onboarding_v1: onboarding_fields_required) so gaps surface on this step, not at the end.
  const required: [string, string][] = [["full_name", "שם מלא"],  ["email", "אימייל"], ["phone", "טלפון"], ["city", "עיר"], ["preferred_address", "איך לפנות אליך"], ["tier", "מסלול"], ["motivation", "מה הביא אותך עכשיו"], ["daily_routine", "איך נראה שבוע רגיל"], ["previous_experience", "ניסיון קודם"], ["workouts_per_week", "אימונים בשבוע"], ["workout_minutes", "אורך אימון"], ["training_location", "איפה נוח להתאמן"]];
  const saveDetails = (advance=true) => start(async () => { setErr(null);setSaved(false);
    if(d.birth_date && d.age_years!==null && d.age_years!==undefined && String(d.age_years).trim()) {
      setErr("יש להזין תאריך לידה או גיל, רק אחד מהשניים."); return;
    }
    if(!d.birth_date && d.age_years!=null && String(d.age_years)!=="" && (!/^\d{1,3}$/.test(String(d.age_years)) || Number(d.age_years)>130)) {
      setErr("יש להזין גיל בשנים שלמות."); return;
    }
    const missing = required.filter(([k]) => !String(d[k] ?? "").trim()).map(([, l]) => l);
    if(!d.birth_date && !String(d.age_years??"").trim()) missing.push("גיל או תאריך לידה");
    if (!arr("goal_choices").length) missing.push("מטרות"); if (!arr("training_levels").length) missing.push("ניסיון באימונים");
    if (advance && missing.length) { setErr(`חסר: ${missing.join(", ")}.`); return; }
    const patch: Draft = { full_name:d.full_name, birth_date:d.birth_date||null, age_years:d.birth_date ? null : d.age_years === "" || d.age_years == null ? null : Number(d.age_years), email: d.email, phone: d.phone, preferred_address: d.preferred_address, city: d.city, tier: d.tier || null,
      motivation: d.motivation, daily_routine: d.daily_routine, previous_experience: d.previous_experience, training_levels: arr("training_levels"), workouts_per_week: Number(d.workouts_per_week) || null,
      workout_minutes: Number(d.workout_minutes) || null, training_location: d.training_location || null, equipment: String(d.equipment_text ?? (arr("equipment").join(", "))).split(",").map((x) => x.trim()).filter(Boolean), goal_choices:arr("goal_choices"), priorities:d.priorities, success_criteria:d.success_criteria, consistency:d.consistency, body_focus:d.body_focus,
      goals:[...new Set(arr("goal_choices").map(k=>k==="performance"?"strength":k==="habits"?"health":"body_composition"))], exercise_preferences: d.exercise_preferences ?? null };
    for(const [key,value] of Object.entries(patch)) {
      if(typeof value==="string") patch[key]=value.trim()||null;
      if(Array.isArray(value)&&!value.length) patch[key]=null;
    }
    const r = await saveOnboarding(rev, patch, false);
    if (!r.ok) {setErr(r.message);return;}
    setRev(r.data.revision);
    if(!advance) {setSaved(true);return;}
    setSig(String(d.full_name ?? ""));setStep(2);
  });
  const finish = () => start(async () => { setErr(null); const r = await saveOnboarding(rev, {}, true); if (!r.ok) { setErr(r.message); return; } router.push("/app"); router.refresh(); });
  return (
    <div ref={section} className="stack" style={{ gap: 16 }}>
      <ol className="ob-steps" aria-label="שלבי ההצטרפות">{["פרטים ומטרות", "הצהרת בריאות", "תקנון וסיום"].map((l, i) => <li key={l} aria-current={step === i + 1 ? "step" : undefined} className={step > i + 1 ? "is-done" : ""}><span className="num">{i + 1}</span>{l}</li>)}</ol>
      {err && <p className="banner banner--urgent" role="alert">{err}</p>}
      {step === 1 && (
        <Notice notice={onboardingNotice}><form className="panel stack" onSubmit={(e) => { e.preventDefault(); saveDetails(); }}>
          <fieldset disabled={pending} className="stack ob-fields">
          <h2 className="ob-h" tabIndex={-1}>{a[0]}</h2>
          <p>שדות רשות מסומנים. לתאריך לידה ולגיל מספיק למלא אחד מהם.</p>
          <div className="ob-grid">{txt("full_name",a[1])}{txt("birth_date","תאריך לידה",{type:"date"})}{txt("age_years", "גיל (במקום תאריך לידה)", { mode: "numeric" })}{txt("email",a[4], { type: "email" })}{txt("phone",a[3], { type: "tel" })}{txt("city",a[5])}{txt("preferred_address", "איך לפנות אליך? (את / אתה / בשם)")}</div>
          <div className="field"><label htmlFor="ob-tier">{a[6]}</label><select id="ob-tier" className="select" value={String(d.tier ?? "")} disabled={!!assignedTier} onChange={(e) => {set("tier", e.target.value);setTDone(false);}}><option value="">בחירה</option>{tiers.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>{assignedTier && <span className="meta">המסלול נקבע עם אור.</span>}</div>
          <h2 className="ob-h">{b[0]}</h2>
          {(d.tier==="personal"||d.tier==="group")&&<p>{a[9]}</p>}
          {txt("motivation",b[1],{area:true})}{txt("daily_routine",b[2],{area:true})}{txt("previous_experience",b[3],{area:true})}
          <fieldset className="hf-q"><legend>{b[4]}</legend><div className="choices">{goals.map(([k, l]) => <label key={k} className="choice"><input type="checkbox" checked={arr("goal_choices").includes(k)} onChange={() => toggle("goal_choices", k)} /><span>{l}</span></label>)}</div></fieldset>
          {txt("priorities",b[9].replaceAll("_",""),{area:true,required:false})}{txt("success_criteria",b[10],{area:true,required:false})}
          {txt("consistency",b[11],{area:true,required:false})}
          <h2 className="ob-h">{t[0]}</h2>
          <fieldset className="hf-q"><legend>{t[1]}</legend><div className="choices">{levels.map(([k, l]) => <label key={k} className="choice"><input type="checkbox" checked={arr("training_levels").includes(k)} onChange={() => toggle("training_levels", k)} /><span>{l}</span></label>)}</div></fieldset>
          <div className="ob-grid">
            <div className="field"><label htmlFor="ob-wpw">{t[6]}</label><select id="ob-wpw" className="select" value={String(d.workouts_per_week ?? "")} onChange={(e) => set("workouts_per_week", e.target.value)}><option value="">בחירה</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n===5?"5+":n}</option>)}</select></div>
            <div className="field"><label htmlFor="ob-min">{t[12]}</label><select id="ob-min" className="select" value={String(d.workout_minutes ?? "")} onChange={(e) => set("workout_minutes", e.target.value)}><option value="">בחירה</option>{[30, 45, 60, 75].map((n) => <option key={n} value={n}>{n} דקות</option>)}</select></div>
            <div className="field"><label htmlFor="ob-loc">{t[17]}</label><select id="ob-loc" className="select" value={String(d.training_location ?? "")} onChange={(e) => set("training_location", e.target.value)}><option value="">בחירה</option>{locations.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          </div>
          {txt("equipment_text",t[22].replaceAll("_",""),{area:true,required:false})}
          {txt("exercise_preferences",t[23],{area:true,required:false})}{txt("body_focus",t[24],{area:true,required:false})}
          </fieldset>
          <div className="row" style={{flexWrap:"wrap"}}>
            <button className="btn btn--primary" disabled={pending}>{pending ? "שומר…" : "שמירה והמשך"}</button>
            <button type="button" className="btn btn--quiet" disabled={pending} onClick={()=>saveDetails(false)}>שמירת טיוטה</button>
          </div>
          {saved&&<p role="status">הטיוטה נשמרה. אפשר לחזור אליה בהתחברות הבאה.</p>}
        </form></Notice>
      )}
      {step === 2 && (
        <section className="panel stack" aria-labelledby="hf-t"><h2 tabIndex={-1} id="hf-t" className="ob-h">הצהרת בריאות</h2>
          {hDone ? <p className="banner banner--ok" role="status">יש הצהרת בריאות בתוקף.</p> : health ? <Notice notice={healthNotice}><HealthForm content={health} defaultName={sig} onDone={(required) => {setClearance(required?"clearance_required":null);setHDone(true);}} /></Notice> : <p className="banner banner--info">אין כרגע נוסח הצהרה מאושר. אי אפשר להשלים את ההצטרפות עד לאישור הנוסח.</p>}
          {hDone&&<ClearanceNotice state={clearance}/>}
          <div className="row"><button className="btn btn--primary" disabled={!hDone} onClick={() => setStep(3)}>המשך לתקנון</button><button className="btn btn--quiet" onClick={() => setStep(1)}>חזרה לפרטים</button></div>
        </section>
      )}
      {step === 3 && (
        <section className="panel stack" aria-labelledby="tr-t"><h2 tabIndex={-1} id="tr-t" className="ob-h">תקנון</h2>
          {!terms ? <p className="banner banner--info">אין תקנון מאושר למסלול שנבחר.</p> : <>
            <h3 style={{ fontSize: 17 }}>{terms.title.replace(/\s*\(V2\)/, "")}</h3><div className="ob-terms" role="region" aria-label="נוסח התקנון" tabIndex={0}>{terms.text}</div>{terms.disclaimer && <p className="meta">{terms.disclaimer}</p>}
            {tDone ? <p className="banner banner--ok" role="status">התקנון אושר.</p> : <form className="stack" onSubmit={(e) => { e.preventDefault(); start(async () => { setErr(null); const r = await acceptTerms(terms.id, sig); if (r.ok) setTDone(true); else setErr(r.message); }); }}>
              <label><input type="checkbox" required disabled={pending}/> {terms.title.includes("V2")?termsV2.agreement:"קראתי את התקנון המוצג ואני מסכימ/ה לתנאיו."}</label>
              <span>תאריך חתימה · {localDate(new Date())}</span>
              <div className="field"><label htmlFor="tr-sig">חתימה: שם מלא</label><input id="tr-sig" maxLength={200} disabled={pending} className="input" value={sig} onChange={(e) => setSig(e.target.value)} required /></div>
              <button className="btn btn--quiet" style={{ justifySelf: "start" }} disabled={pending}>קראתי ומאשר/ת את התקנון</button></form>}
          </>}
          <ClearanceNotice state={clearance}/>
          <details className="stack"><summary>{intake.next[0]}</summary>
            {intake.next.slice(1).map((line,i)=><p key={i} style={{marginBlock:10}}>{/^\d/.test(line)?<b>{line}</b>:line}</p>)}
          </details>
          <div className="row"><button className="btn btn--primary" disabled={!tDone || pending} onClick={finish}>{pending ? "מסיים…" : "סיום והתחלה"}</button><button className="btn btn--quiet" onClick={() => setStep(2)}>חזרה</button></div>
        </section>
      )}
    </div>
  );
}


function ClearanceNotice({state}:{state:string|null}) {
  if(state==="clearance_under_review") return <p role="status">האישור הרפואי ממתין לבדיקה. השלמת השאלון אינה אישור להתחלת אימונים.</p>;
  if(state!=="clearance_required"&&state!=="clearance_expired") return null;
  return <p role="status" className="banner banner--info">נדרש אישור רפואי בתוקף לפני תחילת האימונים. אפשר להשלים את השאלון ולעקוב אחר מצב האישור באזור החשבון.</p>;
}
