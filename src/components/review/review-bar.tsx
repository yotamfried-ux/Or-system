"use client";
import { usePathname } from "next/navigation";
import { demoLogin, viewAsVisitor } from "@/app/review/actions";

const designs: [string, string][] = [["i2", "נוכחי"], ["a", "A · צילום"], ["b", "B · נתונים"], ["c", "C · פוסטרים"]];
type Role = "visitor" | "coach" | "trainee" | "newbie";

/** Review-only navigation (rendered only on the local stack or a REVIEW_DEPLOYMENT): design + "view as" in buttons, no URLs to type. */
export function ReviewBar({ current, role }: { current: string; role: Role }) {
  const path = usePathname() ?? "/";
  const roles: [Role, string, () => Promise<void>][] = [
    ["visitor", "מבקרת באתר", viewAsVisitor], ["coach", "מאמנת", demoLogin.bind(null, "coach")],
    ["trainee", "מתאמנת", demoLogin.bind(null, "trainee")], ["newbie", "מתאמנת חדשה", demoLogin.bind(null, "newbie")],
  ];
  return (
    <div className="review-bar" role="region" aria-label="סרגל גרסת בדיקה">
      <a href="/review" className="review-bar__home"><span className="review-bar__long">גרסת בדיקה · </span>הסבר</a>
      <div className="review-bar__group" role="group" aria-label="עיצוב">
        <span className="review-bar__label">עיצוב:</span>
        {designs.map(([v, l]) => <a key={v} href={`/review/variant?v=${v}&next=${encodeURIComponent(path)}`} aria-current={current === v ? "true" : undefined}>{l}</a>)}
      </div>
      <div className="review-bar__group" role="group" aria-label="צפייה בתור">
        <span className="review-bar__label">צפייה בתור:</span>
        {roles.map(([r, l, act]) => <form key={r} action={act}><button type="submit" aria-current={role === r ? "true" : undefined}>{l}</button></form>)}
      </div>
    </div>
  );
}
