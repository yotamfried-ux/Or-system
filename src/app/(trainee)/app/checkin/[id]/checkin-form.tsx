"use client";
import { attempt } from "@/lib/attempt";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { clearDraft, readDraft, writeDraft } from "@/lib/device";
import { guideTo } from "@/components/required-guide";
import { submitCheckin, type CheckinAnswers } from "./actions";
import { Icon } from "@/components/ui/icons";
import { measurements, scales } from "./questions";

/** `log`: the average of the protein diary over the period of this check-in, which the server uses when the field is empty. */
export function CheckinForm({ id, account, proteinMode, log, weekly, monthly }: { weekly:boolean; monthly:boolean; id: string; account: string; proteinMode: string; log: { average: number; days: number } | null }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [v, setV] = useState<Record<string, string>>({});
  const [pain, setPain] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // The answers wait on this device, for this account only, until they are sent (src/lib/device.ts).
  const [draft, setDraft] = useState<"loading" | "new" | "restored">("loading");
  const sent = useRef(false);
  useEffect(() => {
    const kept = readDraft(account, id);
    // Whatever was typed before the page was ready is newer than the draft.
    if (kept) { setV((now) => ({ ...kept.v, ...now })); setPain((now) => now || kept.pain); }
    setDraft(kept ? "restored" : "new");
  }, [account, id]);
  useEffect(() => {
    if (draft === "loading" || sent.current) return;
    if (pain || Object.values(v).some((x) => x.trim())) writeDraft(account, id, { v, pain }); else clearDraft(account, id);
  }, [account, id, draft, v, pain]);
  const num = (k: string) => (v[k] ?? "").trim() === "" ? null : Number(v[k].replace(",", "."));
  const question=(key:string,label:string)=><label className="field">{label}<textarea className="textarea" maxLength={2000} value={v[key]??""} onChange={e=>setV({...v,[key]:e.target.value})}/></label>;
  return (
    <form className="stack ck-form" noValidate onSubmit={(e) => { e.preventDefault(); setMsg(null);
      const cm=Object.fromEntries(measurements.filter(([k])=>num(k)!==null).map(([k])=>[k,num(k)]));
      const checks:[string,string,boolean][]=[...(monthly?measurements.map(([k]):[string,string,boolean]=>["ck-c-"+k,"מידה בס״מ, למשל 71.5",num(k)===null||num(k)!>0]):[]),
        ["ck-w","משקל בק״ג, למשל 62.5",num("weight_kg")===null||num("weight_kg")!>0],["ck-s","מספר שלם של צעדים",num("average_steps")===null||(Number.isInteger(num("average_steps"))&&num("average_steps")!>=0)],
        ["ck-p",num("protein_grams")===null?"שדה חובה":"כמות חלבון בגרמים",num("protein_grams")===null?proteinMode!=="required"||!!log:num("protein_grams")!>=0]];
      const wrong=checks.find(([,,ok])=>!ok);
      if(wrong) return guideTo(document.getElementById(wrong[0]),wrong[1]);
      const a = { outlook:v.outlook??"", ...(weekly?{preparation:v.preparation??"",protein_goal:v.protein_goal??""}:{}), ...(monthly?{measurements:cm}:{}), weight_kg: num("weight_kg") ?? 0, average_steps: num("average_steps"), protein_grams: proteinMode === "hidden" ? null : num("protein_grams"),
        energy: Number(v.energy), sleep: Number(v.sleep), load: Number(v.load), recovery: Number(v.recovery), hunger: Number(v.hunger), fullness: Number(v.fullness), habits: Number(v.habits),
        pain, pain_notes: pain ? (v.pain_notes ?? "") : null, worked: v.worked ?? "", challenge: v.challenge ?? "" } as CheckinAnswers;
      start(async () => { const r = await attempt(() => submitCheckin(id, a)); if (r.ok) { sent.current = true; clearDraft(account, id); setMsg({ ok: true, text: "השאלון נשלח לאור." }); router.refresh(); } else setMsg({ ok: false, text: r.message }); }); }}>
      <p className="req-key"><b aria-hidden="true">*</b> שדה חובה</p>
      <p className="meta" role="status">{draft === "restored" ? "המשכנו מהטיוטה שנשמרה במכשיר הזה." : "התשובות נשמרות במכשיר הזה עד השליחה."}</p>
      <fieldset className="panel stack"><legend className="ck-legend">מדדים</legend>
        {monthly&&<div className="ck-row">{measurements.map(([k,label])=><label key={k} className="field">{label} בס״מ<input id={"ck-c-"+k} className="input" inputMode="decimal" value={v[k]??""} onChange={e=>setV({...v,[k]:e.target.value})}/></label>)}</div>}
        <div className="ck-row">
          <div className="field"><label htmlFor="ck-w">משקל בוקר בצום (ק״ג)</label><input id="ck-w" className="input num" inputMode="decimal" required value={v.weight_kg ?? ""} onChange={(e) => setV({ ...v, weight_kg: e.target.value })} /></div>
          <div className="field"><label htmlFor="ck-s">ממוצע צעדים ביום <span className="meta">(רשות)</span></label><input id="ck-s" className="input num" inputMode="numeric" value={v.average_steps ?? ""} onChange={(e) => setV({ ...v, average_steps: e.target.value })} /></div>
          {proteinMode !== "hidden" && <div className="field"><label htmlFor="ck-p">חלבון ממוצע ביום (גרם){proteinMode === "optional" && <span className="meta"> (רשות)</span>}</label><input id="ck-p" className="input num" inputMode="numeric" value={v.protein_grams ?? ""} onChange={(e) => setV({ ...v, protein_grams: e.target.value })} /><span className="meta">{log ? <>ביומן החלבון נרשמו <bdi className="num">{log.average}</bdi> גרם בממוצע, ב-<bdi className="num">{log.days}</bdi> {log.days === 1 ? "יום" : "ימים"}. שדה ריק ישתמש בממוצע הזה.</> : <>אפשר לרשום כל יום ב<Link href="/app#protein">יומן החלבון</Link>, והממוצע יחושב משם.</>}</span></div>}
        </div>
      </fieldset>
      <fieldset className="panel stack"><legend className="ck-legend">תחושה והתאוששות (1–5)</legend>
        {scales.map(([k, label, lo, hi]) => (
          <div key={k} className="ck-scale" role="radiogroup" aria-labelledby={`sl-${k}`}>
            <span id={`sl-${k}`} className="ck-scale__l">{label}</span>
            <div className="ck-scale__opts">{[1, 2, 3, 4, 5].map((n) => <label key={n} className="choice"><input type="radio" required name={k} value={n} checked={v[k] === String(n)} onChange={() => setV({ ...v, [k]: String(n) })} /><span className="num">{n}</span></label>)}</div>
            <span className="ck-scale__ends meta"><span>1 = {lo}</span><span>5 = {hi}</span></span>
          </div>
        ))}
      </fieldset>
      <fieldset className="panel stack"><legend className="ck-legend">במילים</legend>
        <div className="field"><label htmlFor="ck-wk">מה עבד טוב?</label><textarea id="ck-wk" className="textarea" required maxLength={2000} value={v.worked ?? ""} onChange={(e) => setV({ ...v, worked: e.target.value })} /></div>
        <div className="field"><label htmlFor="ck-ch">מה צריך שיפור?</label><textarea id="ck-ch" className="textarea" required maxLength={2000} value={v.challenge ?? ""} onChange={(e) => setV({ ...v, challenge: e.target.value })} /></div>
        {question("outlook","מבט קדימה")}
        {weekly&&<>{question("protein_goal","חלבון יומי · האם עמדת ביעד?")}{question("preparation","הכנה למעקב")}</>}
        <label className="ck-check"><input type="checkbox" checked={pain} onChange={(e) => setPain(e.target.checked)} /> היו כאב חריג, אי־נוחות או פציעה</label>
        {pain && <div className="field"><label htmlFor="ck-pn">איפה ומתי? <span className="meta">(רשות)</span></label><textarea id="ck-pn" className="textarea" maxLength={2000} value={v.pain_notes ?? ""} onChange={(e) => setV({ ...v, pain_notes: e.target.value })} /><span className="meta">כאב חד או חשד לפציעה: יש לעצור את האימון ולפנות לעזרה רפואית. אפשר גם לדווח לאור מתוך האימון.</span></div>}
      </fieldset>
      {msg && <p className={`banner ${msg.ok ? "banner--ok" : "banner--urgent"}`} role={msg.ok ? "status" : "alert"}><Icon name={msg.ok ? "check" : "alert"} />{msg.text}</p>}
      <button className="btn btn--primary btn--block" disabled={pending}>{pending ? "שולח…" : "שליחת השאלון"}</button>
    </form>
  );
}

/** Sent from another device or tab: the draft here is no longer needed. */
export function DraftDone({ account, id }: { account: string; id: string }) {
  useEffect(() => clearDraft(account, id), [account, id]);
  return null;
}
