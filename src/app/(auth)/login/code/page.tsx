import { redirect } from "next/navigation";
import { requestIdentity } from "@/server/auth";
import { CodeForm } from "./form";

export const metadata = { title: "קוד מאפליקציית האימות" };

export default async function LoginCode({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { auth } = await requestIdentity();
  if (!auth.factorPending()) redirect("/login");
  const { next } = await searchParams;
  return (
    <section className="panel stack auth-card" aria-labelledby="t">
      <div className="stack-sm">
        <span className="auth-step"><span className="num">2</span>שלב שני</span>
        <h1 id="t" className="display auth-title">קוד מאפליקציית האימות</h1>
        <p className="muted">פותחים את אפליקציית האימות בטלפון ומזינים את 6 הספרות שמופיעות עכשיו.</p>
      </div>
      <CodeForm next={next ?? ""} />
    </section>
  );
}
