import Link from "next/link";
import { requestIdentity } from "@/server/auth";
import { UpdateForm } from "./form";

export const metadata = { title: "בחירת סיסמה" };

export default async function UpdatePage() {
  const kind = await (await requestIdentity()).auth.recoveryKind();
  if (!kind) return (
    <section className="panel stack auth-card" aria-labelledby="t">
      <h1 id="t" className="display auth-title">הקישור כבר לא בתוקף</h1>
      <p className="muted">קישורי הפעלה ואיפוס הם לשימוש אחד ובתוקף מוגבל. אפשר לבקש קישור חדש לכתובת האימייל של החשבון.</p>
      <Link className="btn btn--primary btn--block" href="/reset">לבקשת קישור חדש</Link>
      <Link href="/login">חזרה לכניסה</Link>
    </section>
  );
  const activation = kind === "activation";
  return (
    <section className="panel stack auth-card" aria-labelledby="t">
      <div className="stack-sm">
        {activation && <p className="auth-step"><span className="num">1</span> מתוך 2 · הגדרת סיסמה</p>}
        <h1 id="t" className="display auth-title">{activation ? "ברוכים הבאים! בוחרים סיסמה לחשבון" : "בחירת סיסמה חדשה"}</h1>
        <p className="muted">{activation
          ? "זה הצעד האחרון בהפעלת החשבון. אחרי השמירה נכנסים עם כתובת האימייל והסיסמה שבחרת."
          : "הסיסמה הקודמת תפסיק לעבוד, וכל המכשירים שמחוברים לחשבון ינותקו."}</p>
      </div>
      <UpdateForm submit={activation ? "הפעלת החשבון" : "שמירת הסיסמה"} />
    </section>
  );
}
