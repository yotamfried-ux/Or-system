"use client";
import { demoLogin, viewAsVisitor } from "@/app/review/actions";
import "./review-bar.css";
type Role = "visitor" | "coach" | "trainee" | "newbie";

/** Review-only navigation (rendered only on the local stack or a REVIEW_DEPLOYMENT): "view as" in buttons, no URLs to type. */
export function ReviewBar({ role }: { role: Role }) {
  const roles: [Role, string, () => Promise<void>][] = [
    ["visitor", "מבקרת באתר", viewAsVisitor], ["coach", "מאמנת", demoLogin.bind(null, "coach")],
    ["trainee", "מתאמנת", demoLogin.bind(null, "trainee")], ["newbie", "מתאמנת חדשה", demoLogin.bind(null, "newbie")],
  ];
  return (
    <div className="review-bar" role="region" aria-label="סרגל גרסת בדיקה">
      <a href="/review" className="review-bar__home"><span className="review-bar__long">גרסת בדיקה · </span>הסבר</a>
      <div className="review-bar__group" role="group" aria-label="צפייה בתור">
        <span className="review-bar__label">צפייה בתור:</span>
        {roles.map(([r, l, act]) => <form key={r} action={act}><button type="submit" aria-current={role === r ? "true" : undefined}>{l}</button></form>)}
      </div>
    </div>
  );
}
