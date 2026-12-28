"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { attempt } from "@/lib/attempt";
import { formatDate, workoutTime } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import type { Sending } from "@/server/programs";
import { besideLetter, daysText } from "@/lib/programs/model";
import { loadSending, sendDraft } from "../../actions";
import { countOf } from "./builder";
import type { Doc } from "./use-draft";

/** The last look before the program reaches the trainee: what is in it, what it replaces and what happens to the dates. */
export function Send({ trainee, doc, rename, flush, revision, sent, back }: {
  trainee: { id: string; name: string }; doc: Doc; rename: (name: string) => void; flush: () => Promise<boolean>; revision: () => number; sent: (assignment: string) => void; back: () => void;
}) {
  const [impact, setImpact] = useState<Sending | null>(null), [problem, setProblem] = useState(""), [turn, setTurn] = useState(0);
  const [keep, setKeep] = useState(false), [pending, start] = useTransition();
  // One request for one sending: when the answer is lost, pressing again does not send twice.
  const request = useRef("");
  const [identities] = useState(() => doc.workouts.map((w) => w.id!));
  useEffect(() => {
    let live = true;
    request.current ||= crypto.randomUUID();
    void attempt(() => loadSending(trainee.id, identities)).then((r) => { if (!live) return; if (r.ok) setImpact(r.data); else setProblem(r.message); });
    return () => { live = false; };
  }, [trainee.id, identities, turn]);

  const confirm = () => start(async () => {
    setProblem("");
    if (!impact) { setTurn((n) => n + 1); return; }
    if (!await flush()) return setProblem("השינויים האחרונים עוד לא נשמרו. בודקים את החיבור ומנסים שוב.");
    const r = await attempt(() => sendDraft(request.current, trainee.id, revision(), doc.name, keep, impact.replaces.map((a) => a.id)));
    if (r.ok) return sent(r.data.assignment);
    if (r.code === "assignment_changed") { setImpact(null); setTurn((n) => n + 1); }
    setProblem(r.message);
  });
  const moved = impact?.booked.filter((w) => w.matches).length ?? 0, kept = impact?.booked.filter((w) => !w.matches) ?? [];
  return <form className="stack" onSubmit={(e) => { e.preventDefault(); confirm(); }}>
    <ul className="pp-sum">{doc.workouts.map((w) => <li key={w.uid}><span className="pp-sum__l"><bdi>{w.key}</bdi></span><b>{besideLetter(w.name, w.key)}</b><span className="meta">{countOf(w) === 1 ? "תרגיל אחד" : `${countOf(w)} תרגילים`}{w.days?.length ? ` · ${daysText(w.days)}` : ""}</span></li>)}</ul>
    <div aria-live="polite" className="stack-sm">{!impact ? !problem && <p className="meta">בודקים מה משתנה…</p> : <>
      {impact.replaces.length > 0 && <div className="banner banner--info"><Icon name="info" /><span>מחליפה את {impact.replaces.map((a, i) => <span key={a.id}>{i > 0 && " ואת "}״<bdi>{a.name}</bdi>״</span>)}. מה שכבר בוצע נשאר בהיסטוריה.
        {moved > 0 && ` ${moved === 1 ? "אימון אחד שנקבע בלוח יעבור לתוכנית החדשה, באותו מועד." : `${moved} אימונים שנקבעו בלוח יעברו לתוכנית החדשה, באותם מועדים.`}`}</span></div>}
      {kept.length > 0 && <div className="banner banner--warn"><Icon name="info" /><div className="stack-sm"><span>{kept.length === 1 ? "האימון הזה לא קיים בתוכנית החדשה. הוא יישאר בלוח לפי התוכנית הקודמת, עד שמזיזים או מבטלים אותו:" : "האימונים האלה לא קיימים בתוכנית החדשה. הם יישארו בלוח לפי התוכנית הקודמת, עד שמזיזים או מבטלים אותם:"}</span>
        <ul className="as-dates">{kept.map((w) => <li key={w.id}><b>{w.name}</b><span className="meta">{formatDate(w.at, { weekday: "short", day: "numeric", month: "numeric" })} · <bdi className="num">{workoutTime(w.at)}</bdi></span></li>)}</ul></div></div>}</>}</div>
    <div className="field"><label htmlFor="pp-name">שם התוכנית</label><input id="pp-name" className="input" required maxLength={160} value={doc.name} onChange={(e) => rename(e.target.value)} /></div>
    <label className="pp-check"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /><span><b>לשמור גם לשימוש חוזר</b><span className="meta">תופיע ראשונה כשמעתיקים תוכנית למתאמנים אחרים</span></span></label>
    {problem && <p className="banner banner--urgent" role="alert"><Icon name="alert" />{problem}</p>}
    <div className="pp-dacts"><button className="btn btn--primary" disabled={pending || !impact && !problem}>{pending ? "שולחים…" : !impact && problem ? "ניסיון נוסף" : <span>שליחה ל<bdi>{trainee.name.split(" ")[0]}</bdi></span>}</button>
      <button type="button" className="btn btn--ghost" disabled={pending} onClick={back}>חזרה לעריכה</button></div>
  </form>;
}
