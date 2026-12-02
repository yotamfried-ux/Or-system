"use client";
import { usePathname } from "next/navigation";

const names: [string, string][] = [["i2", "נוכחי"], ["a", "A · צילום"], ["b", "B · נתונים"], ["c", "C · פוסטרים"]];

/** Review-only design switcher (rendered only when variants are enabled). */
export function ReviewBar({ current }: { current: string }) {
  const path = usePathname() ?? "/";
  return (
    <nav className="review-bar" aria-label="גרסת עיצוב לבדיקה">
      <a href="/review" className="review-bar__home">גרסת בדיקה</a>
      {names.map(([v, l]) => <a key={v} href={`/review/variant?v=${v}&next=${encodeURIComponent(path)}`} aria-current={current === v ? "true" : undefined}>{l}</a>)}
    </nav>
  );
}
