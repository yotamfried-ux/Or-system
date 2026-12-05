import { notFound } from "next/navigation";
import { reviewDeployment } from "@/lib/variant";
import "../review.css";

export const metadata = { title: "מפת מסכים לבדיקה", robots: { index: false, follow: false } };

// Cookie-less links for testing/AI tools (e.g. a chatbot reading URLs): every link carries the design (?v=) and the demo
// role (?as=), which the proxy applies within the same request. Synthetic data only.
const designs = [["i2", "נוכחי"], ["a", "A · צילום"], ["b", "B · נתונים"], ["c", "C · פוסטרים"]] as const;
const screens: { as: string; who: string; items: [string, string][] }[] = [
  { as: "visitor", who: "מבקרת באתר", items: [["/", "דף הנחיתה"], ["/privacy", "מדיניות פרטיות"], ["/terms", "תקנון"], ["/accessibility", "הצהרת נגישות"]] },
  { as: "coach", who: "מאמנת (בעלת העסק)", items: [["/coach", "היום"], ["/coach/clients", "לקוחות"], ["/coach/calendar", "לוח שנה"], ["/coach/programs", "תוכניות"], ["/coach/programs/exercises", "ספריית תרגילים"], ["/coach/messages", "הודעות"], ["/coach/reports", "דוחות"], ["/coach/settings", "הגדרות"], ["/coach/more", "עוד"]] },
  { as: "trainee", who: "מתאמנת (נועה)", items: [["/app", "היום"], ["/app/calendar", "לוח שנה"], ["/app/progress", "התקדמות"], ["/app/messages", "הודעות"], ["/app/account", "חשבון"], ["/app/account/health", "הצהרת בריאות"]] },
  { as: "newbie", who: "מתאמנת חדשה", items: [["/onboarding", "הצטרפות"]] },
];

export default function ReviewMap() {
  if (!(reviewDeployment() || process.env.NODE_ENV !== "production")) notFound();
  return (
    <main id="main" className="rv">
      <header className="rv-head">
        <h1 className="display">מפת מסכים לבדיקה</h1>
        <p>כל קישור כאן פותח מסך מסוים, בעיצוב מסוים ובתפקיד מסוים, בלי כפתורים ובלי התחברות. אפשר לתת את העמוד הזה לכלי בדיקה או לבוט (למשל Gemini) והוא יוכל לקרוא כל מסך. נתונים מומצאים בלבד.</p>
        <p className="meta">בכתובת: <code>v</code> הוא העיצוב (i2, a, b, c) ו־<code>as</code> הוא התפקיד (visitor, coach, trainee, newbie).</p>
      </header>
      {designs.map(([v, label]) => (
        <section key={v} className="rv-card" aria-labelledby={`map-${v}`}>
          <h2 id={`map-${v}`}>עיצוב {label}</h2>
          {screens.map((g) => (
            <div key={g.as}>
              <h3>{g.who}</h3>
              <ul className="rv-list">
                {g.items.map(([path, name]) => <li key={path}><a href={`${path}?v=${v}&as=${g.as}`}>{name}</a></li>)}
              </ul>
            </div>
          ))}
        </section>
      ))}
    </main>
  );
}
