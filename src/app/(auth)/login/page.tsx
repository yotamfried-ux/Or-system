import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession, homeFor } from "@/lib/session";
import { LoginForm } from "./form";
import { reviewDeployment } from "@/lib/variant";
import { demoLogin } from "@/app/review/actions";

export const metadata = { title: "כניסה" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string; link?: string }> }) {
  const s = await getSession();
  if (s) redirect(homeFor(s));
  const sp = await searchParams;
  return (
    <section className="panel stack" aria-labelledby="t">
      <div className="stack-sm">
        <h1 id="t" className="display" style={{ fontSize: 30 }}>כניסה לחשבון</h1>
        <p className="muted">למתאמנות ולאור. אין לך חשבון? החשבון נפתח דרך הזמנה מאור.</p>
      </div>
      {(reviewDeployment() || process.env.NODE_ENV !== "production") && (
        <div className="banner banner--info stack-sm" role="note">
          <b>גרסת בדיקה: כניסה מהירה בלי משתמש</b>
          <div className="row">
            <form action={demoLogin.bind(null, "coach")}><button className="btn btn--sm btn--primary">כמאמנת</button></form>
            <form action={demoLogin.bind(null, "trainee")}><button className="btn btn--sm btn--primary">כמתאמנת</button></form>
            <form action={demoLogin.bind(null, "newbie")}><button className="btn btn--sm btn--quiet">כמתאמנת חדשה</button></form>
          </div>
        </div>
      )}
      {sp.reset === "done" && <p className="banner banner--ok" role="status">הסיסמה עודכנה. אפשר להיכנס עם הסיסמה החדשה.</p>}
      {sp.link === "expired" && <p className="banner banner--warn" role="status">הקישור פג או כבר נוצל. אפשר לבקש קישור חדש.</p>}
      <LoginForm next={sp.next ?? ""} />
      <Link href="/reset">שכחתי סיסמה</Link>
    </section>
  );
}
