import Link from "next/link";
import { Icon } from "@/components/ui/icons";
import { dayOf, groupsHref, untilText, type GroupItem } from "@/lib/groups";
import "./groups.css";

/** One line that leads to the group workouts, for the home page and the program. A place that waits for an answer comes first.
 *  Without anything to show there is nothing here. */
export function GroupsLink({ items }: { items: GroupItem[] }) {
  if (!items.length) return null;
  const offer = items.find((g) => g.mine === "offered"), mine = items.find((g) => g.mine === "in"), open = items.filter((g) => !g.mine).length;
  const text = offer?.until ? <>התפנה מקום ב<bdi>{offer.label}</bdi>. הוא שמור לך עד {untilText(offer.until)}.</>
    : mine ? <>האימון הקרוב שלך: <bdi>{mine.label}</bdi>, {dayOf(mine.at)}.</> : open ? open === 1 ? "אימון אחד פתוח להרשמה." : `${open} אימונים פתוחים להרשמה.` : "יש לך בקשה שמחכה.";
  return <Link className={`panel grp-link ${offer ? "is-offer" : ""}`} href={groupsHref}><Icon name="users" size={22} /><span><b>אימונים קבוצתיים</b><span>{text}</span></span></Link>;
}
