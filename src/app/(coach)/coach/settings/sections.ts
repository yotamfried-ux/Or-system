import type { IconName } from "@/components/ui/icons";

export type Section = { key: "training" | "booking" | "prices" | "business" | "alerts" | "leads" | "privacy"; title: string; about: string; icon: IconName; owner: boolean };
export const sections: Section[] = [
  { key: "training", title: "אימונים ומעקב", about: "סטים, חזרות ומנוחה קבועים, מדידות ושאלונים", icon: "dumbbell", owner: false },
  { key: "booking", title: "הזמנות וביטולים", about: "שעות פתוחות, הזזה וביטול", icon: "calendar", owner: true },
  { key: "prices", title: "מחירון", about: "מסלולים, מחירים ותדירות מדידות", icon: "card", owner: true },
  { key: "business", title: "פרטי העסק והאתר", about: "שם, טלפון, דף הנחיתה ותמונות", icon: "globe", owner: true },
  { key: "alerts", title: "התראות ושעות שקט", about: "מתי לא שולחים התראות", icon: "clock", owner: true },
  { key: "leads", title: "פניות מהאתר", about: "מי השאירה פרטים, ומה המצב", icon: "inbox", owner: true },
  { key: "privacy", title: "פרטיות ומשפטי", about: "מסמכים בתוקף, בקשות פרטיות ונתוני שימוש", icon: "shield", owner: false },
];
/** Where the parts of the one long page went. Old links still arrive. */
export const moved: Record<string, Section["key"]> = {
  "followup": "training", "bk-t": "booking", "catalog": "prices", "lp-t": "business", "bp-t": "business", "nt-t": "alerts", "ld-t": "leads", "privacyQueue": "privacy", "leg-t": "privacy", "pi-t": "privacy",
};
