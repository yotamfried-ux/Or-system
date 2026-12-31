import Link from "next/link";
import { PageTitle } from "@/components/ui/page-title";
import { Icon } from "@/components/ui/icons";
import { SignOutForm } from "@/components/device/keep";
import { signOutOthers } from "@/server/account-actions";
import { ChangePasswordForm, EmailChangeForm, NameForm } from "./forms";
import "./account.css";

/** Server-rendered sections shared by "החשבון שלי" for coach and trainee accounts. */
export function AccountHeader({ name, kicker = "החשבון שלי", parent, children }: { name: string | null; kicker?: string; parent?: string; children: React.ReactNode }) {
  return (
    <header className="page-head acct-head">
      <div>
        <p className="acct-kicker"><Icon name="user" size={16} />{kicker}</p>
        {parent ? <PageTitle parent={parent}>שלום{name ? `, ${name}` : ""}</PageTitle> : <h1>שלום{name ? `, ${name}` : ""}</h1>}
        <p>{children}</p>
      </div>
    </header>
  );
}

export function ProfileSection({ name, email, role, emailDelivery, note, emailChanged, children }: {
  name: string | null; email: string | null; role: string; emailDelivery: boolean; note: string; emailChanged?: boolean; children?: React.ReactNode;
}) {
  return (
    <section id="profile" className="panel acct-sec" aria-labelledby="pf-t">
      <div className="acct-sec__head"><h2 id="pf-t">פרטים אישיים</h2><p>{note}</p></div>
      <div className="stack">
        {emailChanged && <p className="banner banner--ok" role="status"><Icon name="check" size={18} />כתובת האימייל עודכנה. מעכשיו נכנסים עם הכתובת החדשה.</p>}
        <NameForm current={name ?? ""} />
        {children}
        <dl className="acct-facts">
          <div><dt>אימייל לכניסה</dt><dd><bdi className="ltr">{email}</bdi></dd></div>
          <div><dt>סוג החשבון</dt><dd>{role}</dd></div>
        </dl>
        <details className="acct-more">
          <summary>שינוי כתובת האימייל</summary>
          <EmailChangeForm current={email ?? ""} available={emailDelivery} />
        </details>
      </div>
    </section>
  );
}

export function PasswordSection({ changed }: { changed: boolean }) {
  return (
    <section id="password" className="panel acct-sec" aria-labelledby="pw-t">
      <div className="acct-sec__head"><h2 id="pw-t">סיסמה</h2><p>אחרי ההחלפה, כל המכשירים האחרים מנותקים והסיסמה הקודמת מפסיקה לעבוד.</p></div>
      <div className="stack">
        {changed && <p className="banner banner--ok" role="status"><Icon name="check" size={18} />הסיסמה עודכנה. מכשירים אחרים נותקו מהחשבון.</p>}
        <ChangePasswordForm />
        <p className="meta">שכחת את הסיסמה? אפשר לצאת ולבחור <Link className="tap" href="/reset">"שכחתי סיסמה"</Link> בעמוד הכניסה.</p>
      </div>
    </section>
  );
}

export function DevicesSection({ others, signedOut }: { others: number; signedOut: boolean }) {
  return (
    <section id="devices" className="panel acct-sec" aria-labelledby="dv-t">
      <div className="acct-sec__head"><h2 id="dv-t">מכשירים ויציאה</h2><p>כניסה לחשבון נשמרת עד 8 שעות בכל מכשיר.</p></div>
      <div className="stack">
        {signedOut && <p className="banner banner--ok" role="status"><Icon name="check" size={18} />כל המכשירים האחרים נותקו.</p>}
        <p>{others === 0 ? "החשבון מחובר רק במכשיר הזה." : <>החשבון מחובר גם ב-<bdi className="num">{others}</bdi> {others === 1 ? "מכשיר נוסף" : "מכשירים נוספים"}.</>}</p>
        <div className="row">
          {others > 0 && <form action={signOutOthers}><button className="btn btn--quiet" type="submit">ניתוק כל המכשירים האחרים</button></form>}
          <SignOutForm><button className="btn btn--ghost" type="submit"><Icon name="logout" />יציאה מהחשבון</button></SignOutForm>
        </div>
      </div>
    </section>
  );
}
