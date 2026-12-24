import Link from "next/link";
import { Icon, type IconName } from "@/components/ui/icons";
import { signOutAction } from "@/app/(auth)/actions";
export const metadata = { title: "תפריט" };
const places: [string, IconName, string, string][] = [
  ["/coach/reports", "chart", "דוחות העסק", "הכנסות, תשלומים וייצוא"],
  ["/coach/settings/leads", "inbox", "פניות מהאתר", "מי השאירה פרטים"],
  ["/coach/settings/website", "globe", "האתר", "הדף הציבורי, עריכה ופרסום"],
  ["/coach/settings", "settings", "הגדרות", "אימונים, הזמנות, מחירון ושעות שקט"],
  ["/coach/account", "user", "החשבון שלי", "שם, סיסמה וכניסה"],
];
/** Everything outside the bottom bar. */
export default function Menu() {
  return (
    <div className="stack" style={{ gap: 20 }}>
      <header className="page-head"><div><h1>תפריט</h1></div></header>
      <nav className="morepanel" aria-label="תפריט">
        {places.map(([href, icon, label, about]) => <Link key={href} href={href}><Icon name={icon} /><span>{label}<small className="meta">{about}</small></span></Link>)}
      </nav>
      <form action={signOutAction}><button className="btn btn--quiet" type="submit"><Icon name="logout" />יציאה מהחשבון</button></form>
    </div>
  );
}
