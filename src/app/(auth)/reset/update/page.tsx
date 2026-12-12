import { UpdateForm } from "./form";
export const metadata = { title: "סיסמה חדשה" };
export default async function UpdatePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return (
    <section className="panel stack" aria-labelledby="t">
      <h1 id="t" className="display" style={{ fontSize: 28 }}>בחירת סיסמה חדשה</h1>
      <UpdateForm token={token} />
    </section>
  );
}
