"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { leave, signUp, takePlace } from "@/app/(trainee)/app/groups/actions";
import { Icon } from "@/components/ui/icons";
import { Said, type SaidText } from "@/components/ui/said";
import { attempt } from "@/lib/attempt";
import { formatTime } from "@/lib/dates";
import { dayOf, placesText, untilText, type GroupItem } from "@/lib/groups";
import type { ActionResult } from "@/lib/rpc";
import "./groups.css";

type Run = () => Promise<ActionResult<GroupItem["mine"]>>;
/** What the server made of it, which may differ from what the button said: the last place may have gone meanwhile. */
const became = { in: "נרשמת לאימון.", asked: "הבקשה נשלחה לאור. המקום שמור לך בינתיים.", waiting: "נוספת לרשימת ההמתנה.", offered: "המקום שמור לך." };
const ended: Record<string, string> = { declined: "הבקשה הקודמת לאימון הזה לא אושרה.", passed: "הזמן לאשר את המקום שהתפנה עבר, והוא עבר הלאה ברשימה." };

function State({ g }: { g: GroupItem }) {
  if (g.mine === "in") return <span className="chip chip--ok"><Icon name="check" size={14} />נרשמת</span>;
  if (g.mine === "asked") return <span className="chip chip--warn"><Icon name="clock" size={14} />מחכה לאישור של אור</span>;
  if (g.mine === "waiting") return <span className="chip chip--schedule"><Icon name="clock" size={14} />ברשימת המתנה, מקום {(g.ahead ?? 0) + 1}</span>;
  if (g.mine === "offered") return <span className="chip chip--now"><Icon name="info" size={14} />התפנה מקום</span>;
  return g.places !== null && g.taken >= g.places ? <span className="chip">מלא</span> : null;
}

