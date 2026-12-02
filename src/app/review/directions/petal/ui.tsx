import Link from "next/link";
import type { ReactNode } from "react";

type IconName = "home" | "users" | "list" | "calendar" | "chat" | "chart" | "settings" | "alert" | "check" | "play" | "search" | "plus" | "download" | "clock" | "up" | "down" | "video" | "swap" | "file" | "heart" | "more" | "camera" | "send" | "pause" | "reset";

const paths: Record<IconName, ReactNode> = {
  home: <path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z" />,
  users: <><circle cx="9" cy="8.5" r="3.2" /><path d="M3.5 19c.4-3 2.7-4.8 5.5-4.8s5.1 1.8 5.5 4.8M15.5 5.6a3 3 0 0 1 0 5.8M17.5 14.6c1.7.6 2.8 2.1 3 4.4" /></>,
  list: <path d="M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" />,
  calendar: <><rect x="4" y="5.5" width="16" height="14.5" rx="2.5" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" /></>,
  chat: <path d="M5 5.5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H10l-4.5 3.5V16.5H5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z" />,
  chart: <path d="M4.5 19.5h15M7 16v-4M11.5 16V8M16 16v-6.5" />,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 3.5v2.2M12 18.3v2.2M20.5 12h-2.2M5.7 12H3.5M18 6l-1.6 1.6M7.6 16.4 6 18M18 18l-1.6-1.6M7.6 7.6 6 6" /></>,
  alert: <><path d="M12 4 21 19.5H3z" /><path d="M12 10v4.2M12 16.8h.01" /></>,
  check: <path d="m5 12.5 4.2 4.2L19 7" />,
  play: <path d="M8 5.5v13l10.5-6.5z" />,
  search: <><circle cx="11" cy="11" r="6" /><path d="m19.5 19.5-4-4" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  download: <path d="M12 4.5v10M7.5 10.5 12 15l4.5-4.5M5 19.5h14" />,
  clock: <><circle cx="12" cy="12" r="8" /><path d="M12 7.5V12l3 2" /></>,
  up: <path d="m6.5 14.5 5.5-5.5 5.5 5.5" />,
  down: <path d="m6.5 9.5 5.5 5.5 5.5-5.5" />,
  video: <><rect x="3.5" y="6" width="12.5" height="12" rx="2" /><path d="m16 10.5 4.5-2.5v8l-4.5-2.5" /></>,
  swap: <path d="M7 7.5h12l-3.5-3.5M17 16.5H5l3.5 3.5" />,
  file: <><path d="M7 3.5h7l4.5 4.5V20a.5.5 0 0 1-.5.5H7a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5z" /><path d="M13.5 3.5V8.5h5" /></>,
  heart: <path d="M12 19.5s-7.5-4.4-7.5-10A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 7.5 2.5c0 5.6-7.5 10-7.5 10z" />,
  more: <path d="M5.5 12h.01M12 12h.01M18.5 12h.01" />,
  camera: <><path d="M4 8.5h3l1.5-2.5h7L17 8.5h3v10H4z" /><circle cx="12" cy="13" r="3.2" /></>,
  send: <path d="M20 4 9.5 14.5M20 4l-6.5 16-4-5.5L4 10.5z" />,
  pause: <path d="M9 6v12M15 6v12" />,
  reset: <path d="M5 12a7 7 0 1 0 2.2-5.1M5 4.5v4h4" />,
};

export function Icon({ name, size = 20, label }: { name: IconName; size?: number; label?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden={label ? undefined : true} role={label ? "img" : undefined} aria-label={label}>
      {paths[name]}
    </svg>
  );
}

