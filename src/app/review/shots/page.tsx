import { notFound } from "next/navigation";
import { hiddenRobots } from "@/lib/robots-policy";
import { reviewDeployment } from "@/lib/variant";
import { reviewDesigns } from "@/lib/review-screens";
import manifest from "../../../../public/review-shots/manifest.json";
import "../review.css";

export const metadata = { title: "צילומי מסך לבדיקה", robots: hiddenRobots() };

// Screenshot gallery for AI/testing tools (regenerate: BASE=<site> node tests/tools/ai-shots.mjs). Synthetic data only.
export default function ReviewShots() {
  if (!(reviewDeployment() || process.env.NODE_ENV !== "production")) notFound();
  return (
    <main id="main" className="rv">
      <header className="rv-head">
        <h1 className="display">צילומי מסך לבדיקה</h1>
        <p>צילום מלא של כל מסך, בכל עיצוב, בטלפון (390) ובמחשב (1440). אפשר לתת את העמוד הזה, או את <a href="/llms.txt">llms.txt</a>, לכלי בינה מלאכותית. נתונים מומצאים בלבד.</p>
        <p className="meta">צולם {manifest.capturedAt.slice(0, 10)} · גרסה {manifest.commit}</p>
      </header>
      {reviewDesigns.map(([v, label]) => (
        <section key={v} className="rv-card" aria-labelledby={`shots-${v}`}>
          <h2 id={`shots-${v}`}>עיצוב {label}</h2>
          <ul className="rv-list">
            {manifest.shots.filter((s) => s.v === v).map((s) => (
              <li key={s.file}><a href={s.file}>{s.role} · {s.he} · {s.width}px</a></li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
