import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession, homeFor } from "@/lib/session";
import { LoginForm } from "./form";
import { reviewTools } from "@/lib/review";
import { demoLogin } from "@/app/review/actions";

export const metadata = { title: "כניסה לחשבון" };

const notices: Record<string, [string, string]> = {
  activated: ["ok", "החשבון הופעל. אפשר להיכנס עם כתובת האימייל והסיסמה שבחרת."],
  reset: ["ok", "הסיסמה עודכנה. אפשר להיכנס עם הסיסמה החדשה."],
  link: ["warn", "הקישור פג או כבר נוצל. אפשר לבקש קישור חדש בעמוד \"שכחתי סיסמה\"."],
  emailChanged: ["ok", "כתובת האימייל עודכנה. מעכשיו נכנסים עם הכתובת החדשה."],
  emailExpired: ["warn", "קישור האישור לכתובת החדשה פג או כבר נוצל. אפשר לבקש שינוי מחדש בהגדרות החשבון."],
  password: ["ok", "הסיסמה שונתה. אפשר להיכנס עם הסיסמה החדשה."],
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string; link?: string; activated?: string; email?: string; signedout?: string }> }) {
  const s = await getSession();
  if (s) redirect(homeFor(s));
  const sp = await searchParams;
  const key = sp.activated ? "activated" : sp.reset === "done" ? "reset" : sp.link === "expired" ? "link"
    : sp.email === "changed" ? "emailChanged" : sp.email === "expired" ? "emailExpired" : sp.signedout === "password" ? "password" : null;
  const notice = key ? notices[key] : null;
  return (
    <section className="panel stack auth-card" aria-labelledby="t">
      <div className="stack-sm">
        <h1 id="t" className="display auth-title">כניסה לחשבון</h1>
        <p className="muted">לאור ולמתאמנים שלה. החשבון נפתח בהזמנה מאור.</p>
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
      {notice && <p className={`banner banner--${notice[0]}`} role="status">{notice[1]}</p>}
      <LoginForm next={sp.next ?? ""} />
      <div className="auth-links"><Link href="/reset">שכחתי סיסמה</Link><Link href="/">לדף הבית</Link></div>
    </section>
  );
}
