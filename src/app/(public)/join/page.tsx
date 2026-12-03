import Link from "next/link";
import { Wordmark } from "@/components/ui/brand";
export const metadata = { title: "הצטרפות בהזמנה", robots: { index: false } };
export default function Join() {
  return (
    <main id="main" className="lp-unpub" style={{ minHeight: "100dvh", display: "grid", placeContent: "center", justifyItems: "center", gap: 16, padding: 24, textAlign: "center" }}>
      <Wordmark size={36} />
      <h1 className="display">הצטרפות בהזמנה</h1>
      <p className="muted" style={{ maxWidth: 460 }}>מסך ההצטרפות (פתיחת חשבון עם כתובת המייל שהוזמנה ואישור ההזמנה) עוד לא נבנה בגרסת הבדיקה הזו. ההזמנה עצמה נשמרה בשרת.</p>
      <Link className="btn btn--primary" href="/login">כניסה לחשבון קיים</Link>
    </main>
  );
}
