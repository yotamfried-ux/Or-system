"use client";
import { guideTo } from "@/components/required-guide";
import {Notice} from "@/components/collection/notice";
import type {CollectionNotice} from "@/server/collection";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { acceptTerms, saveOnboarding } from "./actions";
import { HealthForm } from "@/components/health/health-form";
import type { HealthContent, TermsContent } from "@/lib/onboarding";

type Draft = Record<string, unknown>;
import intake from "@/content/intake.json";
import { BirthDate } from "@/components/birth-date/birth-date";
import { ageOn, formatShortDate } from "@/lib/dates";
// Only part א of the client's intake document is asked here. Or covers background and preferences (ב, ג) by phone.
const {identity:a}=intake;
const tiers:[string,string][]=[["basic",a[7]],["premium",a[8]],["personal","PRIVATE · אימונים אישיים"],["group","SHARED · אימונים קבוצתיים"]];
export function Wizard({ signOnly, onboardingNotice,healthNotice,initial, revision: rev0, assignedTier, health, healthDone, clearanceState, termsByTier, termsDone }: { signOnly: boolean; onboardingNotice:CollectionNotice|null;healthNotice:CollectionNotice|null;initial: Draft; revision: number; assignedTier: string | null; health: HealthContent | null; healthDone: boolean; clearanceState:string|null; termsByTier: Record<string, TermsContent | null>; termsDone: boolean }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [step, setStep] = useState<1 | 2 | 3>(!signOnly ? 1 : healthDone ? 3 : 2); const [rev, setRev] = useState(rev0);
  const [d, setD] = useState<Draft>({ ...initial, tier: assignedTier ?? initial.tier ?? "" });
  const [hDone, setHDone] = useState(healthDone); const [tDone, setTDone] = useState(termsDone);
  const [sig, setSig] = useState(String(initial.full_name ?? "")); const [err, setErr] = useState<string | null>(null);
  const [saved,setSaved]=useState(false);
  // A refused entry: the form leads to its field and says there what is wrong.
  const [bad,setBad]=useState<{field:string;text:string}|null>(null);
  const [clearance,setClearance]=useState(clearanceState);
  const section=useRef<HTMLDivElement>(null);
  const previous=useRef(step);
  useEffect(()=>{
    if(previous.current!==step) {
      section.current?.querySelector("h2")?.focus();
      previous.current=step;
    }
  },[step]);
  useEffect(()=>{
    if(!bad||pending||step!==1) return;
    guideTo(document.getElementById(`ob-${bad.field}`),bad.text);
    setBad(null);
  },[bad,pending,step]);
  const refused = (r: {message:string;field?:string}) => {
    if(!r.field) {setErr(r.message);return;}
    setStep(1);setBad({field:r.field,text:r.message});
  };
  const set = (k: string, v: unknown) => {setSaved(false);setD(old=>({ ...old, [k]: v }));};
  const txt = (k: string, label: string, type = "text", hint = "") => (
    <div className="field"><label htmlFor={`ob-${k}`}>{label}</label>
      <input id={`ob-${k}`} required className="input" type={type} aria-describedby={hint ? `ob-${k}-hint` : undefined} value={String(d[k] ?? "")} onChange={(e) => set(k, e.target.value)} />{hint && <span id={`ob-${k}-hint`} className="hint">{hint}</span>}</div>
  );
  const terms = termsByTier[String(d.tier)] ?? null;
  // Mirrors the server's completion check (save_onboarding_v1: onboarding_fields_required) so gaps surface on this step, not at the end.
  const required = ["full_name", "birth_date", "email", "phone", "city", "preferred_address", "tier"];
  const saveDetails = (advance=true) => start(async () => { setErr(null);setSaved(false);
    const age=d.birth_date ? ageOn(String(d.birth_date)) : null;
    if(d.birth_date && (age===null || age>130)) { setBad({field:"birth_date",text:"תאריך הלידה לא תקין. כדאי לבדוק את היום, החודש והשנה."}); return; }
    const missing = required.filter((k) => !String(d[k] ?? "").trim());
    if (advance && missing.length) { setBad({field:missing[0],text:"שדה חובה"}); return; }
    const patch: Draft = { full_name:d.full_name, birth_date:d.birth_date||null, age_years:null, email: d.email, phone: d.phone, preferred_address: d.preferred_address, city: d.city, tier: d.tier || null };
    for(const [key,value] of Object.entries(patch)) {
      if(typeof value==="string") patch[key]=value.trim()||null;
    }
    const r = await saveOnboarding(rev, patch, false);
    if (!r.ok) {refused(r);return;}
    setRev(r.data.revision);
    if(!advance) {setSaved(true);return;}
    setSig(String(d.full_name ?? ""));setStep(2);
  });
  const finish = () => start(async () => { setErr(null); if (!signOnly) { const r = await saveOnboarding(rev, {}, true); if (!r.ok) { refused(r); return; } } router.push("/app"); router.refresh(); });
  return (
    <div ref={section} className="stack" style={{ gap: 16 }}>
      <ol className="ob-steps" aria-label="שלבי ההצטרפות">{["פרטים אישיים", "הצהרת בריאות", "תקנון וסיום"].map((l, i) => <li key={l} aria-current={step === i + 1 ? "step" : undefined} className={step > i + 1 && (i !== 1 || hDone) ? "is-done" : ""}><span className="num">{i + 1}</span>{l}</li>)}</ol>
      {err && <p className="banner banner--urgent" role="alert">{err}</p>}
      {step === 1 && (
        <Notice notice={onboardingNotice}><form className="panel stack" onSubmit={(e) => { e.preventDefault(); saveDetails(); }}>
          <fieldset disabled={pending} className="stack ob-fields">
          <h2 className="ob-h" tabIndex={-1}>{a[0].replace(/^.*: /, "")}</h2>
          <p className="req-key"><b aria-hidden="true">*</b> שדה חובה</p>
          <div className="ob-grid">{txt("full_name",a[1])}<BirthDate id="ob-birth_date" required value={String(d.birth_date??"")} onChange={v=>set("birth_date",v)}/>{txt("email",a[4], "email")}{txt("phone",a[3], "tel")}{txt("city",a[5])}{txt("preferred_address", "איך לקרוא לך?", "text", "השם שבו אור והאפליקציה יפנו אליך")}</div>
          <div className="field"><label htmlFor="ob-tier">{a[6]}</label><select id="ob-tier" required className="select" value={String(d.tier ?? "")} disabled={!!assignedTier} onChange={(e) => {set("tier", e.target.value);setTDone(false);}}><option value="">בחירה</option>{tiers.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>{assignedTier && <span className="meta">המסלול נקבע עם אור.</span>}</div>
          </fieldset>
          <div className="row" style={{flexWrap:"wrap"}}>
            <button className="btn btn--primary" disabled={pending}>{pending ? "שומר…" : "שמירה והמשך"}</button>
            <button type="button" className="btn btn--quiet" disabled={pending} onClick={()=>saveDetails(false)}>שמירת טיוטה</button>
          </div>
          {saved&&<p role="status">הטיוטה נשמרה. אפשר לחזור אליה בהתחברות הבאה.</p>}
        </form></Notice>
      )}
      {step === 2 && (
        <section id="ob-health" className="panel stack" aria-labelledby="hf-t"><h2 tabIndex={-1} id="hf-t" className="ob-h">הצהרת בריאות</h2>
          {hDone ? <p className="banner banner--ok" role="status">יש הצהרת בריאות בתוקף.</p> : health ? <Notice notice={healthNotice}><HealthForm content={health} defaultName={sig} onDone={(required) => {setClearance(required?"clearance_required":null);setHDone(true);}} /></Notice> : <p className="banner banner--info">הצהרת הבריאות עוד לא מוכנה, ואפשר להמשיך בלעדיה. כשהיא תהיה מוכנה, נבקש ממך לחתום עליה.</p>}
          {hDone&&<ClearanceNotice state={clearance}/>}
          <div className="row"><button className="btn btn--primary" data-needs={hDone || !health ? undefined : "ob-health"} onClick={() => setStep(3)}>המשך לתקנון</button>{!signOnly && <button className="btn btn--quiet" onClick={() => setStep(1)}>חזרה לפרטים</button>}</div>
        </section>
      )}
      {step === 3 && (
        <section id="ob-terms" className="panel stack" aria-labelledby="tr-t"><h2 tabIndex={-1} id="tr-t" className="ob-h">תקנון</h2>
          {!terms ? <p className="banner banner--info">התקנון של המסלול הזה עוד לא מוכן, ואפשר לסיים בלעדיו. כשהוא יהיה מוכן, נבקש ממך לאשר אותו.</p> : <>
            <h3 style={{ fontSize: 17 }}>{terms.title.replace(/\s*\(V2\)/, "")}</h3><div className="ob-terms" role="region" aria-label="נוסח התקנון" tabIndex={0}>{terms.text}</div>{terms.disclaimer && <p className="meta">{terms.disclaimer}</p>}
            {tDone ? <p className="banner banner--ok" role="status">התקנון אושר.</p> : <form className="stack" onSubmit={(e) => { e.preventDefault(); start(async () => { setErr(null); const r = await acceptTerms(terms.id, sig); if (r.ok) setTDone(true); else setErr(r.message); }); }}>
              <label><input type="checkbox" required disabled={pending}/> {terms.agreement ?? "קראתי את התקנון המוצג ואני מסכימ/ה לתנאיו."}</label>
              <span>תאריך חתימה · <bdi>{formatShortDate(new Date())}</bdi></span>
              <div className="field"><label htmlFor="tr-sig">חתימה: שם מלא</label><input id="tr-sig" maxLength={200} disabled={pending} className="input" value={sig} onChange={(e) => setSig(e.target.value)} required /></div>
              <button className="btn btn--quiet" style={{ justifySelf: "start" }} disabled={pending}>קראתי ומאשר/ת את התקנון</button></form>}
          </>}
          <ClearanceNotice state={clearance}/>
          <details className="stack"><summary>{intake.next[0].replace(/^.*?: /, "")}</summary>
            {intake.next.slice(1).map(line=>line.replace("(בחלקים ד׳–ה׳ למעלה) ","")).map((line,i)=><p key={i} style={{marginBlock:10}}>{/^\d/.test(line)?<b>{line}</b>:line}</p>)}
          </details>
          <div className="row"><button className="btn btn--primary" disabled={pending} data-needs={tDone || !terms ? undefined : "ob-terms"} onClick={finish}>{pending ? "מסיים…" : "סיום והתחלה"}</button><button className="btn btn--quiet" onClick={() => setStep(2)}>חזרה</button></div>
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
