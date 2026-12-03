import type { Metadata } from "next";
import { agenda, attention, coach, week } from "@/review/fixtures";
import { Icon, Initials, Ring, Shell } from "../shared";

export const metadata: Metadata = { title: "היום שלי · Daybook" };

const KIND = {
  pain: { label: "דיווח כאב", icon: "alert" },
  checkin: { label: "שאלון ממתין", icon: "clipboard" },
  membership: { label: "מסגרת מסתיימת", icon: "clock" },
  health: { label: "הצהרת בריאות", icon: "shield" },
} as const;

export default function CoachPage() {
  return (
    <Shell active="coach">
      <header className="db-hero">
        <div className="db-hero-text">
          <p className="db-eyebrow">{coach.date}</p>
          <h1 className="db-display">{coach.greeting}</h1>
          <p className="db-lede">
            {attention.length} דברים מחכים לתשומת לבך, ו־{agenda.length} מפגשים ביומן להיום.
          </p>
          <dl className="db-stats">
            <div className="db-stat"><dt>מתאמנות פעילות</dt><dd><bdi>{week.activeClients}</bdi></dd></div>
            <div className="db-stat"><dt>שאלונים לבדיקה</dt><dd><bdi>{week.checkinsDue}</bdi></dd></div>
          </dl>
        </div>
        <div className="db-hero-ring">
          <Ring value={week.done / week.planned} size={176} stroke={14} label={`${week.done} מתוך ${week.planned} אימונים השבוע`}>
            <span className="db-ring-num"><bdi>{week.done}</bdi></span>
            <span className="db-ring-cap">מתוך <bdi>{week.planned}</bdi></span>
          </Ring>
          <p className="db-ring-cap">אימונים שהושלמו השבוע<br />אצל כל המתאמנות</p>
        </div>
      </header>

      <div className="db-split">
        <section aria-labelledby="q-h">
          <div className="db-sec-head">
            <h2 className="db-h2" id="q-h">דורש תשומת לב</h2>
            <span className="db-count">לפי דחיפות · <bdi>{attention.length}</bdi> פריטים</span>
          </div>
          <ol className="db-queue">
            {attention.map((a, i) => {
              const k = KIND[a.kind];
              return (
                <li key={a.id} className={`db-q${a.kind === "pain" ? " is-pain" : ""}`}>
                  <Initials name={a.who} />
                  <div className="db-q-body">
                    <span className="db-q-tag"><Icon name={k.icon} size={a.kind === "pain" ? 20 : 16} /> {k.label}</span>
                    <span className="db-q-who">{a.who}</span>
                    <span className="db-q-what">{a.what}</span>
                    {a.when ? <span className="db-q-when">{a.when}</span> : null}
                  </div>
                  <button type="button" className={`db-btn${i === 0 ? " is-primary" : ""}`}>{a.action}</button>
                </li>
              );
            })}
          </ol>
        </section>

        <section aria-labelledby="ag-h">
          <div className="db-sec-head">
            <h2 className="db-h2" id="ag-h">סדר היום</h2>
            <span className="db-count"><bdi>{agenda.length}</bdi> מפגשים</span>
          </div>
          <ol className="db-timeline">
            {agenda.map((s, i) => (
              <li key={s.time} className={`db-tl${i === 0 ? " is-now" : ""}`} aria-current={i === 0 ? "true" : undefined}>
                <span className="db-tl-time"><bdi>{s.time}</bdi></span>
                <span className="db-tl-line"><span className="db-tl-dot" /></span>
                <div className="db-tl-body">
                  {i === 0 ? <span className="db-chip is-yellow" style={{ justifySelf: "start" }}>הבא ביומן</span> : null}
                  <span className="db-tl-title">{s.title}</span>
                  <span className="db-tl-place">{s.place}</span>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </Shell>
  );
}
