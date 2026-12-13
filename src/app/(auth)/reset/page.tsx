import { emailConfigured } from "@/server/email";
import { ResetForm } from "./form";

export const metadata = { title: "שכחתי סיסמה" };

export default function ResetPage() {
  return (
    <section className="panel stack auth-card" aria-labelledby="t">
      <div className="stack-sm">
        <h1 id="t" className="display auth-title">שכחתי סיסמה</h1>
        <p className="muted">מזינים את כתובת האימייל של החשבון, ושולחים אליה קישור לבחירת סיסמה חדשה. הקישור לשימוש אחד ובתוקף ל-20 דקות.</p>
      </div>
      <ResetForm delivery={emailConfigured()} />
    </section>
  );
}
