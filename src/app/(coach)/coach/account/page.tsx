import Link from "next/link";
import { requireCoach } from "@/lib/session";
import { requestIdentity } from "@/server/auth";
import { emailConfigured } from "@/server/email";
import { NameForm } from "../settings/forms";
import { Icon } from "@/components/ui/icons";
import { Wordmark } from "@/components/ui/brand";
import { signOutAction } from "@/app/(auth)/actions";
import { ChangePasswordForm, EmailChangeForm, FactorEnrol } from "./forms";
import { signOutOthers, verifyFactor } from "./actions";
import "./account.css";

export const metadata = { title: "החשבון שלי" };

type SP = { password?: string; factor?: string; verified?: string; devices?: string };

export default async function Account({ searchParams }: { searchParams: Promise<SP> }) {
  const s = await requireCoach({ passwordChange: true });
  if (s.mustChangePassword) return <FirstPassword name={s.displayName} />;
  const sp = await searchParams;
  const { account } = await requestIdentity();
  const [factor, others] = await Promise.all([account.factorState(), account.otherSessions()]);
  return (
    <div className="acct">
      <header className="page-head acct-head">
        <div>
          <p className="acct-kicker"><Icon name="user" size={16} />החשבון שלי</p>
          <h1>שלום{s.displayName ? `, ${s.displayName}` : ""}</h1>
          <p>הפרטים האישיים, הסיסמה ואבטחת הכניסה לחשבון. הגדרות העסק ודף הנחיתה נמצאות ב<Link href="/coach/settings">הגדרות</Link>.</p>
        </div>
      </header>

      <nav className="acct-toc" aria-label="בעמוד הזה">
        <a href="#profile">פרטים</a><a href="#password">סיסמה</a>{s.caps.owner && <a href="#factor">אימות דו-שלבי</a>}<a href="#devices">מכשירים</a>
      </nav>

      <section id="profile" className="panel acct-sec" aria-labelledby="pf-t">
        <div className="acct-sec__head"><h2 id="pf-t">פרטי החשבון</h2><p>כך השם מופיע למתאמנים בהודעות ובאפליקציה.</p></div>
        <div className="stack">
          <NameForm current={s.displayName ?? ""} />
          <dl className="acct-facts">
            <div><dt>אימייל לכניסה</dt><dd><bdi className="ltr">{s.email}</bdi></dd></div>
            <div><dt>תפקיד</dt><dd>{s.caps.owner ? "מאמנת · בעלת העסק" : "מאמנת"}</dd></div>
          </dl>
          <details className="acct-more">
            <summary>שינוי כתובת האימייל</summary>
            <EmailChangeForm current={s.email ?? ""} available={emailConfigured()} />
          </details>
        </div>
      </section>

      <section id="password" className="panel acct-sec" aria-labelledby="pw-t">
        <div className="acct-sec__head"><h2 id="pw-t">סיסמה</h2><p>אחרי ההחלפה, כל המכשירים האחרים מנותקים והסיסמה הקודמת מפסיקה לעבוד.</p></div>
        <div className="stack">
          {sp.password === "changed" && <p className="banner banner--ok" role="status"><Icon name="check" size={18} />הסיסמה עודכנה. מכשירים אחרים נותקו מהחשבון.</p>}
          <ChangePasswordForm />
          <p className="meta">שכחת את הסיסמה? אפשר לצאת ולבחור <Link href="/reset">"שכחתי סיסמה"</Link> בעמוד הכניסה.</p>
        </div>
      </section>

      {s.caps.owner && (
        <section id="factor" className="panel acct-sec" aria-labelledby="fa-t">
          <div className="acct-sec__head"><h2 id="fa-t">אימות דו-שלבי</h2><p>קוד מאפליקציה בטלפון, שנדרש לפני פעולות רגישות כמו ייצוא נתונים. רק לך יש את הקודים.</p></div>
          <div className="stack">
            {sp.factor === "enrolled" && <p className="banner banner--ok" role="status"><Icon name="check" size={18} />אפליקציית האימות מחוברת.</p>}
            <p className="acct-state" data-on={factor.enrolled || undefined}><span aria-hidden="true" className="acct-state__dot" />{factor.enrolled ? "מחובר: הקודים מהאפליקציה פעילים" : "עדיין לא מחובר"}</p>
            {factor.enrolled && (
              <div className="acct-sub stack">
                <h3>אימות לפעולות רגישות</h3>
                {s.caps.step_up || sp.verified ? <p role="status" className="banner banner--ok"><Icon name="check" size={18} />האימות בתוקף עד 15 דקות.</p> : (
                  <form action={verifyFactor} className="row acct-verify">
                    <div className="field"><label htmlFor="vf-otp">קוד בן 6 ספרות</label>
                      <input id="vf-otp" className="input ltr acct-otp" name="otp" dir="ltr" pattern="[0-9]{6}" inputMode="numeric" autoComplete="one-time-code" required maxLength={6}
                        aria-invalid={sp.factor === "failed" ? true : undefined} aria-describedby={sp.factor === "failed" ? "vf-e" : undefined} /></div>
                    <button className="btn btn--primary">אימות</button>
                    {sp.factor === "failed" && <p id="vf-e" className="field error" role="alert"><Icon name="alert" size={16} />הקוד לא אומת. כדאי להמתין לקוד הבא ולנסות שוב.</p>}
                  </form>
                )}
              </div>
            )}
            {factor.enrolled
              ? <details className="acct-more"><summary>החלפת אפליקציה (טלפון חדש)</summary><FactorEnrol replacing /></details>
              : <FactorEnrol replacing={false} />}
            <p className="meta">הטלפון אבד ואין גישה לאפליקציה? פונים לצוות הטכני דרך הערוץ המאובטח. הם יבטלו את החיבור הקיים, ואז מחברים אפליקציה חדשה מכאן.</p>
          </div>
        </section>
      )}

      <section id="devices" className="panel acct-sec" aria-labelledby="dv-t">
        <div className="acct-sec__head"><h2 id="dv-t">מכשירים ויציאה</h2><p>כניסה לחשבון נשמרת עד 8 שעות בכל מכשיר.</p></div>
        <div className="stack">
          {sp.devices === "signedout" && <p className="banner banner--ok" role="status"><Icon name="check" size={18} />כל המכשירים האחרים נותקו.</p>}
          <p>{others === 0 ? "החשבון מחובר רק במכשיר הזה." : <>החשבון מחובר גם ב-<bdi className="num">{others}</bdi> {others === 1 ? "מכשיר נוסף" : "מכשירים נוספים"}.</>}</p>
          <div className="row">
            {others > 0 && <form action={signOutOthers}><button className="btn btn--quiet" type="submit">ניתוק כל המכשירים האחרים</button></form>}
            <form action={signOutAction}><button className="btn btn--ghost" type="submit"><Icon name="logout" />יציאה מהחשבון</button></form>
          </div>
        </div>
      </section>
    </div>
  );
}

/** First sign-in with the temporary password the team sent: the only screen available until a personal password is set. */
function FirstPassword({ name }: { name: string | null }) {
  return (
    <div className="acct acct--first">
      <div className="acct-first__brand">
        <Wordmark size={34} />
      </div>
      <section id="password" className="panel acct-sec" aria-labelledby="pw-t">
        <div className="acct-sec__head">
          <p className="acct-kicker"><Icon name="user" size={16} />כניסה ראשונה{name ? ` · ${name}` : ""}</p>
          <h1 id="pw-t" className="acct-first__title">בחירת סיסמה אישית</h1>
          <p>מקלידים את הסיסמה הזמנית, ואז בוחרים סיסמה חדשה של 8 תווים לפחות (אותיות ומספרים). מיד לאחר השמירה הסיסמה הזמנית תפסיק לעבוד.</p>
        </div>
        <div className="stack">
          <ChangePasswordForm temporary />
          <div className="acct-first__out">
            <form action={signOutAction}><button className="btn btn--ghost btn--sm" type="submit"><Icon name="logout" />יציאה מהחשבון</button></form>
          </div>
        </div>
      </section>
    </div>
  );
}
