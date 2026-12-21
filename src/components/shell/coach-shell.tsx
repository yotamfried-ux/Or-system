import { signOutAction } from "@/app/(auth)/actions";
import Link from "next/link";
import "./shell.css";
import { Wordmark } from "@/components/ui/brand";
import { Icon } from "@/components/ui/icons";
import { BottomNav, NavLinks, type NavItem } from "./nav";

// V4 IA (SUX01): six destinations + secondary settings; mobile: five slots with "עוד".
export const coachNav: NavItem[] = [
  { href: "/coach", label: "היום שלי", short: "היום", icon: "home" },
  { href: "/coach/clients", label: "הלקוחות שלי", short: "לקוחות", icon: "users" },
  { href: "/coach/programs", label: "תוכניות אימון", short: "תוכניות", icon: "list" },
  { href: "/coach/calendar", label: "לוח שנה", short: "לוח שנה", icon: "calendar" },
  { href: "/coach/messages", label: "הודעות", short: "הודעות", icon: "chat" },
  { href: "/coach/reports", label: "דוחות העסק", short: "דוחות", icon: "chart" },
];

export function CoachShell({ name, owner, children }: { name: string | null; owner: boolean; children: React.ReactNode }) {
  const mobile: NavItem[] = [coachNav[0], coachNav[1], coachNav[3], coachNav[4], { href: "/coach/more", label: "עוד", icon: "more" }];
  return (
    <div className="shell shell--coach">
      <header className="topbar"><Link href="/coach" aria-label="אור · היום שלי" style={{ textDecoration: "none" }}><Wordmark size={24} /></Link>
        <span className="row" style={{ gap: 4 }}><Link className="iconbtn" href="/coach/account" aria-label="החשבון שלי"><Icon name="user" /></Link>
        <Link className="iconbtn" href="/coach/settings" aria-label="הגדרות"><Icon name="settings" /></Link></span></header>
      <main id="main" className="shell__main" tabIndex={-1}>{children}
        <footer className="shell__access"><Link href="/accessibility">הצהרת נגישות ודיווח על קושי</Link></footer>
      </main>
      <nav className="rail" aria-label="ניווט ראשי">
        <Link className="rail__brand" href="/coach" aria-label="אור · היום שלי"><Wordmark size={28} /></Link>
        <NavLinks items={coachNav} className="navlink" />
        <div className="rail__foot">
          <NavLinks items={[{ href: "/coach/account", label: "החשבון שלי", icon: "user" }, { href: "/coach/settings", label: "הגדרות", icon: "settings" }]} className="navlink" />
          <span className="rail__who">{name ?? "חשבון"}{owner ? " · בעלת העסק" : ""}</span>
          <form action={signOutAction}><button className="btn btn--ghost btn--sm" type="submit"><Icon name="logout" />יציאה</button></form>
        </div>
      </nav>
      <BottomNav items={mobile} label="ניווט ראשי" />
    </div>
  );
}
