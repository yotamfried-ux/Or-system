import { notFound } from "next/navigation";
import { hiddenRobots } from "@/lib/robots-policy";
import { reviewDeployment } from "@/lib/review";
import { reviewScreens, reviewLink } from "@/lib/review-screens";
import "../review.css";

export const metadata = { title: "מפת מסכים לבדיקה", robots: hiddenRobots() };

export default function ReviewMap() {
  if (!(reviewDeployment() || process.env.NODE_ENV !== "production")) notFound();
  return (
    <main id="main" className="rv">
      <header className="rv-head">
        <h1 className="display">מפת מסכים לבדיקה</h1>
        <p>בחרו תפקיד בסרגל הבדיקה לפני פתיחת מסך מוגן. כל הנתונים להדגמה בלבד.</p>
      </header>
      {reviewScreens.map((g) => (
        <section key={g.as} className="rv-card" aria-labelledby={`map-${g.as}`}>
          <h2 id={`map-${g.as}`}>{g.he}</h2>
          <ul className="rv-list">
            {g.items.map((s) => <li key={s.path}><a href={reviewLink(s.path, g.as)}>{s.he}</a></li>)}
          </ul>
        </section>
      ))}
    </main>
  );
}
