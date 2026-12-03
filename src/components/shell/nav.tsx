"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/ui/icons";

export type NavItem = { href: string; label: string; short?: string; icon: IconName; match?: string };

function isCurrent(path: string, item: NavItem) {
  const base = item.match ?? item.href;
  // "Today" also owns the workout it launches; other home-level paths belong to their own tab.
  if (base === "/app") return path === base || path.startsWith("/app/workout/");
  return base === "/coach" ? path === base : path === base || path.startsWith(base + "/");
}

export function NavLinks({ items, className }: { items: NavItem[]; className: string }) {
  const path = usePathname();
  return (
    <>
      {items.map((n) => (
        <Link key={n.href} href={n.href} className={className} aria-current={isCurrent(path, n) ? "page" : undefined}>
          <Icon name={n.icon} /><span>{n.label}</span>
        </Link>
      ))}
    </>
  );
}

export function BottomNav({ items, label }: { items: NavItem[]; label: string }) {
  const path = usePathname();
  return (
    <nav className="bottomnav" aria-label={label}>
      {items.map((n) => (
        <Link key={n.href} href={n.href} aria-current={isCurrent(path, n) ? "page" : undefined}>
          <Icon name={n.icon} size={22} /><span>{n.short ?? n.label}</span>
        </Link>
      ))}
    </nav>
  );
}
