import { notFound } from "next/navigation";
import { hiddenRobots } from "@/lib/robots-policy";
import { reviewDeployment } from "@/lib/variant";
import { reviewDesigns, reviewScreens, reviewLink } from "@/lib/review-screens";
import "../review.css";

export const metadata = { title: "מפת מסכים לבדיקה", robots: hiddenRobots() };

// Cookie-less links for testing/AI tools: every link carries the design (?v=) and the demo role (?as=), which the proxy
// applies within the same request. Synthetic data only. Machine-readable version: /llms.txt.
export default function ReviewMap() {
  if (!(reviewDeployment() || process.env.NODE_ENV !== "production")) notFound();
  return (
    <main id="main" className="rv">
      <header className="rv-head">
        <h1 className="display">מפת מסכים לבדיקה</h1>
        <p>כל קישור כאן פותח מסך מסוים, בעיצוב מסוים ובתפקיד מסוים, בלי כפתורים ובלי התחברות. אפשר לתת את העמוד הזה לכלי בדיקה או לבוט (למשל Gemini) והוא יוכל לקרוא כל מסך. נתונים מומצאים בלבד.</p>
        <p>לבינה מלאכותית: <a href="/llms.txt">llms.txt</a> (מפה בפורמט המקובל לבוטים, עם הוראות) · <a href="/review/shots">צילומי מסך של כל המסכים</a></p>
        <p className="meta">בכתובת: <code>v</code> הוא העיצוב (i2, a, b, c) ו־<code>as</code> הוא התפקיד (visitor, coach, trainee, newbie).</p>
      </header>
      {reviewDesigns.map(([v, label]) => (
        <section key={v} className="rv-card" aria-labelledby={`map-${v}`}>
          <h2 id={`map-${v}`}>עיצוב {label}</h2>
          {reviewScreens.map((g) => (
            <div key={g.as}>
              <h3>{g.he}</h3>
              <ul className="rv-list">
                {g.items.map((s) => <li key={s.path}><a href={reviewLink(s.path, v, g.as)}>{s.he}</a></li>)}
              </ul>
            </div>
          ))}
        </section>
      ))}
    </main>
  );
}
