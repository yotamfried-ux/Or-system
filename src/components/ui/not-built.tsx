import Link from "next/link";
import { Icon } from "./icons";

// Honest NOT IMPLEMENTED state for linked areas not yet built in this review
// round: no fake data, no simulated actions; lists what is pending and why.
export function NotBuilt({ title, ids, what, back }: { title: string; ids: string; what: string[]; back: { href: string; label: string } }) {
  return (
    <div className="stack" data-not-built="" style={{ gap: 20, maxWidth: 720 }}>
      <header className="page-head"><div><h1>{title}</h1><p>האזור הזה עוד לא נבנה בגרסת הבדיקה הנוכחית.</p></div></header>
      <section className="panel stack" role="status">
        <p className="banner banner--info"><Icon name="info" />בסבב הזה מתמקדים קודם באיכות ששת מסכי הליבה. האזור יתחבר לשרת האמיתי בסבב הבא — אין כאן נתונים או פעולות מדומים.</p>
        <div className="stack-sm"><h2 style={{ fontSize: 18 }}>מה יופיע כאן</h2><ul style={{ margin: 0, paddingInlineStart: 20 }}>{what.map((w) => <li key={w}>{w}</li>)}</ul></div>
        <p className="meta">דרישות: <bdi>{ids}</bdi></p>
        <Link className="btn btn--quiet" href={back.href} style={{ justifySelf: "start" }}><Icon name="back" />{back.label}</Link>
      </section>
    </div>
  );
}
