import { Icon, Petal } from "../ui";
import { landing } from "@/review/fixtures";

export const metadata = { title: "Petal · דף נחיתה" };

export default function Page() {
  return (
    <>
      <nav className="l-nav" aria-label="ניווט באתר">
        <a className="l-brand" href="#top"><Petal state="brand" size={28} />OR</a>
        <div className="l-links"><a href="#services">שירותים</a><a href="#how">איך זה עובד</a><a href="#plans">מסלולים</a></div>
        <div style={{ display: "flex", gap: 6 }}>
          <a className="btn btn--sm" href="#login">כניסה למתאמנות</a>
          <a className="btn btn--sm btn--zest" href="#contact">לשיחת היכרות</a>
        </div>
      </nav>
      <main className="l-main" id="top">
        <section className="l-hero">
          <p className="l-hero__eyebrow">{landing.hero.eyebrow}</p>
          <h1>{landing.hero.title}</h1>
          <p>{landing.hero.subtitle}</p>
          <div className="l-hero__cta"><a className="btn btn--primary" href="#contact">{landing.hero.cta}</a><a className="btn" href="#plans">למסלולים</a></div>
        </section>
        <div className="l-mosaic">
          <div className="photo" role="img" aria-label="מקום לתמונה של אור"><Petal size={140} />מקום לתמונה של אור</div>
          <div className="photo photo--b" role="img" aria-label="מקום לתמונה מאימון בסטודיו"><Petal size={110} />מקום לתמונה מהסטודיו</div>
          <div className="zestcard">
            <h2>תוכנית שנבנית סביב השבוע שלך</h2>
            <p>[טקסט אודות שאור תאשר: מי היא, איך היא עובדת ומה חשוב לה באימון.]</p>
          </div>
        </div>
        <section className="l-section" id="services" aria-labelledby="sv">
          <h2 id="sv">שלוש דרכים להתאמן איתי</h2>
          <div className="services">
            {landing.services.map((s, i) => (
              <article key={s.kind} className={`service ${i === 1 ? "service--sky" : i === 2 ? "service--peri" : ""}`}>
                <Icon name={s.kind === "online" ? "chat" : s.kind === "personal" ? "heart" : "users"} size={26} />
                <h3>{s.title}</h3><p>{s.body}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="l-section" id="how" aria-labelledby="hw">
          <h2 id="hw">איך מתחילות</h2>
          <ol className="steps">{landing.steps.map((s) => <li key={s}>{s}</li>)}</ol>
        </section>
        <section className="l-section" id="plans" aria-labelledby="pl">
          <h2 id="pl">מסלולי ליווי אונליין</h2>
          <div className="plans">
            {landing.plans.map((p, i) => (
              <article key={p.title} className={`plan ${i === 1 ? "plan--dark" : ""}`}>
                <h3>{p.title}</h3><p>{p.terms}</p>
                <p className="plan__price">{landing.priceNote}</p>
                <a className="btn" href="#contact">שאלה על המסלול</a>
              </article>
            ))}
          </div>
        </section>
        <section className="l-section contact" id="contact" aria-labelledby="ct">
          <div><h2 id="ct" style={{ fontSize: "clamp(30px,4.6vw,52px)", fontWeight: 750, lineHeight: 1.05 }}>בואי נדבר</h2>
            <p style={{ marginTop: 12, color: "var(--ink-2)", fontSize: 18 }}>משאירות שם ודרך חזרה, ואור חוזרת אלייך. אין צורך לפתוח חשבון או למסור מידע רפואי.</p></div>
          <form className="form" aria-describedby="study-note">
            <p id="study-note" style={{ fontSize: 13, color: "var(--ink-2)" }}>מחקר עיצוב: הטופס כאן לא שולח.</p>
            <label>שם מלא<input name="name" autoComplete="name" /></label>
            <label>טלפון או אימייל<input name="contact" autoComplete="email" /></label>
            <label>מסלול שמעניין אותך (רשות)<select name="plan"><option value="">עוד לא יודעת</option>{landing.plans.map((p) => <option key={p.title}>{p.title}</option>)}</select></label>
            <small>הפרטים ישמשו רק כדי לחזור אלייך לגבי הפנייה. <a href="#privacy">מדיניות פרטיות</a></small>
            <button className="btn btn--primary" type="button">שליחת פנייה</button>
          </form>
        </section>
      </main>
      <footer className="l-main l-foot"><span>OR · אימונים וליווי אישי</span><span><a href="#privacy">פרטיות</a> · <a href="#terms">תנאים</a> · <a href="#a11y">נגישות</a></span></footer>
    </>
  );
}
