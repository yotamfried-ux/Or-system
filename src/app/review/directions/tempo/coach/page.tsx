import { agenda, attention, coach, week } from "@/review/fixtures";
import { CoachShell } from "../_c/shell";
import { Icon } from "../_c/icons";
import { AttentionQueue } from "../_c/queue";

export const metadata = { title: "היום שלי · Tempo" };

export default function CoachPage() {
  const leftover = week.planned - week.done;
  return (
    <CoachShell current="today">
      <section className="t-hero t-hero--coach" aria-labelledby="h1">
        <div>
          <p className="t-eyebrow">{coach.date}</p>
          <h1 id="h1" className="t-display">{coach.greeting}</h1>
          <p className="t-hero__sub">יש {attention.length} דברים שמחכים לך. הראשון הוא הדחוף ביותר.</p>
        </div>
        <dl className="t-bignums">
          <div><dt>אימונים השבוע</dt><dd><bdi className="ltr">{week.done}<span className="t-bignums__of">/{week.planned}</span></bdi></dd></div>
          <div><dt>לקוחות פעילות</dt><dd><bdi>{week.activeClients}</bdi></dd></div>
          <div><dt>שאלונים לבדיקה</dt><dd><bdi>{week.checkinsDue}</bdi></dd></div>
        </dl>
      </section>

      <div className="t-cols">
        <section aria-labelledby="qh">
          <div className="t-sechead"><h2 id="qh" className="t-h2">דורש תשומת לב</h2><span className="t-count"><bdi>{attention.length}</bdi> פתוחים</span></div>
          <AttentionQueue items={attention} />
        </section>

        <section aria-labelledby="ah">
          <div className="t-sechead"><h2 id="ah" className="t-h2">הלו״ז להיום</h2><span className="t-count"><bdi>{agenda.length}</bdi> אימונים</span></div>
          <ol className="t-agenda">
            {agenda.map((a) => (
              <li key={a.time} className={`t-slot t-slot--${a.kind}`}>
                <span className="t-slot__time"><bdi>{a.time}</bdi></span>
                <div>
                  <p className="t-slot__kind"><Icon name={a.kind === "group" ? "users" : "user"} size={16} /> {a.kind === "group" ? "קבוצתי" : "אישי"}</p>
                  <h3 className="t-slot__title">{a.title}</h3>
                  <p className="t-muted">{a.place}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <section className="t-panel t-panel--ink" aria-labelledby="wh">
        <div className="t-sechead"><h2 id="wh" className="t-h2">השבוע במסלול</h2><span className="t-count"><bdi>{leftover}</bdi> אימונים נותרו</span></div>
        <div className="t-track" role="img" aria-label={`${week.done} מתוך ${week.planned} אימונים בוצעו השבוע`}>
          {Array.from({ length: week.planned }, (_, i) => <span key={i} className={i < week.done ? "t-seg is-done" : "t-seg"} style={{ ["--i" as string]: i }} />)}
        </div>
        <div className="t-track__legend">
          <span><i className="t-key t-key--done" /> בוצעו <bdi>{week.done}</bdi></span>
          <span><i className="t-key" /> נותרו <bdi>{leftover}</bdi></span>
        </div>
      </section>
    </CoachShell>
  );
}
