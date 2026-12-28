import Link from "next/link";
import { ProgressView } from "@/components/coach/progress-view";
import { Icon } from "@/components/ui/icons";
import { requireCoach } from "@/lib/session";
import { timeAgo } from "@/lib/dates";
import { lastUpdates, type Update } from "@/server/coach-progress";
import { TraineePicker } from "./picker";
import "./progress.css";

export const metadata = { title: "התקדמות" };
const said: Record<Update["what"], string> = { metrics: "מדידה חדשה", checkin: "שאלון מעקב", workout: "סיום אימון" };

/** The progress of every trainee in one place. It opens on whoever has something new. */
export default async function CoachProgress({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const s = await requireCoach(), { c } = await searchParams;
  const people = await lastUpdates(s.userId), who = people.find((p) => p.id === c) ?? people[0];
  const recent = people.filter((p) => p.on).slice(0, 6);
  return (
    <div className="stack pgr">
      <header className="page-head"><div><h1>התקדמות</h1><p>מדידות, התמדה ומה שנכתב לך, לכל מי שבליווי שלך.</p></div></header>
      {!who ? <div className="panel empty"><Icon name="chart" size={28} /><h3>עוד אין מתאמנים</h3><p>אחרי שמישהו יצטרף, ההתקדמות תופיע כאן.</p><Link className="btn btn--primary" href="/coach/clients?invite=1">הזמנת מתאמנת</Link></div> : <>
        {recent.length > 0 && <nav className="pgr-new" aria-label="התעדכן לאחרונה"><h2>התעדכן לאחרונה</h2><ul>{recent.map((p) =>
          <li key={p.id}><Link href={`/coach/progress?c=${p.id}`} scroll={false} aria-current={p.id === who.id ? "true" : undefined}><b><bdi>{p.name}</bdi></b><span>{said[p.what]} · {timeAgo(p.on)}</span></Link></li>)}</ul></nav>}
        <div className="pgr-who"><TraineePicker value={who.id} people={[...people].sort((a, b) => a.name.localeCompare(b.name, "he")).map(({ id, name }) => ({ id, name }))} />
          <div className="row"><Link className="btn" href={`/coach/clients/${who.id}`}>לכרטיס המלא</Link><Link className="btn" href={`/coach/messages/${who.id}`}><Icon name="chat" size={18} />הודעה</Link></div></div>
        <section aria-label={`ההתקדמות של ${who.name}`}><ProgressView id={who.id} /></section></>}
    </div>
  );
}
