import Link from "next/link";
import { requireCoach } from "@/lib/session";
import { asUser } from "@/server/trainee";
import { attentionQueue, handledToday, openEnds, type QueueItem, coachClientCounts, coachClientPage, todayAgenda, weekSnapshot } from "@/lib/coach";
import { formatDate, greeting, workoutTime } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import { UndoProvider } from "@/components/ui/undo-bar";
import { HandledList, WorkRow } from "./work-list";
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
/** Rows shown before "עוד", and how many of them may be finished workouts. Pain is never folded away. */
const OPEN_ROWS = 5, OPEN_WORKOUTS = 3;

function fold(items: QueueItem[]) {
  const open: QueueItem[] = [], folded: QueueItem[] = [];
  let workouts = 0;
  for (const q of items) (q.urgent || (open.length < OPEN_ROWS && (q.kind !== "workout" || ++workouts <= OPEN_WORKOUTS)) ? open : folded).push(q);
  return { open, folded };
}

export default async function CoachToday({ searchParams }: { searchParams?: Promise<{ page?: string; alerts?:string; today?:string; urgent?:string }> }) {
  const s = await requireCoach();
  const sp = searchParams ? await searchParams : {};
  const pageNumber=(v?:string)=>typeof v==="string" && /^[1-9]\d{0,6}$/.test(v)?Number(v):1;
  const urgentOnly=sp.urgent==="1";
  const rawPage=pageNumber(sp.page);
  const alerts=pageNumber(sp.alerts),today=pageNumber(sp.today);
  const { queue, agenda, snap, rows, page, totalPages, totalActive, handled, ends } = await asUser(async (db) => {
    const counts = await coachClientCounts(db);
    const totalActive = counts.active;
    const totalPages = Math.max(1, Math.ceil(totalActive / PAGE_SIZE));
    const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.min(Math.floor(rawPage), totalPages) : 1;
    // Asked together on one connection: the screen waits for the longest, not for all of them in turn.
    const [rows, queue, agenda, snap, handled, ends] = await Promise.all([
      coachClientPage({ activeOnly: true, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }, db).then((people) => clientRows(people, db)),
      attentionQueue(db, alerts, urgentOnly),
      todayAgenda(db, today),
      weekSnapshot(undefined, db, totalActive),
      handledToday(db),
      openEnds(db, s.caps.owner, totalActive),
    ]);
    return { queue, agenda, snap, rows, page, totalPages, totalActive, handled, ends };
  }, { readOnly: true });
  const urgent=queue.urgent;
  const {open,folded}=fold(queue.items);
  const row=(q:QueueItem)=><WorkRow key={q.key} q={q} when={timeAgo(q.when)}/>;
  const next=agenda.items.find(e=>new Date(e.at)>new Date());
  function href(next:Partial<Record<"alerts"|"today"|"page",number>>,anchor:string,onlyUrgent=urgentOnly) {
    const pages={page,alerts,today,...next};
    const params=new URLSearchParams();
    if(onlyUrgent) params.set("urgent","1");
    for(const [key,value] of Object.entries(pages)) if(value>1) params.set(key,String(value));
    return "/coach"+(params.size?"?"+params:"")+"#"+anchor;
  }
  function pager(key:"alerts"|"today",total:number,label:string,anchor:string) {
    const last=Math.ceil(total/PAGE_SIZE);
    if(last<=1) return null;
    const current=Math.min(last,key==="alerts"?alerts:today);
    return <nav className="row" style={{flexWrap:"wrap"}} aria-label={label}>
      {current>1&&<Link href={href({[key]:current-1},anchor)}>הקודם</Link>}
      <span>עמוד {current} מתוך {last}</span>
      {current<last&&<Link href={href({[key]:current+1},anchor)}>הבא</Link>}
    </nav>;
  }
  return (
    <div className="stack ct-today">
      <header className="page-head">
        <div><p className="meta">{formatDate(new Date())}</p><h1>{greeting()}{s.displayName ? `, ${s.displayName.split(" ")[0]}` : ""}</h1></div>
        <div className="ct-start"><Link className="btn btn--quiet" href="/coach/calendar?new=1"><Icon name="calendar" />שיבוץ אימון</Link><Link className="btn btn--quiet" href="/coach/clients?invite=1"><Icon name="plus" />הזמנת מתאמנת</Link></div>
      </header>

      {/* Each number leads to the records behind it: today's sessions, the week table, the client list. */}
      <nav className="ct-line" aria-label="תמונת מצב">
        <a href="#agenda"><b className="num">{agenda.total}</b> אימונים היום</a>
        <a href="#week"><b className="num"><bdi>{snap.completed}/{snap.planned}</bdi></b> אימונים השבוע</a>
        <Link href="/coach/clients?f=all"><b className="num">{snap.active}</b> מתאמנים פעילים</Link>
      </nav>

      {ends.start && (
        <section className="panel ct-first" aria-labelledby="first-t"><h2 id="first-t">צעדים ראשונים</h2>
          <ul>{([["/coach/programs", "תוכנית ראשונה", ends.start.program],
            ["/coach/clients?invite=1", "הזמנת מתאמנת", ends.start.invited], ["/coach/calendar?new=1#new", "שיבוץ ראשון", false]] as [string, string, boolean][]).map(([to, label, done]) =>
            <li key={to}><Link href={to}><span className={done ? "is-done" : ""} aria-hidden="true">{done && <Icon name="check" size={16} />}</span>{label}<span className="meta">{done ? "בוצע" : "לביצוע"}</span></Link></li>)}</ul>
        </section>
      )}
      <div className="ct-grid">
        <section className="panel" id="queue" aria-labelledby="q-t">
          <div className="panel-title"><h2 id="q-t">{urgentOnly?"דיווחים דחופים":"מה מחכה לך"}</h2><span className="meta"><bdi className="num">{queue.total}</bdi></span></div>
          {urgentOnly ? <Link className="btn btn--sm btn--quiet" href={href({alerts:1},"queue",false)}>לכל ההתראות</Link>
            : urgent > 1 && queue.total > urgent && <Link className="btn btn--sm btn--quiet" href={href({alerts:1},"queue",true)}>רק דחופים · {urgent}</Link>}
          {pager("alerts",queue.total,"עמודי התראות","queue")}
          <UndoProvider>
          {queue.total === 0 ? (
            <div className="empty"><Icon name="check" size={28} /><h3>{urgentOnly?"אין כרגע דיווחים דחופים":"אין כרגע משהו שמחכה לך"}</h3>
              {!urgentOnly && <p>{next ? <>האימון הבא: <Link href={next.href}><bdi>{next.title}</bdi>, <bdi className="num">{workoutTime(next.at)}</bdi></Link></> : "הודעות, דיווחי כאב, שאלונים, אימונים שהסתיימו או השתנו ומסגרות שמסתיימות יופיעו כאן."}</p>}</div>
          ) : (<>
            <ol className="queue">{open.map(row)}</ol>
            {folded.length > 0 && <details className="ct-more"><summary>עוד <bdi className="num">{folded.length}</bdi>{folded.every((q)=>q.kind==="workout") && " אימונים שהסתיימו"}</summary><ol className="queue">{folded.map(row)}</ol></details>}
          </>)}
          {!urgentOnly && <HandledList items={handled} />}
          </UndoProvider>
          {!urgentOnly && (ends.contact > 0 || ends.leads > 0 || ends.privacy > 0 || ends.expired > 0 || ends.unplanned > 0) && (
            <ul className="ct-also" aria-label="כדאי להשלים">
              {ends.privacy > 0 && <li><Link href="/coach/settings/privacy"><Icon name="shield" size={18} />{ends.privacy === 1 ? "בקשת פרטיות אחת ממתינה לטיפול" : <span><bdi className="num">{ends.privacy}</bdi> בקשות פרטיות ממתינות לטיפול</span>}</Link></li>}
              {ends.contact > 0 && <li><Link href="/coach/reports?show=contact"><Icon name="chat" size={18} />{ends.contact === 1 ? "מתאמן אחד שכדאי לפנות אליו" : <span><bdi className="num">{ends.contact}</bdi> מתאמנים שכדאי לפנות אליהם</span>}</Link></li>}
              {ends.leads > 0 && <li><Link href="/coach/settings/leads?stage=new"><Icon name="inbox" size={18} />{ends.leads === 1 ? "פנייה חדשה מהאתר" : <span><bdi className="num">{ends.leads}</bdi> פניות חדשות מהאתר</span>}</Link></li>}
              {ends.names.map((c) => <li key={c.id}><Link href={`/coach/programs/for/${c.id}`}><Icon name="list" size={18} /><span>אין תוכנית אימון ל<bdi>{c.name}</bdi></span></Link></li>)}
              {ends.unplanned > ends.names.length && <li><Link href="/coach/clients"><Icon name="users" size={18} /><span>ועוד <bdi className="num">{ends.unplanned - ends.names.length}</bdi> בלי תוכנית</span></Link></li>}
              {ends.expired > 0 && <li><Link href="/coach/clients?invitations=1#invitations"><Icon name="clock" size={18} />{ends.expired === 1 ? "הזמנה אחת פגה בלי שנענתה" : <span><bdi className="num">{ends.expired}</bdi> הזמנות פגו בלי שנענו</span>}</Link></li>}
            </ul>
          )}
        </section>

        <div className="stack" style={{ gap: 16 }}>
        <section className="panel" id="agenda" aria-labelledby="ag-t">
          <div className="panel-title"><h2 id="ag-t">היום</h2><Link href="/coach/calendar" className="meta">ללוח השנה</Link></div>
          {pager("today",agenda.total,"עמודי אימונים","agenda")}
          {agenda.total === 0 ? <p className="muted">אין אימונים מתוכננים להיום.</p> : (
            <ul className="ct-agenda">
              {agenda.items.map((e) => (
                <li key={e.id} className={e.kind === "group" ? "is-group" : e.alone ? "is-alone" : ""}>
                  <time className="num" dateTime={e.at}>{workoutTime(e.at)}</time>
                  <div><Link href={e.href}>{e.title}</Link><span className="meta">{e.kind === "group" ? "אימון קבוצתי" : e.alone ? "אימון עצמאי" : "עם אור"}{e.state === "completed" ? " · בוצע · לפירוט" : e.state === "partial" ? " · בוצע חלקית · לפירוט" : e.state === "in_progress" ? " · בביצוע" : ""}</span></div>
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
              {page > 1 && <Link className="btn btn--sm btn--quiet" href={href({page:page-1},"week")}>הקודם</Link>}
              {page < totalPages && <Link className="btn btn--sm btn--quiet" href={href({page:page+1},"week")}>הבא</Link>}
            </div>
          </nav>
        )}
      </section>
    </div>
  );
}
