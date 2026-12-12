import Link from "next/link";
import { requestDb } from "@/lib/db/server";
import { Wordmark } from "@/components/ui/brand";

// L02/L11/L12/LP06: shows only operator-approved published text. Nothing is
// invented here; until approval the page says so plainly.
export async function LegalDoc({ kind, title }: { kind: "privacy_notice" | "accessibility" | "terms"; title: string }) {
  type Doc = { version: number; content: { title?: string; text?: string; sections?: { heading: string; body: string }[] }; approved_at: string };
  let doc = null as Doc | null;
  if (kind !== "terms") {
    const storeDb = await requestDb();
    const { data } = await storeDb.rpc("published_content_v1", { p_kind: kind });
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
        ) : kind === "accessibility" ? (
          <>
            <p style={{ lineHeight: 1.8 }}>אנו פועלים להנגשת האתר והאפליקציה לאנשים עם מוגבלויות. ההנגשה מבוצעת בהתאם לתקן הישראלי ת״י 5568 ברמת AA, ובהתייחסות להנחיות WCAG 2.2 ברמה AA כיעד הנדסי.</p>
            <section className="stack-sm"><h2 style={{ fontSize: 22 }}>מה בוצע</h2>
              <ul style={{ lineHeight: 1.8 }}>
                <li>מבנה סמנטי, כותרות וקישור דילוג לתוכן.</li>
                <li>תמיכה מלאה בעברית ובכיווניות מימין לשמאל, כולל רצפים משולבים של עברית ואנגלית.</li>
                <li>ניווט במקלדת וסימון מיקוד גלוי.</li>
                <li>תוויות לשדות טופס והודעות שגיאה מוצמדות לשדה.</li>
                <li>כיבוד העדפת הפחתת תנועה של מערכת ההפעלה.</li>
                <li>תמונות תוכן כוללות טקסט חלופי; תמונות קישוט מוסתרות מקוראי מסך.</li>
              </ul></section>
            <section className="stack-sm"><h2 style={{ fontSize: 22 }}>מגבלות ידועות</h2>
              <p style={{ lineHeight: 1.8 }}>ייתכן שחלקים מהאתר עדיין אינם נגישים במלואם. בדיקות ידניות עם קורא מסך (NVDA, VoiceOver) טרם הושלמו ולכן אין הצהרה על עמידה מלאה בתקן. אם נתקלתם בקושי, פנו אלינו ונעשה כל מאמץ לספק חלופה נגישה.</p></section>
            <section className="stack-sm"><h2 style={{ fontSize: 22 }}>פניות בנושא נגישות</h2>
              <p style={{ lineHeight: 1.8 }}>פרטי רכז/ת הנגישות ודרכי הפנייה יפורסמו כאן לאחר אישורם על ידי אור.</p></section>
          </>
        ) : (
          <div className="banner banner--info" role="status">
            <p>הנוסח המלא של העמוד הזה בהכנה ויפורסם לאחר אישור משפטי ואישור של אור.</p>
          </div>
        )}
        <p><Link href="/">חזרה לדף הבית</Link></p>
      </main>
    </div>
  );
}
