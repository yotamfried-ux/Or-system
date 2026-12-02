import type { Metadata } from "next";
import Link from "next/link";
import { landing } from "@/review/fixtures";
import { Brand, Icon, href } from "../shared";

export const metadata: Metadata = { title: "אור · אימוני כוח וליווי אישי" };
const SV: Record<string, string> = { online: "phone", personal: "dumbbell", group: "users" };

export default function LandingPage() {
  const h = landing.hero;
  return (
    <div className="db-land">
      <div className="db-lwrap">
        <header className="db-lhead">
          <Brand />
          <Link href={href("home")} className="db-btn is-ghost">כניסה למתאמנות</Link>
        </header>

        <main id="main">
          <section className="db-lhero" aria-labelledby="h1">
            <div className="db-lhero-text">
              <p className="db-eyebrow">{h.eyebrow}</p>
              <h1 className="db-display" id="h1">{h.title}</h1>
              <p className="db-lede">{h.subtitle}</p>
              <p><a href="#contact" className="db-btn is-primary is-lg">{h.cta}</a></p>
            </div>
            <figure className="db-photo">
              <svg viewBox="0 0 320 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
                <g fill="none" stroke="#fff" strokeOpacity=".22" strokeWidth="1.5">
                  <circle cx="160" cy="190" r="60" /><circle cx="160" cy="190" r="100" /><circle cx="160" cy="190" r="140" /><circle cx="160" cy="190" r="180" />
                </g>
                <path d="M160 90a100 100 0 0 1 100 100" fill="none" stroke="#f5b700" strokeWidth="8" strokeLinecap="round" />
                <circle cx="160" cy="190" r="34" fill="#22345c" />
              </svg>
              <figcaption><Icon name="camera" size={20} /> מקום לתמונה של אור</figcaption>
            </figure>
          </section>

          <section className="db-lsec" aria-labelledby="ab">
            <h2 className="db-h2" id="ab">מי זו אור</h2>
            <div className="db-about"><p className="db-bracket">[טקסט אודות שאור תאשר]</p></div>
          </section>

          <section className="db-lsec" aria-labelledby="sv">
            <h2 className="db-h2" id="sv">איך אפשר להתאמן</h2>
            <ul className="db-services">
              {landing.services.map((s) => (
                <li key={s.kind} className="db-service">
                  <span className="db-task-ico"><Icon name={SV[s.kind]} /></span>
                  <h3 className="db-h3">{s.title}</h3>
                  <p className="db-muted">{s.body}</p>
                </li>
              ))}
            </ul>
          </section>

          <section className="db-lsec" aria-labelledby="st">
            <h2 className="db-h2" id="st">שלושה צעדים להתחלה</h2>
            <ol className="db-steps">
              {landing.steps.map((s, i) => (
                <li key={s} className="db-step"><span className="db-step-n"><bdi>{i + 1}</bdi></span><p>{s}</p></li>
              ))}
            </ol>
          </section>

          <section className="db-lsec" aria-labelledby="pl">
            <h2 className="db-h2" id="pl">מסלולי ליווי</h2>
            <ul className="db-plans">
              {landing.plans.map((p) => (
                <li key={p.title} className="db-plan">
                  <h3 className="db-h3"><bdi>{p.title}</bdi></h3>
                  <p className="db-muted">{p.terms}</p>
                  <p className="price">{landing.priceNote}</p>
                </li>
              ))}
            </ul>
          </section>

          <section className="db-lsec" aria-labelledby="ct" id="contact">
            <h2 className="db-h2" id="ct">{h.cta}</h2>
            <form className="db-form" aria-describedby="study">
              <p className="db-study" id="study"><Icon name="flag" size={16} /> דוגמה לעיצוב בלבד · הטופס אינו שולח מידע</p>
              <div className="db-field"><label className="db-label" htmlFor="nm">שם</label><input id="nm" className="db-input" autoComplete="name" /></div>
              <div className="db-field"><label className="db-label" htmlFor="ph">טלפון או אימייל</label><input id="ph" className="db-input" autoComplete="tel" /></div>
              <div className="db-field"><label className="db-label" htmlFor="pn">מסלול (לא חובה)</label>
                <select id="pn" className="db-select" defaultValue=""><option value="">עדיין לא בטוחה</option>{landing.plans.map((p) => <option key={p.title} value={p.title}>{p.title}</option>)}</select></div>
              <p className="db-privacy"><Icon name="shield" size={20} /> אין צורך לפתוח חשבון או למסור מידע רפואי</p>
              <button type="button" className="db-btn is-primary is-lg">{h.cta}</button>
            </form>
          </section>
        </main>

        <footer className="db-foot"><p>אור · אימוני כוח וליווי אישי · <Link href={href("home")}>כניסה למתאמנות</Link></p></footer>
      </div>
    </div>
  );
}