/** Four-petal mark: the OR signature, also used as the weekly path marker. */
export function Petal({ state = "empty", size = 40, label }: { state?: "empty" | "done" | "today" | "rest" | "brand"; size?: number; label?: string }) {
  return (
    <svg className={`petal petal--${state}`} width={size} height={size} viewBox="0 0 40 40" aria-hidden={label ? undefined : true} role={label ? "img" : undefined} aria-label={label}>
      <path d="M20 3c4.6 0 7.4 3.8 7.4 8.2 0 .9-.1 1.6-.3 2.3.7-.2 1.4-.3 2.3-.3 4.4 0 8.2 2.8 8.2 6.8s-3.8 6.8-8.2 6.8c-.9 0-1.6-.1-2.3-.3.2.7.3 1.4.3 2.3 0 4.4-2.8 8.2-7.4 8.2s-7.4-3.8-7.4-8.2c0-.9.1-1.6.3-2.3-.7.2-1.4.3-2.3.3C6.2 26.8 2.4 24 2.4 20s3.8-6.8 8.2-6.8c.9 0 1.6.1 2.3.3-.2-.7-.3-1.4-.3-2.3C12.6 6.8 15.4 3 20 3z" />
    </svg>
  );
}

const coachNav = [
  { href: "coach", label: "היום שלי", short: "היום", icon: "home" as const },
  { href: "clients", label: "הלקוחות שלי", short: "לקוחות", icon: "users" as const },
  { href: "builder", label: "תוכניות אימון", short: "תוכניות", icon: "list" as const },
  { href: "#calendar", label: "לוח שנה", short: "לוח שנה", icon: "calendar" as const },
  { href: "#messages", label: "הודעות", short: "הודעות", icon: "chat" as const },
  { href: "#reports", label: "דוחות העסק", short: "דוחות", icon: "chart" as const },
];

export function CoachShell({ current, children }: { current: string; children: ReactNode }) {
  const base = "/review/directions/petal/";
  return (
    <div className="p-coach">
      <nav className="p-rail" aria-label="ניווט ראשי">
        <Link href={base + "coach"} className="p-rail__brand" aria-label="OR · דף הבית"><Petal state="brand" size={34} /><span>OR</span></Link>
        <ul>
          {coachNav.map((n) => (
            <li key={n.label}>
              <Link href={n.href.startsWith("#") ? n.href : base + n.href} aria-current={n.href === current ? "page" : undefined} className="p-rail__item">
                <Icon name={n.icon} /><span>{n.label}</span>
              </Link>
            </li>
          ))}
        </ul>
        <Link href="#settings" className="p-rail__item p-rail__settings"><Icon name="settings" /><span>הגדרות</span></Link>
      </nav>
      <div className="p-coach__main">{children}</div>
      <nav className="p-dock" aria-label="ניווט ראשי">
        {[coachNav[0], coachNav[1], coachNav[3], coachNav[4]].map((n) => (
          <Link key={n.label} href={n.href.startsWith("#") ? n.href : base + n.href} aria-current={n.href === current ? "page" : undefined}>
            <Icon name={n.icon} /><span>{n.short}</span>
          </Link>
        ))}
        <Link href="#more"><Icon name="more" /><span>עוד</span></Link>
      </nav>
    </div>
  );
}

export function TraineeDock({ current }: { current: string }) {
  const base = "/review/directions/petal/";
  const items = [
    { href: base + "home", key: "home", label: "היום", icon: "home" as const },
    { href: "#progress", key: "progress", label: "התקדמות", icon: "chart" as const },
    { href: "#calendar", key: "calendar", label: "לוח שנה", icon: "calendar" as const },
    { href: "#messages", key: "messages", label: "הודעות", icon: "chat" as const },
    { href: "#account", key: "account", label: "חשבון", icon: "users" as const },
  ];
  return (
    <nav className="p-dock p-dock--trainee" aria-label="ניווט ראשי">
      {items.map((n) => (
        <Link key={n.key} href={n.href} aria-current={n.key === current ? "page" : undefined}><Icon name={n.icon} /><span>{n.label}</span></Link>
      ))}
    </nav>
  );
}
