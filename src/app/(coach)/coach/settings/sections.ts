import type { IconName } from "@/components/ui/icons";

export type Section = { key: "hours" | "moves" | "closed" | "reminders" | "tracking" | "training" | "prices" | "leads" | "privacy"; title: string; about: string; icon: IconName; owner: boolean;
  /** Reached from the home page while something waits there, and not part of the settings list. */ unlisted?: true };
export const sections: Section[] = [
  { key: "hours", title: "שעות עבודה", about: "מתי אפשר להעביר אימון איתך, וכמה זמן הוא נמשך", icon: "clock", owner: true },
  { key: "moves", title: "הזזה וביטול", about: "מי מזיזה אימון, ועד מתי", icon: "swap", owner: true },
  { key: "closed", title: "חופשות וימים סגורים", about: "ימים בלי אימונים איתך", icon: "calendar", owner: true },
  { key: "reminders", title: "תזכורות למתאמנים", about: "מייל לפני אימון וכשמועד משתנה", icon: "chat", owner: false },
  { key: "tracking", title: "מעקב ומדידות", about: "שאלון מעקב, שקילה, היקפים ותמונות", icon: "chart", owner: false },
  { key: "training", title: "ברירות מחדל לאימון", about: "סטים, חזרות ומנוחה בתרגיל חדש", icon: "dumbbell", owner: false },
  { key: "prices", title: "מחירון", about: "מסלולים, מחירים ומה כלול", icon: "card", owner: true },
  { key: "leads", title: "פניות מהאתר", about: "מי השאירה פרטים, ומה המצב", icon: "inbox", owner: true, unlisted: true },
  { key: "privacy", title: "בקשות פרטיות", about: "בקשות של מתאמנים לגבי המידע שלהם", icon: "shield", owner: true, unlisted: true },
];
/** Where the parts of the one long page went. Old links still arrive. */
export const moved: Record<string, Section["key"]> = {
  "followup": "tracking", "bk-t": "moves", "catalog": "prices", "ld-t": "leads", "privacyQueue": "privacy", "pi-t": "privacy",
};
/** Section names from before the list was shortened. */
export const renamed: Record<string, Section["key"] | ""> = { booking: "moves", business: "", alerts: "", website: "" };
