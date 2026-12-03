import { ResetForm } from "./form";
export const metadata = { title: "איפוס סיסמה" };
export default function ResetPage() {
  return (
    <section className="panel stack" aria-labelledby="t">
      <h1 id="t" className="display" style={{ fontSize: 28 }}>איפוס סיסמה</h1>
      <p className="muted">נשלח קישור לאיפוס לכתובת שמחוברת לחשבון.</p>
      <ResetForm />
    </section>
  );
}
