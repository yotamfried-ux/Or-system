import Link from "next/link";
import { Icon } from "@/components/ui/icons";
import { Sunrise } from "@/components/ui/brand";
import { WHATSAPP } from "@/content/business";
import "@/components/account/account.css";
import "./service-pending.css";

/** A registered, onboarded trainee whose coaching service has not been started by Or yet. Nothing paid is shown or
 *  unlocked here; the page explains exactly what happens next. Entitlement is decided by the database. */
export function ServicePending({ name, certificate, ended }: { name: string; certificate: boolean; ended: boolean }) {
  const steps: [string, string, "done" | "now" | "next"][] = [
    ["החשבון נפתח", "כתובת האימייל אושרה והחשבון שלך פעיל.", "done"],
    ["שאלון ההיכרות", "הפרטים והחתימות נשמרו אצל אור.", "done"],
    ["אור בוחרת איתך מסלול", "היא עוברת על השאלון וחוזרת אלייך כדי לסגור את המסלול המתאים.", "now"],
    ["התוכנית האישית", "אחרי הפעלת המסלול, האימונים, ההתקדמות וההודעות נפתחים כאן.", "next"],
  ];
  return (
    <div className="sp stack">
      <header className="page-head"><div><p className="meta">{ended ? "החשבון שלך" : "ברוכים הבאים"}</p><h1>היי {name}</h1></div></header>
      <section className="th-hero sp-hero" aria-labelledby="sp-t">
        {ended ? <>
        <h2 id="sp-t" className="display">המסלול שלך הסתיים</h2>
        <p>האימונים, המדידות והתמונות שמורים, ויוצגו שוב כשהמסלול יחודש. כדי לחדש, כותבים לאור בוואטסאפ. שום חיוב לא מתבצע דרך האפליקציה.</p>
        </> : <>
        <span className="chip chip--schedule" style={{ justifySelf: "start" }}><Sunrise size={16} />השלב הבא אצל אור</span>
        <h2 id="sp-t" className="display">החשבון מוכן. השירות עוד לא הופעל</h2>
        <p>שאלון ההיכרות התקבל. אור תעבור עליו ותחזור אלייך לגבי המסלול. רק אחרי שהמסלול מופעל, התוכנית האישית והאימונים נפתחים כאן. שום חיוב לא מתבצע דרך האפליקציה.</p>
        </>}
      </section>
      {certificate && <p className="banner banner--info"><Icon name="info" size={18} /><span>בהצהרת הבריאות סומנה תשובה ״כן״, ולכן צריך לצרף אישור רפואי. <Link href="/app/account#health">לצירוף האישור</Link></span></p>}
      {!ended && <section className="panel" aria-labelledby="sp-steps">
        <div className="panel-title"><h2 id="sp-steps">איפה זה עומד</h2></div>
        <ol className="sp-steps">
          {steps.map(([title, body, state], i) => (
            <li key={title} data-state={state} aria-current={state === "now" ? "step" : undefined}>
              <span className="sp-steps__mark" aria-hidden="true">{state === "done" ? <Icon name="check" size={16} /> : i + 1}</span>
              <span><b>{title}</b><span className="meta">{body}</span></span>
              <span className="sr-only">{state === "done" ? "(הושלם)" : state === "now" ? "(בתהליך)" : "(בהמשך)"}</span>
            </li>
          ))}
        </ol>
      </section>}
      <nav className="panel acct-links sp-links" aria-label="בינתיים">
        <a href={`https://wa.me/${WHATSAPP.waNumber}`} rel="noopener" target="_blank"><span><b>שאלה לאור</b><span className="meta">וואטסאפ, אם משהו דחוף או לא ברור</span></span><Icon name="chat" size={18} /></a>
        <Link href="/app/account"><span><b>החשבון שלי</b><span className="meta">פרטים, סיסמה, אבטחה ופרטיות</span></span><Icon name="arrow" size={18} /></Link>
      </nav>
    </div>
  );
}
