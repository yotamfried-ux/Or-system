import Link from "next/link";
import { requireCoach } from "@/lib/session";
import { attentionQueue, coachClients, todayAgenda, weekSnapshot } from "@/lib/coach";
import { dayShort, formatDate, formatTime } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import { Ring } from "@/components/ui/brand";
import { HandledButton } from "./handled-button";
import "./today.css";
import { variant } from "@/lib/variant";
import { clientRows } from "@/lib/clients";
import { CoachTodayAlt } from "@/components/variants/coach-today";

export const metadata = { title: "היום שלי" };

const timeAgo = (iso?: string) => {
  if (!iso) return "";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 60) return `לפני ${Math.max(1, m)} דק׳`;
  const h = Math.round(m / 60); if (h < 24) return `לפני ${h} שע׳`;
  return formatDate(iso, { day: "numeric", month: "numeric" });
};

export default async function CoachToday() {
  const s = await requireCoach();
  const clients = await coachClients();
  const [queue, agenda, snap] = await Promise.all([attentionQueue(clients), todayAgenda(clients), weekSnapshot(clients)]);
  const urgent = queue.filter((q) => q.urgent).length;
  const v = await variant();
  if (v === "a" || v === "b" || v === "c") {
    const rows = await clientRows();
    return <CoachTodayAlt v={v} name={s.displayName?.split(" ")[0] ?? ""} queue={queue} agenda={agenda} snap={snap} rows={rows.filter((r) => r.active)} />;
  }
  return (
    <div className="stack" style={{ gap: 20 }}>
      <header className="page-head">
        <div><p className="meta">{formatDate(new Date())}</p><h1>בוקר טוב{s.displayName ? `, ${s.displayName.split(" ")[0]}` : ""}</h1></div>
        <div className="row"><Link className="btn btn--quiet" href="/coach/clients?invite=1"><Icon name="plus" />הזמנת מתאמנת</Link><Link className="btn btn--primary" href="/coach/calendar?new=1"><Icon name="calendar" />שיבוץ אימון</Link></div>
      </header>

      <section className="tiles" aria-label="תמונת מצב שבועית">
        {urgent > 0 ? <a className="tile tile--urgent" href="#queue"><span><Icon name="alert" size={16} /> דחוף לטיפול</span><b>{urgent}</b></a> : <div className="tile"><span>דחוף לטיפול</span><b>0</b></div>}
        <a className="tile tile--sky" href="#agenda"><span>מפגשים היום</span><b>{agenda.length}</b></a>
        <a className="tile tile--lilac ct-ringtile" href="#week"><span>אימונים שבוצעו השבוע</span><Ring value={snap.completed} max={Math.max(1, snap.planned)} size={64} stroke={7} tone="ink" label={<b className="num" style={{ fontSize: 17 }}><bdi>{snap.completed}/{snap.planned}</bdi></b>} /></a>
        <Link className="tile" href="/coach/clients?f=all"><span>מתאמנות פעילות</span><b>{snap.active}</b></Link>
      </section>

      <div className="ct-grid">
        <section className="panel" id="queue" aria-labelledby="q-t">
          <div className="panel-title"><h2 id="q-t">דורש את תשומת ליבך</h2><span className="meta">לפי דחיפות · {queue.length}</span></div>
          {queue.length === 0 ? (
            <div className="empty"><Icon name="check" size={28} /><h3>אין כרגע משהו שמחכה לך</h3><p>דיווחי כאב, שאלונים ומסגרות שמסתיימות יופיעו כאן.</p></div>
          ) : (
            <ol className="queue">
              {queue.map((q) => (
                <li key={q.key} className={q.urgent ? "is-urgent" : ""}>
                  <span className="queue__n" aria-hidden="true" />
                  <div>
                    <div className="queue__who">{q.who}</div>
                    <div className="queue__what">{q.urgent && <><Icon name="alert" size={16} /> <b>דחוף · </b></>}{q.what}</div>
                    {q.when && <div className="queue__when">{timeAgo(q.when)}</div>}
                  </div>
                  <div className="queue__act row">
                    <Link className={`btn btn--sm ${q.urgent ? "btn--strong" : "btn--quiet"}`} href={q.href}>{q.action}</Link>
                    {q.notificationIds.length > 0 && !q.urgent && <HandledButton ids={q.notificationIds} />}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>

        <div className="stack" style={{ gap: 16 }}>
        <section className="panel" id="agenda" aria-labelledby="ag-t">
          <div className="panel-title"><h2 id="ag-t">היום</h2><Link href="/coach/calendar" className="meta">ללוח השנה</Link></div>
          {agenda.length === 0 ? <p className="muted">אין מפגשים מתוכננים להיום.</p> : (
            <ul className="ct-agenda">
              {agenda.map((e) => (
                <li key={e.id} className={e.kind === "group" ? "is-group" : ""}>
                  <time className="num" dateTime={e.at}>{formatTime(e.at)}</time>
                  <div><Link href={e.href}>{e.title}</Link><span className="meta">{e.kind === "group" ? "אימון קבוצתי" : "אימון אישי"}{e.state === "completed" ? " · בוצע" : e.state === "in_progress" ? " · בביצוע" : ""}</span></div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel" id="week" aria-labelledby="wk-t">
          <div className="panel-title"><h2 id="wk-t">השבוע</h2><span className="meta"><bdi className="num">{snap.completed}</bdi> בוצעו{snap.partial ? <> · <bdi className="num">{snap.partial}</bdi> חלקי</> : null} · <bdi className="num">{snap.planned}</bdi> מתוכננים</span></div>
          <ol className="ct-week">
            {snap.days.map((d) => (
              <li key={d.date} className={`${d.isToday ? "is-today" : ""} ${d.planned === 0 ? "is-rest" : ""}`} aria-current={d.isToday ? "date" : undefined}>
                <span className="ct-week__day">{dayShort(d.date)}<small className="num">{Number(d.date.slice(8))}.{Number(d.date.slice(5, 7))}</small></span>
                <span className="ct-week__bar" aria-hidden="true">{Array.from({ length: d.planned }, (_, i) => <i key={i} className={i < d.completed ? "is-done" : i < d.completed + d.partial ? "is-partial" : ""} />)}</span>
                <span className="ct-week__txt">{d.planned === 0 ? "אין אימונים" : <><bdi className="num">{d.planned}</bdi> {d.planned === 1 ? "אימון" : "אימונים"}{d.completed ? <> · <bdi className="num">{d.completed}</bdi> בוצע</> : null}{d.partial ? <> · <bdi className="num">{d.partial}</bdi> חלקי</> : null}</>}</span>
              </li>
            ))}
          </ol>
        </section>
        </div>
      </div>
    </div>
  );
}
