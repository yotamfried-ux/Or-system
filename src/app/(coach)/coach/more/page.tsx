import Link from "next/link";
import { Icon } from "@/components/ui/icons";
import { signOutAction } from "@/app/(auth)/actions";
export const metadata = { title: "עוד" };
// Mobile "עוד": the remaining destinations from the desktop rail (SUX01).
export default function More() {
  return (
    <div className="stack" style={{ gap: 20 }}>
      <header className="page-head"><div><h1>עוד</h1></div></header>
      <nav className="morepanel" aria-label="יעדים נוספים">
        <Link href="/coach/account"><Icon name="user" />החשבון שלי</Link>
        <Link href="/coach/programs"><Icon name="list" />תוכניות אימון</Link>
        <Link href="/coach/reports"><Icon name="chart" />דוחות העסק</Link>
        <Link href="/coach/settings"><Icon name="settings" />הגדרות העסק</Link>
      </nav>
      <form action={signOutAction}><button className="btn btn--quiet" type="submit"><Icon name="logout" />יציאה מהחשבון</button></form>
    </div>
  );
}
