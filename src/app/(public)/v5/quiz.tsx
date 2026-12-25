"use client";
import { useId, useRef, useState } from "react";
import { waLink } from "@/content/business";
import { QUIZ_QUESTIONS } from "./data";
import { Words } from "./motion";

const RECS = {
  online: ["ליווי אונליין", "תוכנית אישית באפליקציה, גמישות בזמנים ובקצב אישי, בדיקת טכניקה וליווי שוטף."],
  frontal: ["אימונים פרונטליים", "אחד-על-אחד או קבוצה קטנה, עם תשומת לב לטכניקה ומסגרת קבועה."],
  undecided: ["שיחת התאמה קצרה", "נבדוק יחד בוואטסאפ מה מתאים לקצב ולמטרות שלכם — אונליין, פרונטלי או שילוב."],
} as const;
const GOAL = { strength: "כדי להתחזק נעקוב אחרי המשקל והחזרות.", technique: "כדי לדייק טכניקה נבחר תרגיל ונעבור עליו יחד.", start: "כדי להתחיל נתמקד בכמה תנועות בסיסיות.", return: "בחזרה מהפסקה נבנה את העומס בהדרגה." } as const;
const XP = { none: "נכיר את הציוד צעד אחר צעד.", some: "נבנה על התרגילים שכבר מוכרים לך.", regular: "נבדוק יחד את התוכנית הקיימת." } as const;
const DAYS = { "1": "נתכנן סביב יום אימון אחד בשבוע.", "2": "נתכנן סביב שני ימי אימון בשבוע.", "3": "נחלק את האימונים בין שלושה ימים בשבוע.", "4": "נבחן איך לשלב אימונים ומנוחה בארבעה ימים ומעלה." } as const;

/** Suitability questionnaire (V5). Answers stay in the browser; the visitor reviews the WhatsApp message before sending. */
export function QuizSection() {
  const [a, setA] = useState<Record<string, string>>({});
  // Accordion (Yotam 2026-12-21): every question is listed, but only one shows its answers at a time.
  // Picking an answer moves on to the next unanswered question; any question can be reopened to change it.
  const [open, setOpen] = useState(0);
  const advance = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // A tap that lands just as the next question opens by itself is a tap to open it, not to close it again.
  const autoOpened = useRef({ i: -1, at: 0 });
  const uid = useId();
  const choose = (i: number, name: string, v: string) => {
    const next = { ...a, [name]: v };
    setA(next);
    clearTimeout(advance.current);
    const after = QUIZ_QUESTIONS.findIndex((x, k) => k > i && !next[x.name]);
    const before = QUIZ_QUESTIONS.findIndex((x) => !next[x.name]);
    const to = after >= 0 ? after : before;
    if (to >= 0 && to !== i) advance.current = setTimeout(() => { autoOpened.current = { i: to, at: Date.now() }; setOpen(to); }, 320);
  };
  const picked = QUIZ_QUESTIONS.filter((x) => a[x.name]);
  const where = a.where as keyof typeof RECS | undefined;
  let rec: [string, string] | null = where ? [RECS[where][0], RECS[where][1]] : null;
  if (rec && picked.length === 4) {
    rec = [rec[0], [GOAL[a.goal as keyof typeof GOAL], XP[a.experience as keyof typeof XP], DAYS[a.days as keyof typeof DAYS]].join(" ")];
    if (where === "undecided") rec[0] = a.experience === "none" || a.goal === "technique" ? "כדאי לבדוק ליווי פרונטלי" : "כדאי לבדוק ליווי משולב בשיחה עם אור";
  }
  const summary = picked.map((x) => `${x.q} ${x.opts.find((o) => o[0] === a[x.name])?.[1]}`.replace(/^/, `${QUIZ_QUESTIONS.indexOf(x) + 1}. `)).join("\n");
  const href = waLink({ text: `היי אור, אשמח לשמוע על ${rec ? rec[0] : "הליווי"}\n${summary}` });
  return (
    <section id="sec-questionnaire" data-section-key="questionnaire" className="v5-lp-quiz" data-v5-reveal="">
      <div className="v5-lp-quiz__head">
        <p className="v5-lp-kicker">שאלון התאמה</p>
        <h2 className="v5-lp-h2"><Words>לא בטוחים מה מתאים לכם?</Words></h2>
        <p className="v5-lp-sub">4 שאלות קצרות. בסוף מקבלים כיוון מדויק, ואפשר לשלוח לאור הודעה בוואטסאפ עם התשובות.</p>
      </div>
      <form className="v5-lp-quiz__card" onSubmit={(e) => e.preventDefault()}>
        <progress max={4} value={picked.length} aria-label="התקדמות בשאלון"></progress>
        <div className="v5-lp-quiz__list">
          {QUIZ_QUESTIONS.map((x, i) => {
            const isOpen = open === i;
            const chosen = x.opts.find((o) => o[0] === a[x.name])?.[1];
            const panel = `${uid}-q${i}`;
            return (
              <div key={x.name} className={`v5-lp-quiz__q${isOpen ? " v5-is-open" : ""}${chosen ? " v5-is-done" : ""}`}>
                <h3 className="v5-lp-quiz__qh">
                  <button type="button" className="v5-lp-quiz__toggle" aria-expanded={isOpen} aria-controls={panel} onClick={() => { clearTimeout(advance.current); if (isOpen && autoOpened.current.i === i && Date.now() - autoOpened.current.at < 600) return; setOpen(isOpen ? -1 : i); }}>
                    <span className="v5-num" aria-hidden="true">{chosen ? "✓" : `${i + 1}.`}</span>
                    <span className="v5-lp-quiz__qt">{x.q}</span>
                    {chosen && !isOpen && <span className="v5-lp-quiz__picked">{chosen}</span>}
                    <span className="v5-lp-quiz__chev" aria-hidden="true"></span>
                  </button>
                </h3>
                <div className="v5-lp-quiz__panel" id={panel} inert={!isOpen}>
                  <fieldset className="v5-lp-quiz__fs">
                    <legend className="v5-sr-only">{x.q}</legend>
                    <div className="v5-lp-chips">
                      {x.opts.map(([v, label]) => (
                        <label key={v} className="v5-lp-chip"><input type="radio" name={`q-${x.name}`} value={v} checked={a[x.name] === v} onChange={() => choose(i, x.name, v)} /><span>{label}</span></label>
                      ))}
                    </div>
                  </fieldset>
                </div>
              </div>
            );
          })}
        </div>
        <div className="v5-lp-quiz__result" aria-live="polite">
          {rec
            ? <><p className="v5-lp-quiz__rec">הכיוון שמתאים לך: <strong>{rec[0]}</strong></p><p style={{fontSize: '14.5px', color: 'var(--ink-2)'}}>{rec[1]}</p></>
            : <p className="v5-lp-quiz__rec">ענו על השאלות, או פשוט שלחו הודעה.</p>}
        </div>
        <a className="v5-btn v5-btn--primary" style={{justifySelf: 'start', minHeight: '50px'}} target="_blank" rel="noopener noreferrer" href={href}>לשלוח לאור בוואטסאפ<span className="v5-sr-only"> (וואטסאפ, נפתח בחלון חדש)</span></a>
        <p style={{fontSize: '13px', color: 'var(--ink-3)'}}><span className="v5-num" style={{fontWeight: '800'}}>{picked.length}/4</span> שאלות · התשובות מצורפות להודעה, ואפשר לערוך אותה לפני השליחה.</p>
      </form>
    </section>
  );
}
