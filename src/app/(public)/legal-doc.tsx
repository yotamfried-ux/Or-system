import {WHATSAPP,waLink} from "@/content/business";
import Link from "next/link";
import { requestDb } from "@/lib/db/server";
import { Wordmark } from "@/components/ui/brand";

// L02/L11/L12/LP06: shows only operator-approved published text. Nothing is
// invented here; until approval the page says so plainly.
export async function LegalDoc({ kind, title }: { kind: "privacy_notice" | "accessibility" | "terms"; title: string }) {
  type Doc = { version: number; content: { title?: string; text?: string; sections?: { heading: string; body: string }[] }; approved_at: string };
  let doc = null as Doc | null;
  const storeDb = await requestDb();
  const { data } = await storeDb.rpc("published_content_v1", { p_kind: kind });
  doc = (data as Doc | null) ?? null;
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
            <p>אנחנו עובדים על הנגשת האתר והאפליקציה. מטרתנו היא לאפשר שימוש גם במקלדת, בהגדלת תצוגה ובטכנולוגיות מסייעות.</p>
            <section className="stack-sm">
              <h2 style={{ fontSize: 22 }}>התאמות שביצענו</h2>
              <ul style={{ lineHeight: 1.8 }}>
                <li>קישור דילוג לתוכן הראשי בתחילת הדף.</li>
                <li>כותרות ותוויות בעברית ותצוגה מימין לשמאל.</li>
                <li>התאמת התצוגה למסכים צרים, כולל בדוחות הכספיים ובעורך התרגילים.</li>
              </ul>
            </section>
            <section className="stack-sm">
              <h2 style={{ fontSize: 22 }}>מה עדיין בבדיקה</h2>
              <p>בדיקות הניגודיות, השימוש בקוראי מסך ונגישות המסמכים להורדה טרם הסתיימו. אנחנו בודקים את האתר לפי ת״י 5568, ובנוסף לפי הנחיות <bdi lang="en">WCAG 2.2 AA</bdi>. עדיין אין אישור לעמידה מלאה בדרישות.</p>
            </section>
          </>
        ) : (
          <div className="banner banner--info" role="status">
            <p>הנוסח המלא של העמוד הזה בהכנה ויפורסם לאחר אישור משפטי ואישור של אור.</p>
          </div>
        )}
        {kind==="accessibility" && <section className="stack-sm" aria-labelledby="access-contact">
          <h2 id="access-contact" style={{fontSize:22}}>דיווח על בעיית נגישות ובקשת חלופה</h2>
          <p>אפשר לפנות לבית העסק בטלפון או בהודעה. כדאי לציין באיזה עמוד נתקלתם בקושי ומה רציתם לעשות. אין צורך למסור סיסמה או מידע רפואי.</p>
          <p><a href={"tel:"+WHATSAPP.international}>התקשרו למספר <bdi dir="ltr">{WHATSAPP.local}</bdi></a></p>
          <p><a href={waLink({text:"היי אור, אני רוצה לפנות בנושא נגישות."})} rel="noreferrer">פתיחת שיחה בנושא נגישות בוואטסאפ</a></p>
        </section>}
        <p><Link href="/">חזרה לדף הבית</Link></p>
      </main>
    </div>
  );
}
