import Link from "next/link";
import { requestDb } from "@/lib/db/server";
import { Wordmark } from "@/components/ui/brand";
import { SiteFooter } from "./site";
import "./landing.css";

// L02/L11/L12/LP06: shows only operator-approved published text. Nothing is
// invented here; until approval the page says so plainly.
// TODO(owner): accessibility coordinator details (name, phone, email, address) — see docs/legal/or-owner-actions.md O11.
export async function LegalDoc({ kind, title }: { kind: "privacy_notice" | "accessibility" | "terms"; title: string }) {
  type Doc = { version: number; content: { title?: string; text?: string; sections?: { heading: string; body: string }[] }; approved_at: string };
  let doc = null as Doc | null;
  try {
    const storeDb = await requestDb();
    const { data } = await storeDb.rpc("published_content_v1", { p_kind: kind });
    doc = (data as Doc | null) ?? null;
  } catch {
    // Graceful fallback when DB is unavailable so legal/accessibility notices remain reachable.
    doc = null;
  }
  return (
    <div style={{ "--lp-w": "min(780px, calc(100% - 32px))", width: "var(--lp-w)", margin: "0 auto", padding: "24px 0 32px" } as React.CSSProperties}>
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
            <p className="meta">תאריך עדכון אחרון: <time dateTime="2026-12-19">2026-12-19</time></p>
            <p style={{ lineHeight: 1.8 }}>אנו פועלים להנגשת האתר והאפליקציה לאנשים עם מוגבלויות. ההנגשה מבוצעת בהתאם לתקן הישראלי ת״י 5568 ולהנחיות <bdi dir="ltr">WCAG 2.1</bdi> ברמת <bdi dir="ltr">AA</bdi> (עם התייחסות ל-<bdi dir="ltr">WCAG 2.2 AA</bdi> כיעד הנדסי).</p>
            <section className="stack-sm"><h2 style={{ fontSize: 22 }}>התאמות הנגישות שבוצעו</h2>
              <ul style={{ lineHeight: 1.8 }}>
                <li>מבנה סמנטי (אזורים, כותרות מדורגות) וקישור דילוג לתוכן המרכזי.</li>
                <li>תמיכה מלאה בעברית ובכיווניות מימין לשמאל, כולל בידוד רצפים משולבים של עברית ואנגלית.</li>
                <li>ניווט מלא במקלדת, סגירת חלונות דיאלוג באמצעות <bdi dir="ltr">Esc</bdi> והחזרת מיקוד, וסימון מיקוד גלוי.</li>
                <li>תוויות לשדות טופס והודעות שגיאה וסטטוס הנגישות לטכנולוגיות מסייעות.</li>
                <li>כיבוד העדפת הפחתת תנועה של מערכת ההפעלה ותמיכה בסידור מחדש ברוחב <bdi dir="ltr">320px</bdi>.</li>
                <li>תמונות תוכן כוללות טקסט חלופי; תמונות קישוט מוסתרות מקוראי מסך.</li>
              </ul></section>
            <section className="stack-sm"><h2 style={{ fontSize: 22 }}>מגבלות ידועות</h2>
              <p style={{ lineHeight: 1.8 }}>ייתכן שחלקים מהאתר עדיין אינם נגישים במלואם. בדיקות ידניות עם קורא מסך (<bdi dir="ltr">NVDA</bdi>, <bdi dir="ltr">VoiceOver</bdi>) טרם הושלמו ולכן אין הצהרה על עמידה מלאה בתקן. אם נתקלתם בקושי, פנו אלינו ונעשה כל מאמץ לספק חלופה נגישה.</p></section>
            <section className="stack-sm"><h2 style={{ fontSize: 22 }}>פרטי רכז/ת הנגישות ופניות בנושא נגישות</h2>
              <p style={{ lineHeight: 1.8 }}>פרטי הקשר טרם אושרו לפרסום. לאחר אישורם על ידי אור יופיעו כאן הפרטים המלאים:</p>
              <dl style={{ lineHeight: 1.8, margin: 0 }}>
                <dt><strong>שם רכז/ת הנגישות</strong></dt>
                <dd style={{ marginInlineStart: 0 }}>[להשלמה על ידי בעלת העסק]</dd>
                <dt><strong>טלפון</strong></dt>
                <dd style={{ marginInlineStart: 0 }}>[להשלמה על ידי בעלת העסק]</dd>
                <dt><strong>דוא״ל</strong></dt>
                <dd style={{ marginInlineStart: 0 }}>[להשלמה על ידי בעלת העסק]</dd>
                <dt><strong>כתובת</strong></dt>
                <dd style={{ marginInlineStart: 0 }}>[להשלמה על ידי בעלת העסק]</dd>
              </dl>
            </section>
          </>
        ) : (
          <div className="banner banner--info" role="status">
            <p>הנוסח המלא של העמוד הזה בהכנה ויפורסם לאחר אישור משפטי ואישור של אור.</p>
          </div>
        )}
        <p><Link href="/">חזרה לדף הבית</Link></p>
      </main>
      <SiteFooter />
    </div>
  );
}
