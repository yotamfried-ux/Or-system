import { notFound } from "next/navigation";
import { hiddenRobots } from "@/lib/robots-policy";
import { reviewDeployment, variantsEnabled } from "@/lib/variant";
import { Wordmark } from "@/components/ui/brand";
import { demoLogin } from "./actions";
import "./review.css";

export const metadata = { title: "גרסת בדיקה", robots: hiddenRobots() };

export default async function ReviewHome({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!(reviewDeployment() || process.env.NODE_ENV !== "production")) notFound();
  const sp = await searchParams;
  return (
    <main id="main" className="rv">
      <Wordmark size={34} />
      <header className="rv-head">
        <h1 className="display">גרסת בדיקה של המערכת</h1>
        <p>זו סביבת בדיקה עם נתונים מומצאים בלבד: אין כאן לקוחות אמיתיים, תשלומים או שליחת הודעות. הטקסטים שבסוגריים מרובעים ממתינים לנוסח שלך, והתמונות זמניות (נוצרו ב-AI, בלי פנים) עד שיהיו צילומים שלך.</p>
      </header>

      <section className="rv-card" aria-labelledby="rv-nav">
        <h2 id="rv-nav">איך מנווטים</h2>
        <p>בראש כל מסך יש פס כהה עם כל מה שצריך, בלי להקליד כתובות:</p>
        <ul className="rv-list">
          <li><b>עיצוב:</b> מחליף בין ארבעת הכיוונים, ונשאר באותו מסך.</li>
          <li><b>צפייה בתור ״מאמנת״:</b> סביבת העבודה שלך: לוח היום, לקוחות, תוכניות, לוח שנה, הודעות, דוחות והגדרות. התפריט שלה בצד (במחשב) או בתחתית (בטלפון).</li>
          <li><b>צפייה בתור ״מתאמנת״:</b> בדיוק מה שהמתאמנות שלך רואות: האימון של היום, ביצוע אימון, לוח שנה, התקדמות, הודעות וחשבון.</li>
          <li><b>״מתאמנת חדשה״:</b> מה שמתאמנת רואה בפעם הראשונה, אחרי שהזמנת אותה: פרטים, הצהרת בריאות ותקנון.</li>
          <li><b>״מבקרת באתר״:</b> דף הנחיתה הציבורי, כמו שמתעניינת חדשה רואה אותו.</li>
        </ul>
        <p className="meta">במערכת האמיתית יש כניסה אחת: חשבון של מאמנת נכנס לסביבת העבודה, וחשבון של מתאמנת נכנס לאפליקציית המתאמנת.</p>
      </section>

      <section className="rv-card" aria-labelledby="rv-designs">
        <h2 id="rv-designs">ארבעה כיווני עיצוב</h2>
        <p>בכל מסך יש בפינה סרגל קטן להחלפת הכיוון. ההבדלים מופיעים בעיקר בדף הנחיתה, במסך ״היום״ של המתאמנת ובמסך ״היום״ של המאמנת.</p>
        <ul className="rv-list">
          <li><b>נוכחי</b> — הגרסה שנבנתה עד עכשיו: שמש וקשתות, כרטיסים בהירים.</li>
          <li><b>A · צילום</b> — מובל צילום, טיפוגרפיה עדינה, בלי מסגרות.</li>
          <li><b>B · נתונים</b> — השבוע כמכשיר מדידה: חוגה עגולה, גרפים וטבלת שבוע לכל מתאמנת.</li>
          <li><b>C · פוסטרים</b> — שדות צבע מלאים וטיפוגרפיה גדולה בהשראת הפלטה שאהבת.</li>
        </ul>
        {variantsEnabled() && <div className="row">{[["i2", "נוכחי"], ["a", "A"], ["b", "B"], ["c", "C"]].map(([v, l]) => <a key={v} className="btn btn--quiet" href={`/review/variant?v=${v}&next=/`}>דף הנחיתה · {l}</a>)}</div>}
      </section>

      <section className="rv-card" aria-labelledby="rv-demo">
        <h2 id="rv-demo">כניסה לדמו</h2>
        {sp.error && <p className="banner banner--urgent" role="alert">הכניסה לדמו לא הצליחה. נסי שוב בעוד רגע.</p>}
        <div className="rv-roles">
          <form action={demoLogin.bind(null, "coach")}><button className="btn btn--primary">כמאמנת (בעלת העסק)</button><span>לוח היום, לקוחות, תוכניות, לוח שנה, הודעות ודוחות</span></form>
          <form action={demoLogin.bind(null, "trainee")}><button className="btn btn--primary">כמתאמנת (נועה)</button><span>האימון של היום, ביצוע אימון, שאלון, התקדמות</span></form>
          <form action={demoLogin.bind(null, "newbie")}><button className="btn btn--quiet">כמתאמנת חדשה</button><span>תהליך ההצטרפות: פרטים, הצהרת בריאות ותקנון</span></form>
        </div>
        <p className="meta">כל הפעולות בדמו אמיתיות מול השרת, אבל על נתונים מומצאים. אפשר ללחוץ על הכול.</p>
      </section>

      <section className="rv-card" aria-labelledby="rv-tools">
        <h2 id="rv-tools">לכלי בדיקה ובוטים</h2>
        <p>כלים שקוראים כתובות (למשל Gemini) לא יכולים ללחוץ על כפתורים. בשבילם יש <a href="/review/map">מפת מסכים</a> (קישור ישיר לכל מסך, בכל עיצוב ובכל תפקיד), <a href="/llms.txt">llms.txt</a> (אותה מפה בפורמט המקובל לבינה מלאכותית, עם הוראות) ו<a href="/review/shots">צילומי מסך</a> של כל המסכים.</p>
      </section>

      <section className="rv-card" aria-labelledby="rv-open">
        <h2 id="rv-open">מה עוד לא בנוי</h2>
        <p>תמונות התקדמות, עורך דף הנחיתה ועורך מדיניות ההזמנות, תשלומים ואימונים קבוצתיים. אישור רפואי נבדק כרגע רק על ידי מפעיל המערכת.</p>
      </section>
    </main>
  );
}
