import { UpdateForm } from "./form";
export const metadata = { title: "סיסמה חדשה" };
export default function UpdatePage() {
  return (
    <section className="panel stack" aria-labelledby="t">
      <h1 id="t" className="display" style={{ fontSize: 28 }}>בחירת סיסמה חדשה</h1>
      <UpdateForm />
    </section>
  );
}
