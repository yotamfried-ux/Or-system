import Link from "next/link";
import { cookies } from "next/headers";
import { registrationGate } from "@/server/registration";
import { Icon } from "@/components/ui/icons";
import { Steps } from "../../steps";
import { ResendForm } from "./form";

export const metadata = { title: "אישור כתובת האימייל", robots: { index: false } };

export default async function CheckEmail({ searchParams }: { searchParams: Promise<{ link?: string }> }) {
  const { link } = await searchParams;
  const to = (await cookies()).get("or_reg_to")?.value;
  const gate = await registrationGate();
  const email = to && to.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) ? to : "";
  const expired = link === "expired";
  return (
    <section className="panel stack auth-card" aria-labelledby="t">
      <Steps current={2} />
      <div className="auth-mail" aria-hidden="true"><Icon name="send" size={28} /></div>
      <div className="stack-sm">
        <h1 id="t" className="display auth-title">{expired ? "הקישור כבר לא בתוקף" : "בודקים את האימייל"}</h1>
        {expired
          ? <p className="muted">קישור האישור פג (אחרי 24 שעות) או כבר נוצל. אם החשבון כבר נפתח, אפשר פשוט <Link href="/login">להיכנס</Link>. אחרת, מבקשים קישור חדש.</p>
          : <p className="muted">אם הכתובת {email ? <bdi className="ltr"><b>{email}</b></bdi> : "שהוזנה"} פנויה, נשלח אליה קישור לאישור. לוחצים עליו, והחשבון נפתח וממשיך לשאלון ההיכרות.</p>}
      </div>
      {!expired && (
        <ul className="auth-tips">
          <li>הקישור תקף ל-24 שעות ועובד פעם אחת.</li>
          <li>לא מוצאים? כדאי לבדוק בספאם ובקידומי מכירות.</li>
          <li>כבר יש חשבון עם הכתובת? נשלחה אליה הודעה עם קישור לכניסה במקום.</li>
        </ul>
      )}
      {gate.open && <ResendForm email={email} />}
      <div className="auth-alt"><p>כבר אישרת? <Link href="/login">כניסה לחשבון</Link></p></div>
    </section>
  );
}
