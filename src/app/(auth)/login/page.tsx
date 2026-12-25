import Link from "next/link";
import { redirect } from "next/navigation";
import { getAnySession, homeFor } from "@/lib/session";
import { safeNext } from "@/lib/auth/next";
import { registrationGate } from "@/server/registration";
import { requestIdentity } from "@/server/auth";
import { LoginForm } from "./form";
import { QuickLogin } from "./quick";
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

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string; link?: string; activated?: string; email?: string; signedout?: string; code?: string; area?: string }> }) {
  // A signed-in visitor goes straight to the area the database role allows (temporary password: its change form).
  const s = await getAnySession();
  const sp = await searchParams;
  if (s) redirect(s.mustChangePassword ? homeFor(s) : safeNext(sp.next, s.role));
  // Asked for one area while the browser is signed in to the other: the form opens and says who stays connected.
  const area = sp.area === "coach" || sp.area === "trainee" ? sp.area : null;
  const connected = area ? await getAnySession(area === "coach" ? "trainee" : "coach") : null;
  const quick = (await requestIdentity()).quick.offered();
  const gate = await registrationGate();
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
      {connected && (
        <p className="banner banner--info" role="status"><Icon name="info" size={18} /><span>
          {area === "coach" ? "כדי להיכנס לאזור המאמנת, יש להזין את פרטי חשבון המאמנת. " : "כדי להיכנס לאזור האישי, יש להזין את פרטי חשבון המתאמן. "}
          החשבון של <bdi>{connected.displayName ?? connected.email}</bdi> נשאר מחובר. <Link href={homeFor(connected)}>{area === "coach" ? "לאזור האישי" : "לאזור המאמנת"}</Link>
        </span></p>
      )}
      {notice && <p className={`banner banner--${notice[0]}`} role="status"><Icon name={notice[0] === "ok" ? "check" : "info"} size={18} />{notice[1]}</p>}
      {quick && <QuickLogin next={sp.next ?? ""} />}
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
