import Link from "next/link";
import { landing } from "@/review/fixtures";
import { Brand, Icon } from "../_c/icons";
import { ContactForm } from "../_c/contact-form";

export const metadata = { title: "אור · אימוני כוח וליווי אישי" };

const svc: Record<string, string> = { online: "send", personal: "user", group: "users" };

function PhotoSlot({ className = "" }: { className?: string }) {
  return (
    <figure className={`t-photo ${className}`}>
      <div className="t-photo__art" aria-hidden="true"><i /><i /><i /><i /></div>
      <figcaption><Icon name="photo" size={18} /> מקום לתמונה של אור</figcaption>
    </figure>
  );
}

export default function LandingPage() {
  const h = landing.hero;
  return (
    <div className="t-land">
      <header className="t-lhead">
        <Brand onInk />
        <Link href="/review/directions/tempo/home" className="t-btn t-btn--onink t-btn--sm">כניסה למתאמנות</Link>
      </header>
      <main id="main">
        <section className="t-lhero" aria-labelledby="h1">
          <div className="t-lhero__copy">
            <p className="t-eyebrow t-eyebrow--lime">{h.eyebrow}</p>
            <h1 id="h1" className="t-display t-display--hero">{h.title}</h1>
            <p className="t-lhero__sub">{h.subtitle}</p>
            <a href="#contact" className="t-btn t-btn--lime t-btn--xl">{h.cta} <Icon name="arrow" size={20} /></a>
          </div>
          <PhotoSlot className="t-photo--hero" />
        </section>

        <section className="t-lsec t-lsec--about" aria-labelledby="ab">
          <PhotoSlot className="t-photo--about" />
          <div>
            <p className="t-eyebrow">מי זאת אור</p>
            <h2 id="ab" className="t-display">מי שמלווה אותך</h2>
            <p className="t-about">[טקסט אודות שאור תאשר]</p>
          </div>
        </section>

        <section className="t-lsec" aria-labelledby="sv">
          <p className="t-eyebrow">שלוש דרכים להתאמן</p>
          <h2 id="sv" className="t-display">איך מתאמנים איתי</h2>
          <ol className="t-lanes">
            {landing.services.map((s, i) => (
              <li key={s.kind} className="t-svc">
                <span className="t-svc__no" aria-hidden="true">{i + 1}</span>
                <div><h3><Icon name={svc[s.kind]} size={22} /> {s.title}</h3><p>{s.body}</p></div>
              </li>
            ))}
          </ol>
        </section>

        <section className="t-lsec t-lsec--ink" aria-labelledby="hw">
          <p className="t-eyebrow t-eyebrow--lime">שלושה צעדים</p>
          <h2 id="hw" className="t-display">איך מתחילים</h2>
          <ol className="t-steps">
            {landing.steps.map((s, i) => (
              <li key={s}><span className="t-steps__no" aria-hidden="true">{i + 1}</span><p>{s}</p></li>
            ))}
          </ol>
        </section>

        <section className="t-lsec" aria-labelledby="pl">
          <p className="t-eyebrow">מסלולי ליווי</p>
          <h2 id="pl" className="t-display">שני מסלולים</h2>
          <ul className="t-plans">
            {landing.plans.map((p, i) => (
              <li key={p.title} className={`t-plan t-plan--${i}`}>
                <h3><bdi>{p.title}</bdi></h3>
                <p>{p.terms}</p>
                <p className="t-plan__price">{landing.priceNote}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="contact" className="t-lsec t-lsec--contact" aria-labelledby="ct">
          <div>
            <p className="t-eyebrow">שיחת היכרות</p>
            <h2 id="ct" className="t-display">נדבר?</h2>
            <p className="t-muted">משאירות שם ודרך ליצור קשר, ואור חוזרת אליך לשיחה קצרה.</p>
          </div>
          <ContactForm plans={landing.plans.map((p) => p.title)} />
        </section>
      </main>
      <footer className="t-lfoot">
        <Brand onInk />
        <Link href="/review/directions/tempo/home" className="t-link t-link--onink">כניסה למתאמנות</Link>
      </footer>
    </div>
  );
}
