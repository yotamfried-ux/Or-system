import Link from "next/link";
import { requireCoach } from "@/lib/session";
import { activeClients, loadInbox } from "@/lib/chat";
import { formatShortDate } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import { InboxLive } from "@/components/chat/inbox-live";
import { BroadcastDialog } from "@/components/chat/broadcast";
import "@/components/chat/chat.css";

export const metadata = { title: "הודעות" };

export default async function CoachMessages({searchParams}:{searchParams:Promise<{q?:string; page?:string}>}) {
  const s = await requireCoach();
  const sp=await searchParams;
  const page=typeof sp.page==="string" && /^[1-9]\d{0,6}$/.test(sp.page) ? Number(sp.page) : 1;
  const q=(typeof sp.q==="string"?sp.q:"").trim().slice(0,100);
  const [{rows,more},people]=await Promise.all([loadInbox(s.userId,q,page),activeClients()]);
  const url=(n:number)=>"/coach/messages?"+new URLSearchParams({q,page:String(n)});
  return (
    <div className="stack" style={{ gap: 20 }}>
      <header className="page-head"><div><h1>הודעות</h1><p>שיחה אחת עם כל מתאמן/ת. ההודעות נשמרות בשרת ומגיעות לשני הצדדים.</p></div><BroadcastDialog people={people} /></header>
      <form key={q} className="row" style={{flexWrap:"wrap"}} role="search" action="/coach/messages">
        <label htmlFor="chat-search">חיפוש לפי שם</label>
        <input id="chat-search" className="input" type="search" name="q" maxLength={100} defaultValue={q} style={{maxWidth:320,minWidth:0}}/>
        <button className="btn btn--quiet">חיפוש</button>
        {q&&<Link href="/coach/messages">כל השיחות</Link>}
      </form>
      <InboxLive newest={page===1&&!q?rows[0]?.messageId??undefined:undefined} />
      <section className="panel panel--flush" aria-label="שיחות">
        {rows.length === 0 ? <div className="empty"><Icon name="chat" size={28} /><h3>{q||page>1?"אין שיחות להצגה בעמוד זה":"אין עדיין מתאמנים/ות פעילים/ות"}</h3></div> : (
          <ul className="inbox">
            {rows.map((c) => (
              <li key={c.relationshipId}>
                <Link href={`/coach/messages/${c.relationshipId}`} className={`inbox__row ${c.unread ? "is-new" : ""}`}>
                  <span className="inbox__avatar" aria-hidden="true">{c.name.trim().charAt(0)}</span>
                  <span className="inbox__main">
                    <span className="inbox__top"><b><bdi>{c.name}</bdi>{c.unread && <span className="chip chip--now inbox__new">חדש</span>}</b>{c.createdAt && <span className="inbox__time num">{formatShortDate(c.createdAt)}</span>}</span>
                    <span className="inbox__last">{c.createdAt ? <>{c.mine && <span className="inbox__me">אני: </span>}{c.body}</> : "אין הודעות עדיין"}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      {(page>1||more)&&<nav className="row" aria-label="עמודי שיחות">
        {page>1&&<Link href={url(page-1)}>הקודם</Link>}<span>עמוד {page}</span>
        {more&&<Link href={url(page+1)}>הבא</Link>}
      </nav>}
    </div>
  );
}
