import Link from "next/link";
import "./shell.css";
import { Wordmark } from "@/components/ui/brand";
import { BottomNav, NavLinks, type NavItem } from "./nav";

export const traineeNav: NavItem[] = [
  { href: "/app", label: "היום", icon: "home" },
  { href: "/app/progress", label: "התקדמות", icon: "chart" },
  { href: "/app/calendar", label: "לוח שנה", icon: "calendar" },
  { href: "/app/messages", label: "הודעות", icon: "chat" },
  { href: "/app/account", label: "חשבון", icon: "user" },
];

export function TraineeShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="shell shell--trainee">
      <header className="tnav"><Link href="/app" aria-label="אור · היום" style={{ textDecoration: "none" }}><Wordmark size={26} /></Link>
        <nav aria-label="ניווט ראשי"><NavLinks items={traineeNav} className="" /></nav></header>
      <main id="main" className="shell__main" tabIndex={-1}>{children}</main>
      <BottomNav items={traineeNav} label="ניווט ראשי" />
    </div>
  );
}
