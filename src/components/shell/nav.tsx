"use client";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useInvites, useUnread } from "@/components/chat/live";
import { Icon, type IconName } from "@/components/ui/icons";

export type NavItem = { href: string; label: string; short?: string; icon: IconName; match?: string; /** What waits there, as a number on the menu. */ count?: "unread" | "invites" };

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

/** How many conversations wait to be read, or how many invitations were sent and not used yet. */
function Waiting({ item }: { item: NavItem }) {
  const unread = useUnread(), invites = useInvites(), n = item.count === "invites" ? invites : item.count === "unread" ? unread : 0;
  if (!n) return null;
  const words = item.count === "invites" ? n === 1 ? "הזמנה אחת ממתינה" : `${n} הזמנות ממתינות`
    : item.href.startsWith("/app") ? "יש הודעה חדשה" : n === 1 ? "שיחה אחת עם הודעה חדשה" : `${n} שיחות עם הודעות חדשות`;
  return <span className="nav-new"><span aria-hidden="true">{n > 99 ? "99+" : n}</span><span className="sr-only">{words}</span></span>;
}

export function NavLinks({ items, className }: { items: NavItem[]; className: string }) {
  const path = usePathname();
  return (
    <>
      {items.map((n) => (
        <Link key={n.href} href={n.href} className={className} aria-current={isCurrent(path, n) ? "page" : undefined}>
          <Icon name={n.icon} /><span>{n.label}</span><Waiting item={n} /><Pending />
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
          <Icon name={n.icon} size={22} /><span>{n.short ?? n.label}</span><Waiting item={n} /><Pending />
        </Link>
      ))}
    </nav>
  );
}
