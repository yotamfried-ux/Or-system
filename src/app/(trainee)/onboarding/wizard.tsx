"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { acceptTerms, saveOnboarding } from "./actions";
import { HealthForm } from "@/components/health/health-form";
import type { HealthContent, TermsContent } from "@/lib/onboarding";

type Draft = Record<string, unknown>;
const goals: [string, string][] = [["strength", "כוח"], ["body_composition", "הרכב גוף"], ["endurance", "סיבולת"], ["health", "בריאות ותחושה"]];
const levels: [string, string][] = [["beginner", "מתחילים/ות"], ["returning", "חוזרים/ות אחרי הפסקה"], ["intermediate", "רמה בינונית"], ["advanced", "מתקדמים/ות"]];
const locations: [string, string][] = [["studio", "בסטודיו"], ["gym", "בחדר כושר"], ["home", "בבית"], ["hybrid", "משולב"]];
const tiers: [string, string][] = [["basic", "ליווי Basic"], ["premium", "ליווי Premium"], ["personal", "אימונים אישיים"], ["group", "קבוצתי"]];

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
  const required: [string, string][] = [["full_name", "שם מלא"], ["age_years", "גיל"], ["email", "אימייל"], ["phone", "טלפון"], ["city", "עיר"], ["preferred_address", "איך לפנות אליך"], ["tier", "מסלול"], ["motivation", "מה הביא אותך עכשיו"], ["daily_routine", "איך נראה שבוע רגיל"], ["previous_experience", "ניסיון קודם"], ["workouts_per_week", "אימונים בשבוע"], ["workout_minutes", "אורך אימון"], ["training_location", "איפה נוח להתאמן"]];
  const saveDetails = () => start(async () => { setErr(null);
    const missing = required.filter(([k]) => !String(d[k] ?? "").trim()).map(([, l]) => l);
    if (!arr("goals").length) missing.push("מטרות"); if (!arr("training_levels").length) missing.push("ניסיון באימונים");
    if (missing.length) { setErr(`חסר: ${missing.join(", ")}.`); return; }
    const patch: Draft = { full_name: d.full_name, age_years: d.age_years === "" || d.age_years == null ? null : Number(d.age_years), email: d.email, phone: d.phone, preferred_address: d.preferred_address, city: d.city, tier: d.tier || null,
      motivation: d.motivation, daily_routine: d.daily_routine, previous_experience: d.previous_experience, training_levels: arr("training_levels"), workouts_per_week: Number(d.workouts_per_week) || null,
      workout_minutes: Number(d.workout_minutes) || null, training_location: d.training_location || null, equipment: String(d.equipment_text ?? (arr("equipment").join(", "))).split(",").map((x) => x.trim()).filter(Boolean), goals: arr("goals"), exercise_preferences: d.exercise_preferences ?? null };
    const r = await saveOnboarding(rev, patch, false); if (!r.ok) { setErr(r.message); return; } setRev(r.data.revision); setSig(String(d.full_name ?? "")); setStep(2); });
  const finish = () => start(async () => { setErr(null); const r = await saveOnboarding(rev, {}, true); if (!r.ok) { setErr(r.message); return; } router.push("/app"); router.refresh(); });
  return (
    <div className="stack" style={{ gap: 16 }}>
      <ol className="ob-steps" aria-label="שלבי ההצטרפות">{["פרטים ומטרות", "הצהרת בריאות", "תקנון וסיום"].map((l, i) => <li key={l} aria-current={step === i + 1 ? "step" : undefined} className={step > i + 1 ? "is-done" : ""}><span className="num">{i + 1}</span>{l}</li>)}</ol>
      {err && <p className="banner banner--urgent" role="alert">{err}</p>}
      {step === 1 && (
        <form className="panel stack" onSubmit={(e) => { e.preventDefault(); saveDetails(); }}>
          <h2 className="ob-h">פרטים</h2>
          <div className="ob-grid">{txt("full_name", "שם מלא")}{txt("age_years", "גיל", { mode: "numeric" })}{txt("email", "אימייל", { type: "email" })}{txt("phone", "טלפון", { type: "tel" })}{txt("city", "עיר")}{txt("preferred_address", "איך לפנות אליך? (את / אתה / בשם)")}</div>
          <div className="field"><label htmlFor="ob-tier">מסלול</label><select id="ob-tier" className="select" value={String(d.tier ?? "")} disabled={!!assignedTier} onChange={(e) => set("tier", e.target.value)}><option value="">בחירה</option>{tiers.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>{assignedTier && <span className="meta">המסלול נקבע עם אור.</span>}</div>
          <h2 className="ob-h">מטרות ושגרה</h2>
          <fieldset className="hf-q"><legend>מטרות (עד 4)</legend><div className="choices">{goals.map(([k, l]) => <label key={k} className="choice"><input type="checkbox" checked={arr("goals").includes(k)} onChange={() => toggle("goals", k)} /><span>{l}</span></label>)}</div></fieldset>
          <fieldset className="hf-q"><legend>ניסיון באימונים</legend><div className="choices">{levels.map(([k, l]) => <label key={k} className="choice"><input type="checkbox" checked={arr("training_levels").includes(k)} onChange={() => toggle("training_levels", k)} /><span>{l}</span></label>)}</div></fieldset>
          <div className="ob-grid">
            <div className="field"><label htmlFor="ob-wpw">אימונים בשבוע</label><select id="ob-wpw" className="select" value={String(d.workouts_per_week ?? "")} onChange={(e) => set("workouts_per_week", e.target.value)}><option value="">בחירה</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</select></div>
            <div className="field"><label htmlFor="ob-min">אורך אימון</label><select id="ob-min" className="select" value={String(d.workout_minutes ?? "")} onChange={(e) => set("workout_minutes", e.target.value)}><option value="">בחירה</option>{[30, 45, 60, 75].map((n) => <option key={n} value={n}>{n} דקות</option>)}</select></div>
            <div className="field"><label htmlFor="ob-loc">איפה נוח לך להתאמן</label><select id="ob-loc" className="select" value={String(d.training_location ?? "")} onChange={(e) => set("training_location", e.target.value)}><option value="">בחירה</option>{locations.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          </div>
          {txt("motivation", "מה הביא אותך דווקא עכשיו, ומה הכי חשוב לך להשיג?", { area: true, hint: "למשל: לחזור לכושר אחרי לידה, להתחזק לקראת ריצה, להרגיש טוב יותר בגוף." })}{txt("daily_routine", "איך נראה שבוע רגיל אצלך?", { area: true, hint: "שעות עבודה, מתי יש זמן פנוי לאימון, שינה ואנרגיה במהלך היום." })}{txt("previous_experience", "באיזה ספורט או אימונים עסקת עד היום?", { area: true, hint: "מה עשית, לכמה זמן, ומה אהבת או פחות אהבת." })}
          {txt("equipment_text", "ציוד זמין, מופרד בפסיקים", { required: false })}{txt("exercise_preferences", "תרגילים שאהבת, או כאלה שעדיף להימנע מהם", { area: true, required: false, hint: "כולל רגישויות או כאבים שכדאי שאור תדע עליהם (בנוסף להצהרת הבריאות)." })}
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
            <h3 style={{ fontSize: 17 }}>{terms.title}</h3><div className="ob-terms">{terms.text}</div>{terms.disclaimer && <p className="meta">{terms.disclaimer}</p>}
            {tDone ? <p className="banner banner--ok" role="status">התקנון אושר.</p> : <form className="stack" onSubmit={(e) => { e.preventDefault(); start(async () => { setErr(null); const r = await acceptTerms(terms.id, sig); if (r.ok) setTDone(true); else setErr(r.message); }); }}>
              <div className="field"><label htmlFor="tr-sig">חתימה: שם מלא</label><input id="tr-sig" className="input" value={sig} onChange={(e) => setSig(e.target.value)} required /></div>
              <button className="btn btn--quiet" style={{ justifySelf: "start" }} disabled={pending}>קראתי ומאשר/ת את התקנון</button></form>}
          </>}
          <div className="row"><button className="btn btn--primary" disabled={!tDone || pending} onClick={finish}>{pending ? "מסיים…" : "סיום והתחלה"}</button><button className="btn btn--quiet" onClick={() => setStep(2)}>חזרה</button></div>
        </section>
      )}
    </div>
  );
}
