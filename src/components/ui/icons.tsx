import type { ReactNode } from "react";

export type IconName =
  | "home" | "users" | "list" | "calendar" | "chat" | "chart" | "settings" | "alert" | "check" | "play" | "search" | "filter" | "plus" | "download"
  | "clock" | "up" | "down" | "video" | "swap" | "file" | "heart" | "more" | "camera" | "send" | "pause" | "reset" | "x" | "user" | "lock"
  | "arrow" | "back" | "cloud" | "cloudOff" | "edit" | "trash" | "star" | "eye" | "link" | "dumbbell" | "info" | "logout" | "globe" | "inbox" | "fingerprint" | "menu" | "minus" | "card" | "shield";

const paths: Record<IconName, ReactNode> = {
  home: <path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z" />,
  users: <><circle cx="9" cy="8.5" r="3.2" /><path d="M3.5 19c.4-3 2.7-4.8 5.5-4.8s5.1 1.8 5.5 4.8M15.5 5.6a3 3 0 0 1 0 5.8M17.5 14.6c1.7.6 2.8 2.1 3 4.4" /></>,
  user: <><circle cx="12" cy="8.5" r="3.5" /><path d="M5 20c.6-3.6 3.4-5.6 7-5.6s6.4 2 7 5.6" /></>,
  list: <path d="M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" />,
  calendar: <><rect x="4" y="5.5" width="16" height="14.5" rx="2.5" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" /></>,
  chat: <path d="M5 5.5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H10l-4.5 3.5V16.5H5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z" />,
  chart: <path d="M4.5 19.5h15M7 16v-4M11.5 16V8M16 16v-6.5" />,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M10.4 3.5h3.2l.5 2.3 1.9 1.1 2.3-.7 1.6 2.8-1.8 1.6v2.8l1.8 1.6-1.6 2.8-2.3-.7-1.9 1.1-.5 2.3h-3.2l-.5-2.3L8 17.1l-2.3.7L4.1 15l1.8-1.6v-2.8L4.1 9l1.6-2.8 2.3.7 1.9-1.1z" /></>,
  alert: <><path d="M12 4 21 19.5H3z" /><path d="M12 10v4.2M12 16.8h.01" /></>,
  info: <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8h.01" /></>,
  check: <path d="m5 12.5 4.2 4.2L19 7" />,
  play: <path d="M8 5.5v13l10.5-6.5z" />,
  filter: <path d="M4 7h16M7 12h10M10 17h4" />,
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
  card: <><rect x="3" y="5.5" width="18" height="13" rx="2.5" /><path d="M3 10h18M7 15h3" /></>,
  shield: <path d="M12 3.5 5 6v5.5c0 4.2 2.9 7.3 7 9 4.1-1.7 7-4.8 7-9V6z" />,
  minus: <path d="M5 12h14" />,
  menu: <path d="M4.5 7h15M4.5 12h15M4.5 17h15" />,
  more: <path d="M5.5 12h.01M12 12h.01M18.5 12h.01" />,
  camera: <><path d="M4 8.5h3l1.5-2.5h7L17 8.5h3v10H4z" /><circle cx="12" cy="13" r="3.2" /></>,
  send: <path d="M20 4 9.5 14.5M20 4l-6.5 16-4-5.5L4 10.5z" />,
  pause: <path d="M9 6v12M15 6v12" />,
  reset: <path d="M5 12a7 7 0 1 0 2.2-5.1M5 4.5v4h4" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  lock: <><rect x="5" y="10.5" width="14" height="9.5" rx="2" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></>,
  arrow: <path d="M19 12H5m6-6-6 6 6 6" />,
  back: <path d="M5 12h14m-6-6 6 6-6 6" />,
  cloud: <path d="M7 18.5h10a4 4 0 0 0 .6-8A6 6 0 0 0 6 10.6 4 4 0 0 0 7 18.5z" />,
  cloudOff: <><path d="M7 18.5h10a4 4 0 0 0 .6-8A6 6 0 0 0 6 10.6 4 4 0 0 0 7 18.5z" /><path d="M4 4l16 16" /></>,
  edit: <path d="M4.5 19.5h4l10-10-4-4-10 10zM13 7l4 4" />,
  trash: <path d="M5 7h14M9.5 7V5h5v2M7 7l1 12.5h8L17 7" />,
  star: <path d="m12 4 2.4 5 5.4.6-4 3.7 1.1 5.3L12 16l-4.9 2.6 1.1-5.3-4-3.7 5.4-.6z" />,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /></>,
  link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
  dumbbell: <path d="M6.5 8v8M3.5 10v4M17.5 8v8M20.5 10v4M6.5 12h11" />,
  logout: <path d="M10 5H5.5v14H10M14 8l4 4-4 4M18 12H9" />,
  globe: <><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.5 2.6 3.6 5.4 3.6 8.5s-1.1 5.9-3.6 8.5c-2.5-2.6-3.6-5.4-3.6-8.5S9.5 6.1 12 3.5z" /></>,
  fingerprint: <path d="M12 11.2c.9 0 1.5.7 1.5 1.6 0 2.7-.5 5-1.5 7M8.7 18.6c.8-1.8 1.3-3.7 1.3-5.8a2 2 0 0 1 2-2M15.6 18.8c.7-1.9 1-3.9 1-6a4.6 4.6 0 0 0-9.2 0c0 1.3-.3 2.6-.8 3.8M4.6 13.6c.1-4.2 3.2-7.3 7.4-7.3s7.4 3.2 7.4 7.2M7 4.9a10 10 0 0 1 10 0" />,
  inbox: <path d="M4 13.5h4.5l1.5 2.5h4l1.5-2.5H20M4 13.5 6.5 5h11l2.5 8.5V19H4z" />,
};

export function Icon({ name, size = 20, label, className }: { name: IconName; size?: number; label?: string; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden={label ? undefined : true} role={label ? "img" : undefined} aria-label={label} focusable="false">
      {paths[name]}
    </svg>
  );
}
