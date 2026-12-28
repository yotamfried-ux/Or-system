import Link from "next/link";
import "./shell.css";
import { Wordmark } from "@/components/ui/brand";
import { BottomNav, NavLinks, type NavItem } from "./nav";

export const traineeNav: NavItem[] = [
  { href: "/app", label: "היום", icon: "home" },
  { href: "/app/program", label: "התוכנית", icon: "dumbbell" },
  { href: "/app/progress", label: "התקדמות", icon: "chart" },
  { href: "/app/messages", label: "הודעות", icon: "chat", count: "unread" },
  { href: "/app/account", label: "החשבון שלי", short: "חשבון", icon: "user" },
];

/** Before Or starts a service, only the home status and the account are reachable (the rest is gated server-side). */
export const pendingNav: NavItem[] = [traineeNav[0], traineeNav[traineeNav.length - 1]];

export function TraineeShell({ children, limited = false }: { children: React.ReactNode; limited?: boolean }) {
  const items = limited ? pendingNav : traineeNav;
  return (
    <div className="shell shell--trainee">
      <header className="tnav"><Link href="/app" aria-label="אור · היום" style={{ textDecoration: "none" }}><Wordmark size={26} /></Link>
        <nav aria-label="ניווט ראשי"><NavLinks items={items} className="" /></nav></header>
      <main id="main" className="shell__main" tabIndex={-1}>{children}
        <footer className="shell__access"><Link href="/accessibility">הצהרת נגישות ודיווח על קושי</Link></footer>
      </main>
      <BottomNav items={items} label="ניווט ראשי" />
    </div>
  );
}
