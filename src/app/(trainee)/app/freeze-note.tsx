import { formatShortDate } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import type { Freeze } from "@/server/trainee";

const day = (d: string) => <bdi className="num">{formatShortDate(d + "T12:00:00Z")}</bdi>;

export function FreezeNote({ freeze }: { freeze: Freeze }) {
  return <p className="banner banner--info" role="status"><Icon name="info" size={18} /><span>{freeze.now
    ? <><b>המסגרת מוקפאת.</b> היא חוזרת לפעול ב-{day(freeze.ends_on)}.</>
    : <><b>נקבעה הקפאה של המסגרת.</b> היא מתחילה ב-{day(freeze.starts_on)}, והמסגרת חוזרת לפעול ב-{day(freeze.ends_on)}.</>}</span></p>;
}
