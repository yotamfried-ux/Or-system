import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getAnySession, homeFor } from "@/lib/session";
import { hasDatabaseConfig } from "@/lib/cloudsql-client";
import { registrationGate } from "@/server/registration";
import { Icon } from "@/components/ui/icons";
import { RegisterForm } from "./form";
import { Steps } from "../steps";

export const metadata = { title: "פתיחת חשבון" };

export default async function RegisterPage() {
  const hasSession = Boolean((await cookies()).get("or_session")?.value);
  const s = hasSession ? await getAnySession() : null;
  if (s) redirect(homeFor(s));
  const hasDb = hasDatabaseConfig();
  const gate = hasDb ? await registrationGate() : { open: false, noticeId: null, reasons: ["business_ambiguous"] as const };
  if (!gate.open) return (
    <section className="panel stack auth-card" aria-labelledby="t">
      <div className="stack-sm">
        <h1 id="t" className="display auth-title">פתיחת חשבון</h1>
        <p className="muted">ההרשמה העצמית עוד לא פתוחה. בינתיים, חשבון חדש נפתח בהזמנה אישית מאור.</p>
      </div>
      <a className="btn btn--primary btn--block auth-submit" href="https://wa.me/972503501535" rel="noopener" target="_blank"><Icon name="chat" />כתבו לאור בוואטסאפ</a>
      <div className="auth-alt"><p>כבר יש לך חשבון? <Link href="/login">כניסה</Link></p></div>
      <Link className="auth-back" href="/"><Icon name="back" size={16} />לדף הבית</Link>
    </section>
  );
  return (
    <section className="panel stack auth-card" aria-labelledby="t">
      <Steps current={1} />
      <div className="stack-sm">
        <h1 id="t" className="display auth-title">פתיחת חשבון</h1>
        <p className="muted">רק מה שצריך כדי לפתוח חשבון. את שאר הפרטים ממלאים אחר כך בשאלון ההיכרות.</p>
      </div>
      <RegisterForm />
      <div className="auth-alt"><p>כבר יש לך חשבון? <Link href="/login">כניסה</Link></p></div>
      <Link className="auth-back" href="/"><Icon name="back" size={16} />לדף הבית</Link>
    </section>
  );
}
