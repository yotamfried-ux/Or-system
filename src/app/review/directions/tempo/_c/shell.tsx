import Link from "next/link";
import type { ReactNode } from "react";
import { Brand, Icon } from "./icons";

const base = "/review/directions/tempo";
type Key = "today" | "clients" | "plans" | "calendar" | "messages" | "reports";

const desktop: { key: Key; label: string; icon: string; href: string }[] = [
  { key: "today", label: "היום שלי", icon: "today", href: `${base}/coach` },
  { key: "clients", label: "הלקוחות שלי", icon: "users", href: `${base}/clients` },
  { key: "plans", label: "תוכניות אימון", icon: "plan", href: `${base}/builder` },
  { key: "calendar", label: "לוח שנה", icon: "calendar", href: "#" },
  { key: "messages", label: "הודעות", icon: "message", href: "#" },
  { key: "reports", label: "דוחות העסק", icon: "chart", href: "#" },
];
const mobile: { key: Key | "more"; label: string; icon: string; href: string }[] = [
  { key: "today", label: "היום", icon: "today", href: `${base}/coach` },
  { key: "clients", label: "לקוחות", icon: "users", href: `${base}/clients` },
  { key: "calendar", label: "לוח שנה", icon: "calendar", href: "#" },
  { key: "messages", label: "הודעות", icon: "message", href: "#" },
  { key: "more", label: "עוד", icon: "more", href: "#" },
];

export function CoachShell({ current, children }: { current: Key; children: ReactNode }) {
  const mobileCurrent = current === "plans" ? "more" : current;
  return (
    <div className="t-shell">
      <a className="t-skip" href="#main">דילוג לתוכן</a>
      <aside className="t-side">
        <div className="t-side__brand"><Brand onInk /></div>
        <nav aria-label="ניווט ראשי">
          <ul>
            {desktop.map((n) => (
              <li key={n.key}>
                <Link href={n.href} aria-current={n.key === current ? "page" : undefined}>
                  <Icon name={n.icon} /> <span>{n.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="t-side__foot">
          <Link href="#"><Icon name="gear" /> <span>הגדרות</span></Link>
        </div>
      </aside>
      <header className="t-topbar"><Brand /></header>
      <main id="main" className="t-main">{children}</main>
      <nav className="t-bottomnav" aria-label="ניווט תחתון">
        <ul>
          {mobile.map((n) => (
            <li key={n.key}>
              <Link href={n.href} aria-current={n.key === mobileCurrent ? "page" : undefined}>
                <Icon name={n.icon} /> <span>{n.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
