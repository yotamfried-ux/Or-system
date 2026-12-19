import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getAnySession, homeFor } from "@/lib/session";
import { hasDatabaseConfig } from "@/lib/cloudsql-client";
import { registrationGate } from "@/server/registration";
import { LoginForm } from "./form";
import { reviewTools } from "@/lib/review";
import { demoLogin } from "@/app/review/actions";
import { Icon } from "@/components/ui/icons";

export const metadata = { title: "כניסה לחשבון" };

const notices: Record<string, [string, string]> = {
  activated: ["ok", "החשבון הופעל. אפשר להיכנס עם כתובת האימייל והסיסמה שבחרת."],
  reset: ["ok", "הסיסמה עודכנה. אפשר להיכנס עם הסיסמה החדשה."],
  link: ["warn", "הקישור פג או כבר נוצל. אפשר לבקש קישור חדש בעמוד \"שכחתי סיסמה\"."],
  emailChanged: ["ok", "כתובת האימייל עודכנה. מעכשיו נכנסים עם הכתובת החדשה."],
  emailExpired: ["warn", "קישור האישור לכתובת החדשה פג או כבר נוצל. אפשר לבקש שינוי מחדש בהגדרות החשבון."],
  password: ["ok", "הסיסמה שונתה. אפשר להיכנס עם הסיסמה החדשה."],
  code: ["warn", "עבר יותר מדי זמן מאז הזנת הסיסמה. נכנסים שוב, ואז מזינים את הקוד מהאפליקציה."],
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string; link?: string; activated?: string; email?: string; signedout?: string; code?: string }> }) {
  // A signed-in visitor goes straight to the area the database role allows (temporary password: its change form).
  const hasSession = Boolean((await cookies()).get("or_session")?.value);
  const s = hasSession ? await getAnySession() : null;
  if (s) redirect(homeFor(s));
  const sp = await searchParams;
  const hasDb = hasDatabaseConfig();
  const gate = hasDb ? await registrationGate() : { open: false, noticeId: null, reasons: ["business_ambiguous"] as const };
  const key = sp.activated ? "activated" : sp.reset === "done" ? "reset" : sp.link === "expired" ? "link"
    : sp.email === "changed" ? "emailChanged" : sp.email === "expired" ? "emailExpired" : sp.signedout === "password" ? "password" : sp.code === "expired" ? "code" : null;
  const notice = key ? notices[key] : null;
  return (
    <section className="panel stack auth-card" aria-labelledby="t">
      <div className="stack-sm">
        <h1 id="t" className="display auth-title">כניסה לחשבון</h1>
        <p className="muted">לאור ולמתאמנים שלה. חשבון אחד לכל מה שצריך: אימונים, התקדמות והפרטים שלך.</p>
      </div>
      {reviewTools() && (
        <div className="banner banner--info stack-sm" role="note">
          <b>גרסת בדיקה: כניסה מהירה בלי משתמש</b>
          <div className="row">
            <form action={demoLogin.bind(null, "coach")}><button className="btn btn--sm btn--primary">כמאמנת</button></form>
            <form action={demoLogin.bind(null, "trainee")}><button className="btn btn--sm btn--primary">כמתאמנת</button></form>
            <form action={demoLogin.bind(null, "newbie")}><button className="btn btn--sm btn--quiet">כמתאמנת חדשה</button></form>
          </div>
        </div>
      )}
      {notice && <p className={`banner banner--${notice[0]}`} role="status"><Icon name={notice[0] === "ok" ? "check" : "info"} size={18} />{notice[1]}</p>}
      <LoginForm next={sp.next ?? ""} />
      <div className="auth-alt">
        {gate.open
          ? <p>עדיין אין לך חשבון? <Link href="/register">הרשמה</Link></p>
          : <p>עדיין אין לך חשבון? <a href="https://wa.me/972503501535" rel="noopener" target="_blank">כתבו לאור</a> והיא תשלח הזמנה.</p>}
      </div>
      <Link className="auth-back" href="/"><Icon name="back" size={16} />לדף הבית</Link>
    </section>
  );
}