/** Group workouts, each with what can be done about it now. Stands on a page of its own, and inside any other one. */
export function GroupList({ items }: { items: GroupItem[] }) {
  const router = useRouter(), [pending, start] = useTransition();
  const [ask, setAsk] = useState<{ g: GroupItem; act: "join" | "leave" } | null>(null);
  const [problem, setProblem] = useState(""), [said, setSaid] = useState<{ id: string; said: SaidText } | null>(null);
  const opener = useRef<HTMLElement | null>(null), place = useRef<HTMLDivElement>(null);
  // The button that was pressed may be gone. The focus goes to the workout, and to the list when the workout is gone as well.
  const focus = (id: string) => (document.getElementById(`grp-${id}`) ?? place.current)?.focus({ preventScroll: true });
  const run = (g: GroupItem, what: Run, text: (mine: GroupItem["mine"]) => string, inDialog = true) => { if (pending) return; setProblem(""); setSaid(null); start(async () => {
    const r = await attempt(what);
    if (!r.ok) { if (inDialog) setProblem(r.message); else setSaid({ id: g.id, said: { ok: false, text: r.message } }); router.refresh(); return; }
    opener.current = null; setAsk(null); setSaid({ id: g.id, said: { ok: true, text: text(r.data) } });
    router.refresh(); requestAnimationFrame(() => focus(g.id));
  }); };
  const open = (g: GroupItem, act: "join" | "leave") => { opener.current = document.activeElement as HTMLElement; setProblem(""); setSaid(null); setAsk({ g, act }); };
  const full = (g: GroupItem) => g.places !== null && g.taken >= g.places;
  const button = (g: GroupItem, text: string, press: () => void, kind = "btn--quiet") => <button type="button" className={`btn ${kind}`} disabled={pending} onClick={press}>{text}<span className="sr-only">: {g.label}, {dayOf(g.at)}</span></button>;
  const gone = said && !items.some((g) => g.id === said.id);

  return <div className="stack" ref={place} tabIndex={-1} role="group" aria-label="אימונים קבוצתיים">
    {gone && <Said said={said.said} />}
    {items.length === 0 ? <div className="panel empty"><h2>אין כרגע אימונים פתוחים להרשמה</h2><p>אימון קבוצתי חדש שייפתח להרשמה יופיע כאן.</p></div> : <>
      <ul className="grp">{items.map((g) => <li key={g.id} className="panel grp__card">
        <div><h2 id={`grp-${g.id}`} tabIndex={-1}><bdi>{g.label}</bdi></h2><p>{dayOf(g.at)}, <bdi className="num">{formatTime(g.at)}</bdi> · {g.minutes} דקות</p></div>
        <State g={g} />
        {g.mine === "offered" && g.until ? <p>המקום שמור לך עד {untilText(g.until)}. בלי תשובה הוא עובר הלאה ברשימה.</p>
          : g.places !== null && <p className="grp__seats"><span className="sr-only">{g.taken} מתוך {g.places} מקומות תפוסים. </span>
            <span className="grp__dots" aria-hidden="true">{Array.from({ length: g.places }, (_, i) => <i key={i} className={i < g.taken ? "is-taken" : ""} />)}</span><span>{placesText(g)}</span></p>}
        {!g.mine && g.before && ended[g.before] && <p className="meta">{ended[g.before]}</p>}
        <div className="grp__acts">
          {g.mine === "in" && button(g, "יציאה מהאימון", () => open(g, "leave"))}
          {g.mine === "asked" && button(g, "ביטול הבקשה", () => open(g, "leave"))}
          {g.mine === "waiting" && button(g, "יציאה מהרשימה", () => run(g, () => leave(g.id), () => "יצאת מרשימת ההמתנה.", false))}
          {g.mine === "offered" && <>{button(g, "לקחת את המקום", () => run(g, () => takePlace(g.id), (m) => m ? became[m] : "", false), "btn--primary")}{button(g, "לוותר", () => run(g, () => leave(g.id), () => "המקום עבר הלאה.", false), "btn--ghost")}</>}
          {!g.mine && button(g, full(g) ? "לרשימת ההמתנה" : "הצטרפות", () => open(g, "join"), full(g) ? "btn--quiet" : "btn--primary")}
        </div>
        <Said said={said?.id === g.id ? said.said : null} /></li>)}</ul>
      <p className="meta">רואים כמה מקומות תפוסים, ולא מי נרשם.</p></>}
    <Dialog.Root open={!!ask} onOpenChange={(next) => { if (!next && !pending) setAsk(null); }}><Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
      {ask && <Dialog.Content className="dialog" dir="rtl" onCloseAutoFocus={(e) => { e.preventDefault(); if (opener.current?.isConnected) opener.current.focus(); else focus(ask.g.id); }}>
        <Dialog.Title>{ask.act === "leave" ? ask.g.mine === "asked" ? "לבטל את הבקשה?" : "לצאת מהאימון?" : full(ask.g) ? "להיכנס לרשימת ההמתנה?" : "להצטרף לאימון?"}</Dialog.Title>
        <Dialog.Description asChild><div className="stack-sm"><p><b><bdi>{ask.g.label}</bdi></b><br />{dayOf(ask.g.at)}, <bdi className="num">{formatTime(ask.g.at)}</bdi>, {ask.g.minutes} דקות</p>
          <p className="muted">{ask.act === "leave" ? ask.g.costs ? "היציאה עכשיו תנכה מפגש מהמסגרת, לפי התנאים שנחתמו." : "המקום יתפנה לאחרים. אפשר להירשם שוב אם יישאר מקום."
            : full(ask.g) ? "כשיתפנה מקום ויגיע התור שלך, תישלח הודעה במייל. אז אפשר לאשר או לוותר."
            : ask.g.signUp === "approval" ? "באימון הזה כל הצטרפות מחכה לאישור של אור. המקום נשמר לך עד לתשובה." : "האימון ייכנס מיד ליומן שלך."}</p></div></Dialog.Description>
        {problem && <p className="banner banner--urgent" role="alert">{problem}</p>}
        <div className="dialog-actions">
          {ask.act === "leave" ? <button type="button" className="btn btn--danger" disabled={pending} onClick={() => run(ask.g, () => leave(ask.g.id, ask.g.costs), () => ask.g.mine === "asked" ? "הבקשה בוטלה." : "יצאת מהאימון.")}>{pending ? "רגע…" : ask.g.mine === "asked" ? "ביטול הבקשה" : ask.g.costs ? "יציאה וניכוי מפגש" : "יציאה מהאימון"}</button>
            : <button type="button" className="btn btn--primary" disabled={pending} onClick={() => run(ask.g, () => signUp(ask.g.id), (m) => m === "waiting" && !full(ask.g) ? "האימון התמלא בינתיים. נוספת לרשימת ההמתנה." : m ? became[m] : "")}>{pending ? "רגע…" : full(ask.g) ? "כניסה לרשימה" : ask.g.signUp === "approval" ? "שליחת בקשה" : "הצטרפות"}</button>}
          <Dialog.Close asChild><button type="button" className="btn btn--quiet" disabled={pending}>{ask.act === "leave" ? "להישאר" : "לא עכשיו"}</button></Dialog.Close></div>
      </Dialog.Content>}</Dialog.Portal></Dialog.Root>
  </div>;
}
