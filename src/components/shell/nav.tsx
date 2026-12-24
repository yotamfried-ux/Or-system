"use client";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useUnread } from "@/components/chat/live";
import { Icon, type IconName } from "@/components/ui/icons";

export type NavItem = { href: string; label: string; short?: string; icon: IconName; match?: string };

function isCurrent(path: string, item: NavItem) {
  const base = item.match ?? item.href;
  // "Today" also owns the workout it launches; other home-level paths belong to their own tab.
  if (base === "/app") return path === base || path.startsWith("/app/workout/");
  return base === "/coach" ? path === base : path === base || path.startsWith(base + "/");
}

/** Marks the tapped destination at once, while its page is still on the way. */
function Pending() {
  const { pending } = useLinkStatus();
  return <span className={pending ? "nav-pending is-pending" : "nav-pending"} aria-hidden="true" />;
}

/** How many conversations wait to be read. */
function Unread({ href }: { href: string }) {
  const n = useUnread();
  if (!n) return null;
  return <span className="nav-new"><span aria-hidden="true">{n > 99 ? "99+" : n}</span><span className="sr-only">{href.startsWith("/app") ? "יש הודעה חדשה" : n === 1 ? "שיחה אחת עם הודעה חדשה" : `${n} שיחות עם הודעות חדשות`}</span></span>;
}

export function NavLinks({ items, className }: { items: NavItem[]; className: string }) {
  const path = usePathname();
  return (
    <>
      {items.map((n) => (
        <Link key={n.href} href={n.href} className={className} aria-current={isCurrent(path, n) ? "page" : undefined}>
          <Icon name={n.icon} /><span>{n.label}</span>{n.href.endsWith("/messages") && <Unread href={n.href} />}<Pending />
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
          <Icon name={n.icon} size={22} /><span>{n.short ?? n.label}</span>{n.href.endsWith("/messages") && <Unread href={n.href} />}<Pending />
        </Link>
      ))}
    </nav>
  );
}
