import Link from "next/link";

const directions = [
  { slug: "petal", name: "Petal", note: "קנבס בהיר, כרטיסי צילום, נקודת פוקוס צהובה-לימון, ניווט כדור כהה" },
  { slug: "daybook", name: "Daybook", note: "פס ניווט כהה מול קנבס בהיר, כותרות סריף עורכתיות, טיימר מעגלי" },
  { slug: "tempo", name: "Tempo", note: "קינטי וספורטיבי, ספרות גדולות, מסלול שבועי כמסלול ריצה" },
];
const screens = [
  ["coach", "דשבורד מאמנת"], ["clients", "ניהול לקוחות"], ["builder", "בניית תוכנית"],
  ["home", "בית מתאמנת"], ["workout", "אימון פעיל"], ["landing", "דף נחיתה"],
] as const;

export const metadata = { title: "כיווני עיצוב לבחינה" };

export default function Directions() {
  return (
    <main style={{ fontFamily: "system-ui", padding: 24, maxWidth: 960, margin: "0 auto" }}>
      <h1>שלושה כיווני עיצוב — לבחינה פנימית</h1>
      <p>נתונים סינתטיים בלבד. המסכים כאן לא מחוברים לשרת; הם משמשים לבחירת השפה החזותית לפני בניית המוצר.</p>
      {directions.map((d) => (
        <section key={d.slug}>
          <h2>{d.name}</h2>
          <p>{d.note}</p>
          <ul>
            {screens.map(([s, label]) => (
              <li key={s}><Link href={`/review/directions/${d.slug}/${s}`}>{label}</Link></li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
