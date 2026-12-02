import Link from "next/link";
import type { ReactNode } from "react";

const BASE = "/review/directions/daybook";
export const href = (p: string) => `${BASE}/${p}`;

const PATHS: Record<string, ReactNode> = {
  today: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  users: <><circle cx="9" cy="8.5" r="3.2" /><path d="M3 19c.6-3.3 3-5 6-5s5.4 1.7 6 5" /><path d="M16 5.6a3 3 0 0 1 0 5.8M18.5 14.4c1.6.7 2.5 2.2 2.8 4.1" /></>,
  dumbbell: <><path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11" /></>,
  calendar: <><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  message: <><path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v8a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 3.5V17H6.5A2.5 2.5 0 0 1 4 14.5z" /></>,
  chart: <><path d="M4 20V4M4 20h16" /><path d="M8 16v-4M12.5 16V8M17 16v-6" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8" /></>,
  more: <><circle cx="6" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="18" cy="12" r="1.2" /></>,
  alert: <><path d="M12 4 3 19.5h18z" /><path d="M12 10v4.5M12 17.2v.1" /></>,
  clipboard: <><rect x="5" y="4.5" width="14" height="16" rx="2.5" /><path d="M9 4.5h6v2.5H9zM8.5 12h7M8.5 15.5h4.5" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  shield: <><path d="M12 3.5 5 6v5.5c0 4.2 2.8 7.4 7 9 4.2-1.6 7-4.8 7-9V6z" /><path d="M12 8.5v4M12 15.2v.1" /></>,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  mail: <><rect x="3.5" y="5.5" width="17" height="13" rx="2.5" /><path d="m4 7.5 8 6 8-6" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  download: <><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" /></>,
  up: <path d="m6 14 6-6 6 6" />,
  down: <path d="m6 10 6 6 6-6" />,
  trash: <><path d="M5 7h14M9.5 7V4.5h5V7M7 7l.8 12.5h8.4L17 7" /></>,
  play: <path d="M8 5.5v13l10.5-6.5z" />,
  reset: <><path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5" /><path d="M4 4.5v4h4" /></>,
  moon: <path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z" />,
  camera: <><path d="M4 8.5A2.5 2.5 0 0 1 6.5 6H8l1.3-2h5.4L16 6h1.5A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z" /><circle cx="12" cy="12.5" r="3.3" /></>,
  link: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1" /></>,
  phone: <path d="M6.5 4h3l1.5 4-2 1.3a11 11 0 0 0 5.7 5.7l1.3-2 4 1.5v3a2 2 0 0 1-2 2A15 15 0 0 1 4.5 6a2 2 0 0 1 2-2z" />,
  arrowStart: <path d="M19 12H5M11 6l-6 6 6 6" />,
  flag: <><path d="M5 21V4" /><path d="M5 5h12l-2 4 2 4H5" /></>,
  id: <><rect x="3.5" y="5.5" width="17" height="13" rx="2.5" /><circle cx="9" cy="11" r="2" /><path d="M6.5 16c.4-1.4 1.4-2 2.5-2s2.1.6 2.5 2M14.5 10.5H18M14.5 14H18" /></>,
};

export function Icon({ name, size = 20, className }: { name: string; size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {PATHS[name]}
    </svg>
  );
}

/** Circular progress. value 0..1. Fills in reading direction (mirrored for RTL). */
export function Ring({ value, size = 160, stroke = 12, children, tone = "blue", label }: {
  value: number; size?: number; stroke?: number; children?: ReactNode; tone?: "blue" | "yellow" | "navy"; label?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="db-ring" style={{ width: size, height: size }} role={label ? "img" : undefined} aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" style={{ transform: "scaleX(-1) rotate(-90deg)" }}>
        <circle className="db-ring-track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} />
        <circle className={`db-ring-bar is-${tone}`} cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke}
          strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v)} />
      </svg>
      <div className="db-ring-center">{children}</div>
    </div>
  );
}

export function Brand() {
  return (
    <span className="db-brand">
      <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
        <circle cx="15" cy="15" r="11" fill="none" stroke="currentColor" strokeWidth="3" opacity=".35" />
        <path d="M15 4a11 11 0 0 1 11 11" fill="none" stroke="var(--db-yellow)" strokeWidth="3" strokeLinecap="round" />
      </svg>
      <span className="db-brand-text"><span className="db-brand-name">OR</span><span className="db-brand-sub">Daybook</span></span>
    </span>
  );
}

const NAV = [
  { key: "coach", label: "היום שלי", icon: "today", to: href("coach") },
  { key: "clients", label: "הלקוחות שלי", icon: "users", to: href("clients") },
  { key: "builder", label: "תוכניות אימון", icon: "dumbbell", to: href("builder") },
  { key: "calendar", label: "לוח שנה", icon: "calendar", to: "#" },
  { key: "messages", label: "הודעות", icon: "message", to: "#" },
  { key: "reports", label: "דוחות העסק", icon: "chart", to: "#" },
];
const TABS = [
  { key: "coach", label: "היום", icon: "today", to: href("coach") },
  { key: "clients", label: "לקוחות", icon: "users", to: href("clients") },
  { key: "calendar", label: "לוח שנה", icon: "calendar", to: "#" },
  { key: "messages", label: "הודעות", icon: "message", to: "#" },
  { key: "builder", label: "עוד", icon: "more", to: href("builder") },
];

export function Shell({ active, children }: { active: string; children: ReactNode }) {
  return (
    <div className="db-shell">
      <aside className="db-rail">
        <Brand />
        <nav aria-label="ניווט ראשי" className="db-rail-nav">
          <ul>
            {NAV.map((n) => (
              <li key={n.key}>
                <Link href={n.to} aria-current={active === n.key ? "page" : undefined} className="db-rail-link">
                  <Icon name={n.icon} /> <span>{n.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="db-rail-foot">
          <Link href="#" className="db-rail-link is-quiet"><Icon name="settings" /> <span>הגדרות</span></Link>
          <p className="db-rail-who">אור · מאמנת</p>
        </div>
      </aside>
      <div className="db-body">
        <main id="main" className="db-main">{children}</main>
      </div>
      <nav className="db-tabs" aria-label="ניווט תחתון">
        <ul>
          {TABS.map((n) => (
            <li key={n.key}>
              <Link href={n.to} aria-current={active === n.key ? "page" : undefined} className="db-tab">
                <Icon name={n.icon} size={22} /> <span>{n.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

export function Initials({ name }: { name: string }) {
  const parts = name.trim().split(/\s+/);
  const t = parts.length > 1 ? parts[0][0] + parts[1][0] : parts[0].slice(0, 2);
  return <span className="db-avatar" aria-hidden="true">{t}</span>;
}
