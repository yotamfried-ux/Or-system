import Link from "next/link";
import { requireCoach } from "@/lib/session";
import { asUser } from "@/server/trainee";
import { attentionQueue, coachClientCounts, coachClientPage, todayAgenda, weekSnapshot } from "@/lib/coach";
import { formatDate, formatTime } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import { Ring } from "@/components/ui/brand";
import { HandledButton } from "./handled-button";
import "./today.css";
import { clientRows } from "@/lib/clients";
import { WeekMatrix } from "./week-matrix";

export const metadata = { title: "היום שלי" };

const timeAgo = (iso?: string) => {
  if (!iso) return "";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 60) return `לפני ${Math.max(1, m)} דק׳`;
  const h = Math.round(m / 60); if (h < 24) return `לפני ${h} שע׳`;
  return formatDate(iso, { day: "numeric", month: "numeric" });
};

const PAGE_SIZE = 25;

export default async function CoachToday({ searchParams }: { searchParams?: Promise<{ page?: string }> }) {
  const s = await requireCoach();
  const sp = searchParams ? await searchParams : {};
  const rawPage = Number(sp.page ?? 1);
  const { queue, agenda, snap, rows, page, totalPages, totalActive } = await asUser(async (db) => {
    const counts = await coachClientCounts(db);
    const totalActive = counts.active;
    const totalPages = Math.max(1, Math.ceil(totalActive / PAGE_SIZE));
    const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.min(Math.floor(rawPage), totalPages) : 1;
    const pageClients = await coachClientPage({ activeOnly: true, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }, db);
    const queue = await attentionQueue(undefined, db);
    const agenda = await todayAgenda(undefined, db);
    const snap = await weekSnapshot(undefined, db, totalActive);
    const rows = await clientRows(pageClients, db);
    return { queue, agenda, snap, rows, page, totalPages, totalActive };
  });
  const urgent = queue.filter((q) => q.urgent).length;
  return (
    <div className="stack ct-today">
      <header className="page-head">
        <div><p className="meta">{formatDate(new Date())}</p><h1>בוקר טוב{s.displayName ? `, ${s.displayName.split(" ")[0]}` : ""}</h1></div>
        <div className="row"><Link className="btn btn--quiet" href="/coach/clients?invite=1"><Icon name="plus" />הזמנת מתאמנת</Link><Link className="btn btn--primary" href="/coach/calendar?new=1"><Icon name="calendar" />שיבוץ אימון</Link></div>
      </header>

      {/* Stat tiles lead to the data behind them (Or's feedback): urgent → clients needing attention, sessions → today in the calendar, week → the matrix, active → the full client list. */}
      <section className="tiles" aria-label="תמונת מצב">
        <Link className={`tile ${urgent > 0 ? "tile--urgent" : ""}`} href="/coach/clients?f=attention"><span>{urgent > 0 && <Icon name="alert" size={16} />} דחוף לטיפול</span><b>{urgent}</b></Link>
        <Link className="tile tile--sky" href="#agenda"><span>מפגשים היום</span><b>{agenda.length}</b></Link>
        <a className="tile tile--mid ct-ringtile" href="#week"><span>אימונים שבוצעו השבוע</span><Ring value={snap.completed} max={Math.max(1, snap.planned)} size={48} stroke={3} tone="ink" label={<b className="num" style={{ fontSize: 12 }}><bdi>{snap.completed}/{snap.planned}</bdi></b>} /></a>
        <Link className="tile tile--sky" href="/coach/clients?f=all"><span>מתאמנים/ות פעילים/ות</span><b>{snap.active}</b></Link>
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
                    <div className="queue__who">{q.who}{q.urgent&&<b><Icon name="alert" size={14}/>דחוף</b>}</div>
                    <div className="queue__what">{q.what}</div>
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

        </div>
      </div>

      <section className="panel" id="week" aria-labelledby="wk-t">
        <div className="panel-title"><h2 id="wk-t">השבוע</h2><span className="meta"><bdi className="num">{snap.completed}</bdi> בוצעו{snap.partial ? <> · <bdi className="num">{snap.partial}</bdi> חלקי</> : null} · <bdi className="num">{snap.planned}</bdi> מתוכננים</span></div>
        <WeekMatrix rows={rows} days={snap.days} />
        {totalPages > 1 && (
          <nav className="row" aria-label="דפדוף בטבלת השבוע" style={{ justifyContent: "space-between", marginTop: 12 }}>
            <span className="meta">עמוד <bdi className="num">{page}</bdi> מתוך <bdi className="num">{totalPages}</bdi> · <bdi className="num">{totalActive}</bdi> מתאמנים פעילים</span>
            <div className="row">
              {page > 1 && <Link className="btn btn--sm btn--quiet" href={`/coach?page=${page - 1}#week`}>הקודם</Link>}
              {page < totalPages && <Link className="btn btn--sm btn--quiet" href={`/coach?page=${page + 1}#week`}>הבא</Link>}
            </div>
          </nav>
        )}
      </section>
    </div>
  );
}
