import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { Wordmark } from "@/components/ui/brand";

// L02/L11/L12/LP06: shows only operator-approved published text. Nothing is
// invented here; until approval the page says so plainly.
export async function LegalDoc({ kind, title }: { kind: "privacy_notice" | "accessibility" | "terms"; title: string }) {
  type Doc = { version: number; content: { title?: string; text?: string; sections?: { heading: string; body: string }[] }; approved_at: string };
  let doc = null as Doc | null;
  if (kind !== "terms") {
    const supabase = await supabaseServer();
    const { data } = await supabase.rpc("published_content_v1", { p_kind: kind });
    doc = (data as Doc | null) ?? null;
  }
  return (
    <div style={{ width: "min(780px, calc(100% - 32px))", margin: "0 auto", padding: "24px 0 64px" }}>
      <Link href="/" aria-label="אור · לדף הבית" style={{ textDecoration: "none" }}><Wordmark size={28} /></Link>
      <main id="main" className="stack" style={{ marginTop: 32 }}>
        <h1 className="display" style={{ fontSize: "clamp(30px, 5vw, 44px)" }}>{doc?.content.title ?? title}</h1>
        {doc ? (
          <>
            <p className="meta">גרסה <bdi className="num">{doc.version}</bdi></p>
            {doc.content.text && <p style={{ whiteSpace: "pre-line", lineHeight: 1.8 }}>{doc.content.text}</p>}
            {doc.content.sections?.map((s) => <section key={s.heading} className="stack-sm"><h2 style={{ fontSize: 22 }}>{s.heading}</h2><p style={{ whiteSpace: "pre-line", lineHeight: 1.8 }}>{s.body}</p></section>)}
          </>
        ) : (
          <div className="banner banner--info" role="status">
            <p>הנוסח הרשמי של העמוד הזה ממתין לאישור משפטי ולאישור של אור, ולכן עוד לא פורסם. בסביבת הבדיקה הזו אין שימוש בנתונים אמיתיים.</p>
          </div>
        )}
        <p><Link href="/">חזרה לדף הבית</Link></p>
      </main>
    </div>
  );
}
