import { signOutAction } from "@/app/(auth)/actions";
import Link from "next/link";
import "./shell.css";
import { Wordmark } from "@/components/ui/brand";
import { Icon } from "@/components/ui/icons";
import { BottomNav, NavLinks, type NavItem } from "./nav";

// The six places used every day are the floating menu of the phone, in the same order as on a computer. The rest is under one labelled menu.
export const coachNav: NavItem[] = [
  { href: "/coach", label: "דשבורד", icon: "home" },
  { href: "/coach/clients", label: "מתאמנים", icon: "users", count: "invites" },
  { href: "/coach/programs", label: "תוכניות", icon: "list" },
  { href: "/coach/calendar", label: "יומן", icon: "calendar" },
  { href: "/coach/progress", label: "התקדמות", icon: "chart" },
  { href: "/coach/messages", label: "הודעות", icon: "chat", count: "unread" },
];
const reports: NavItem = { href: "/coach/reports", label: "דוחות העסק", icon: "card" };

export function CoachShell({ name, owner, children }: { name: string | null; owner: boolean; children: React.ReactNode }) {
  return (
    <div className="shell shell--coach">
      <header className="topbar"><Link href="/coach" aria-label="אור · דשבורד" style={{ textDecoration: "none" }}><Wordmark size={24} /></Link>
        <Link className="btn btn--sm btn--quiet" href="/coach/more"><Icon name="menu" />תפריט</Link></header>
      <main id="main" className="shell__main" tabIndex={-1}>{children}
        <footer className="shell__access"><Link href="/accessibility">הצהרת נגישות ודיווח על קושי</Link></footer>
      </main>
      <nav className="rail" aria-label="ניווט ראשי">
        <Link className="rail__brand" href="/coach" aria-label="אור · דשבורד"><Wordmark size={28} /></Link>
        <NavLinks items={[...coachNav, reports]} className="navlink" />
        <div className="rail__foot">
          <NavLinks items={[{ href: "/coach/account", label: "החשבון שלי", icon: "user" }, { href: "/coach/settings", label: "הגדרות", icon: "settings" }]} className="navlink" />
          <span className="rail__who">{name ?? "חשבון"}{owner ? " · בעלת העסק" : ""}</span>
          <form action={signOutAction}><button className="btn btn--ghost btn--sm" type="submit"><Icon name="logout" />יציאה</button></form>
        </div>
      </nav>
      <BottomNav items={coachNav} label="ניווט ראשי" />
    </div>
  );
}
