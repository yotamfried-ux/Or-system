"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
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
export function Wizard({ initial, revision: rev0, assignedTier, health, healthDone, termsByTier, termsDone }: { initial: Draft; revision: number; assignedTier: string | null; health: HealthContent | null; healthDone: boolean; termsByTier: Record<string, TermsContent | null>; termsDone: boolean }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [step, setStep] = useState<1 | 2 | 3>(1); const [rev, setRev] = useState(rev0);
  const [d, setD] = useState<Draft>({ ...initial, tier: assignedTier ?? initial.tier ?? "" });
  const [hDone, setHDone] = useState(healthDone); const [tDone, setTDone] = useState(termsDone);
  const [sig, setSig] = useState(String(initial.full_name ?? "")); const [err, setErr] = useState<string | null>(null);
  const set = (k: string, v: unknown) => setD({ ...d, [k]: v });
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
  const saveDetails = () => start(async () => { setErr(null);
    const missing = required.filter(([k]) => !String(d[k] ?? "").trim()).map(([, l]) => l);
    if(!d.birth_date && !d.age_years) missing.push("גיל או תאריך לידה");
    if (!arr("goal_choices").length) missing.push("מטרות"); if (!arr("training_levels").length) missing.push("ניסיון באימונים");
    if (missing.length) { setErr(`חסר: ${missing.join(", ")}.`); return; }
    const patch: Draft = { full_name:d.full_name, birth_date:d.birth_date||null, age_years:d.birth_date ? null : d.age_years === "" || d.age_years == null ? null : Number(d.age_years), email: d.email, phone: d.phone, preferred_address: d.preferred_address, city: d.city, tier: d.tier || null,
      motivation: d.motivation, daily_routine: d.daily_routine, previous_experience: d.previous_experience, training_levels: arr("training_levels"), workouts_per_week: Number(d.workouts_per_week) || null,
      workout_minutes: Number(d.workout_minutes) || null, training_location: d.training_location || null, equipment: String(d.equipment_text ?? (arr("equipment").join(", "))).split(",").map((x) => x.trim()).filter(Boolean), goal_choices:arr("goal_choices"), priorities:d.priorities, success_criteria:d.success_criteria, consistency:d.consistency, body_focus:d.body_focus,
      goals:[...new Set(arr("goal_choices").map(k=>k==="performance"?"strength":k==="habits"?"health":"body_composition"))], exercise_preferences: d.exercise_preferences ?? null };
    const r = await saveOnboarding(rev, patch, false); if (!r.ok) { setErr(r.message); return; } setRev(r.data.revision); setSig(String(d.full_name ?? "")); setStep(2); });
  const finish = () => start(async () => { setErr(null); const r = await saveOnboarding(rev, {}, true); if (!r.ok) { setErr(r.message); return; } router.push("/app"); router.refresh(); });
  return (
    <div className="stack" style={{ gap: 16 }}>
      <ol className="ob-steps" aria-label="שלבי ההצטרפות">{["פרטים ומטרות", "הצהרת בריאות", "תקנון וסיום"].map((l, i) => <li key={l} aria-current={step === i + 1 ? "step" : undefined} className={step > i + 1 ? "is-done" : ""}><span className="num">{i + 1}</span>{l}</li>)}</ol>
      {err && <p className="banner banner--urgent" role="alert">{err}</p>}
      {step === 1 && (
        <form className="panel stack" onSubmit={(e) => { e.preventDefault(); saveDetails(); }}>
          <h2 className="ob-h">{a[0]}</h2>
          <div className="ob-grid">{txt("full_name",a[1])}{txt("birth_date","תאריך לידה",{type:"date"})}{txt("age_years", "גיל (במקום תאריך לידה)", { mode: "numeric" })}{txt("email",a[4], { type: "email" })}{txt("phone",a[3], { type: "tel" })}{txt("city",a[5])}{txt("preferred_address", "איך לפנות אליך? (את / אתה / בשם)")}</div>
          <div className="field"><label htmlFor="ob-tier">{a[6]}</label><select id="ob-tier" className="select" value={String(d.tier ?? "")} disabled={!!assignedTier} onChange={(e) => {set("tier", e.target.value);setTDone(false);}}><option value="">בחירה</option>{tiers.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>{assignedTier && <span className="meta">המסלול נקבע עם אור.</span>}</div>
          <h2 className="ob-h">{b[0]}</h2>
          {(d.tier==="personal"||d.tier==="group")&&<p>{a[9]}</p>}
          {txt("motivation",b[1],{area:true})}{txt("daily_routine",b[2],{area:true})}{txt("previous_experience",b[3],{area:true})}
          <fieldset className="hf-q"><legend>{b[4]}</legend><div className="choices">{goals.map(([k, l]) => <label key={k} className="choice"><input type="checkbox" checked={arr("goal_choices").includes(k)} onChange={() => toggle("goal_choices", k)} /><span>{l}</span></label>)}</div></fieldset>
          {txt("priorities",b[9].replaceAll("_",""),{area:true})}{txt("success_criteria",b[10],{area:true})}
          {txt("consistency",b[11],{area:true})}
          <h2 className="ob-h">{t[0]}</h2>
          <fieldset className="hf-q"><legend>{t[1]}</legend><div className="choices">{levels.map(([k, l]) => <label key={k} className="choice"><input type="checkbox" checked={arr("training_levels").includes(k)} onChange={() => toggle("training_levels", k)} /><span>{l}</span></label>)}</div></fieldset>
          <div className="ob-grid">
            <div className="field"><label htmlFor="ob-wpw">{t[6]}</label><select id="ob-wpw" className="select" value={String(d.workouts_per_week ?? "")} onChange={(e) => set("workouts_per_week", e.target.value)}><option value="">בחירה</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n===5?"5+":n}</option>)}</select></div>
            <div className="field"><label htmlFor="ob-min">{t[12]}</label><select id="ob-min" className="select" value={String(d.workout_minutes ?? "")} onChange={(e) => set("workout_minutes", e.target.value)}><option value="">בחירה</option>{[30, 45, 60, 75].map((n) => <option key={n} value={n}>{n} דקות</option>)}</select></div>
            <div className="field"><label htmlFor="ob-loc">{t[17]}</label><select id="ob-loc" className="select" value={String(d.training_location ?? "")} onChange={(e) => set("training_location", e.target.value)}><option value="">בחירה</option>{locations.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          </div>
          {txt("equipment_text",t[22].replaceAll("_",""),{area:true,required:false})}
          {txt("exercise_preferences",t[23],{area:true,required:false})}{txt("body_focus",t[24],{area:true})}
          <button className="btn btn--primary" style={{ justifySelf: "start" }} disabled={pending}>{pending ? "שומר…" : "שמירה והמשך"}</button>
        </form>
      )}
      {step === 2 && (
        <section className="panel stack" aria-labelledby="hf-t"><h2 id="hf-t" className="ob-h">הצהרת בריאות</h2>
          {hDone ? <p className="banner banner--ok" role="status">יש הצהרת בריאות בתוקף.</p> : health ? <HealthForm content={health} defaultName={sig} onDone={() => setHDone(true)} /> : <p className="banner banner--info">אין כרגע נוסח הצהרה מאושר. אי אפשר להשלים את ההצטרפות עד לאישור הנוסח.</p>}
          <div className="row"><button className="btn btn--primary" disabled={!hDone} onClick={() => setStep(3)}>המשך לתקנון</button><button className="btn btn--quiet" onClick={() => setStep(1)}>חזרה לפרטים</button></div>
        </section>
      )}
      {step === 3 && (
        <section className="panel stack" aria-labelledby="tr-t"><h2 id="tr-t" className="ob-h">תקנון</h2>
          {!terms ? <p className="banner banner--info">אין תקנון מאושר למסלול שנבחר.</p> : <>
            <h3 style={{ fontSize: 17 }}>{terms.title.replace(/\s*\(V2\)/, "")}</h3><div className="ob-terms">{terms.text}</div>{terms.disclaimer && <p className="meta">{terms.disclaimer}</p>}
            {tDone ? <p className="banner banner--ok" role="status">התקנון אושר.</p> : <form className="stack" onSubmit={(e) => { e.preventDefault(); start(async () => { setErr(null); const r = await acceptTerms(terms.id, sig); if (r.ok) setTDone(true); else setErr(r.message); }); }}>
              {terms.title.includes("V2")&&<label><input type="checkbox" required/> {termsV2.agreement}</label>}
              <span>תאריך חתימה · {localDate(new Date())}</span>
              <div className="field"><label htmlFor="tr-sig">חתימה: שם מלא</label><input id="tr-sig" className="input" value={sig} onChange={(e) => setSig(e.target.value)} required /></div>
              <button className="btn btn--quiet" style={{ justifySelf: "start" }} disabled={pending}>קראתי ומאשר/ת את התקנון</button></form>}
          </>}
          <details className="stack"><summary>{intake.next[0]}</summary>
            {intake.next.slice(1).map((line,i)=><p key={i} style={{marginBlock:10}}>{/^\d/.test(line)?<b>{line}</b>:line}</p>)}
          </details>
          <div className="row"><button className="btn btn--primary" disabled={!tDone || pending} onClick={finish}>{pending ? "מסיים…" : "סיום והתחלה"}</button><button className="btn btn--quiet" onClick={() => setStep(2)}>חזרה</button></div>
        </section>
      )}
    </div>
  );
}
