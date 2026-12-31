import type { ReactNode } from "react";
import Link from "next/link";
import { requireCoach } from "@/lib/session";
import { asUser } from "@/server/trainee";
import { attentionQueue, handledToday, openEnds, type QueueItem, coachClientCounts, coachClientPage, todayAgenda, weekSnapshot } from "@/lib/coach";
import { formatDate, greeting, workoutTime } from "@/lib/dates";
import { Icon, type IconName } from "@/components/ui/icons";
import { UndoProvider } from "@/components/ui/undo-bar";
import { timeAgo } from "@/lib/dates";
import { WayTag } from "@/components/ui/way-tag";
import { Dashboard, type Tile } from "./dashboard";
import { HandledList, WorkRow } from "./work-list";
import "./today.css";
import { clientRows } from "@/lib/clients";
import { newMeasurements } from "@/server/coach-progress";
import { NewMeasurements } from "./new-measurements";
import { WeekMatrix } from "./week-matrix";

export const metadata = { title: "דשבורד" };


const PAGE_SIZE = 25;
/** Rows shown before "עוד". */
const OPEN_ROWS = 5;
const SHOWN = new Set(["today", "care", "messages", "ending"]);

export default async function CoachToday({ searchParams }: { searchParams?: Promise<{ page?: string; alerts?:string; today?:string; urgent?:string; show?:string }> }) {
  const s = await requireCoach();
  const sp = searchParams ? await searchParams : {};
  const pageNumber=(v?:string)=>typeof v==="string" && /^[1-9]\d{0,6}$/.test(v)?Number(v):1;
  const urgentOnly=sp.urgent==="1";
  const rawPage=pageNumber(sp.page);
  const alerts=pageNumber(sp.alerts),today=pageNumber(sp.today);
  const { queue, agenda, snap, rows, page, totalPages, totalActive, handled, ends, measured } = await asUser(async (db) => {
    const counts = await coachClientCounts(db);
    const totalActive = counts.active;
    const totalPages = Math.max(1, Math.ceil(totalActive / PAGE_SIZE));
    const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.min(Math.floor(rawPage), totalPages) : 1;
    // Asked together on one connection: the screen waits for the longest, not for all of them in turn.
    const [rows, queue, agenda, snap, handled, ends, measured] = await Promise.all([
      coachClientPage({ activeOnly: true, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }, db).then((people) => clientRows(people, db)),
      attentionQueue(db, alerts, urgentOnly),
      todayAgenda(db, today),
      weekSnapshot(undefined, db, totalActive),
      handledToday(db),
      openEnds(db, s.caps.owner, totalActive),
      newMeasurements(db),
    ]);
    return { queue, agenda, snap, rows, page, totalPages, totalActive, handled, ends, measured };
  }, { readOnly: true });
  const { care, workouts, messages, ending, urgent } = queue;
  const next=agenda.items.find(e=>new Date(e.at)>new Date()&&!["completed","partial"].includes(e.state));
  const also=ends.contact+ends.leads+ends.privacy+ends.expired+ends.missing;
  // What waits for her comes first, and otherwise the day. A report of pain is never behind another list.
  const first=care.total>0||also>0?"care":"today",show=SHOWN.has(sp.show??"")?sp.show!:first;
  function href(change:Partial<Record<"alerts"|"today"|"page",number>>,anchor:string,onlyUrgent=urgentOnly) {
    const pages={page,alerts,today,...change};
    const params=new URLSearchParams({show});
    if(onlyUrgent) params.set("urgent","1");
    for(const [key,value] of Object.entries(pages)) if(value>1) params.set(key,String(value));
    return "/coach?"+params+"#"+anchor;
  }
  function pager(key:"alerts"|"today",total:number,label:string,anchor:string) {
    const last=Math.ceil(total/PAGE_SIZE);
    if(last<=1) return null;
    const current=Math.min(last,key==="alerts"?alerts:today);
    return <nav className="row dash__pages" aria-label={label}>
      {current>1&&<Link className="btn btn--sm" href={href({[key]:current-1},anchor)}>הקודם</Link>}
      <span>עמוד {current} מתוך {last}</span>
      {current<last&&<Link className="btn btn--sm" href={href({[key]:current+1},anchor)}>הבא</Link>}
    </nav>;
  }
  // What is worth completing: the lines under the queue, each with the number it stands for.
  const lines:{key:string;n:number;href:string;icon:IconName;text:ReactNode}[]=[
    {key:"privacy",n:ends.privacy,href:"/coach/settings/privacy",icon:"shield",text:ends.privacy===1?"בקשת פרטיות אחת ממתינה לטיפול":<><bdi className="num">{ends.privacy}</bdi> בקשות פרטיות ממתינות לטיפול</>},
    {key:"contact",n:ends.contact,href:"/coach/reports?show=contact",icon:"chat",text:ends.contact===1?"מתאמן אחד שכדאי לפנות אליו":<><bdi className="num">{ends.contact}</bdi> מתאמנים שכדאי לפנות אליהם</>},
    {key:"leads",n:ends.leads,href:"/coach/settings/leads?stage=new",icon:"inbox",text:ends.leads===1?"פנייה חדשה מהאתר":<><bdi className="num">{ends.leads}</bdi> פניות חדשות מהאתר</>},
    ...ends.names.map((c)=>({key:c.id,n:1,href:c.href,icon:"list" as const,text:<>{c.what}<bdi>{c.name}</bdi></>})),
    {key:"missing",n:ends.missing-ends.names.length,href:"/coach/clients?f=attention",icon:"users",text:<>ועוד <bdi className="num">{ends.missing-ends.names.length}</bdi> שחסר להם משהו</>},
    {key:"expired",n:ends.expired,href:"/coach/clients?f=invited",icon:"clock",text:ends.expired===1?"הזמנה אחת פגה בלי שנענתה":<><bdi className="num">{ends.expired}</bdi> הזמנות פגו בלי שנענו</>},
  ];
  const todo=lines.filter((x)=>x.n>0);
  const row=(q:QueueItem)=><WorkRow key={q.key} q={q} when={timeAgo(q.when)}/>;
  /** The first rows, and the rest behind one press. Pain is never folded away. */
  const rowsOf=(items:QueueItem[])=>{
    const open=items.filter((q,i)=>q.urgent||i<OPEN_ROWS),folded=items.filter((q,i)=>!q.urgent&&i>=OPEN_ROWS);
    return <><ol className="queue">{open.map(row)}</ol>
      {folded.length>0&&<details className="ct-more"><summary>עוד <bdi className="num">{folded.length}</bdi></summary><ol className="queue">{folded.map(row)}</ol></details>}</>;
  };
  const title=(id:string,text:string,more?:ReactNode)=><div className="panel-title"><h2 id={`${id}-t`}>{text}</h2>{more}</div>;
  const said=(q?:QueueItem)=>q?<><bdi>{q.who}</bdi> · {q.what}</>:null;
  const tiles:Tile[]=[
    {key:"today",anchor:"agenda",label:"מתאמנים היום",icon:"calendar",count:agenda.people,
      note:next?<>הבא: <bdi>{next.title}</bdi> · <bdi className="num">{workoutTime(next.at)}</bdi></>:agenda.total?"אין עוד אימונים היום":"אין אימונים היום"},
    {key:"care",anchor:"queue",label:"דורש טיפול",icon:"alert",count:care.total+also,urgent:urgent>0,
      note:said(care.items[0])??todo[0]?.text??(workouts.total?"יש אימונים שהסתיימו":"הכול טופל")},
    {key:"messages",anchor:"messages",label:"הודעות חדשות",icon:"chat",count:messages.total,note:said(messages.items[0])??"אין הודעות שלא נקראו"},
    {key:"ending",anchor:"ending",label:"חבילות שנגמרות",icon:"clock",count:ending.total,note:said(ending.items[0])??"אין חבילות שמסתיימות בקרוב"},
  ];
  return (
    <div className="stack ct-today">
      <header className="page-head">
        <div><p className="meta">{formatDate(new Date())}</p><h1>{greeting()}{s.displayName ? `, ${s.displayName.split(" ")[0]}` : ""}</h1></div>
        <div className="ct-start"><Link className="btn btn--primary" href="/coach/calendar?new=1"><Icon name="calendar" />שיבוץ אימון</Link><Link className="btn" href="/coach/clients?invite=1"><Icon name="plus" />הזמנת מתאמנת</Link></div>
      </header>

      {ends.start && (
        <section className="panel ct-first" aria-labelledby="first-t"><h2 id="first-t">צעדים ראשונים</h2>
          <ul>{([["/coach/programs", "תוכנית ראשונה", ends.start.program],
            ["/coach/clients?invite=1", "הזמנת מתאמנת", ends.start.invited], ["/coach/calendar?new=1#new", "שיבוץ ראשון", false]] as [string, string, boolean][]).map(([to, label, done]) =>
            <li key={to}><Link href={to}><span className={done ? "is-done" : ""} aria-hidden="true">{done && <Icon name="check" size={16} />}</span>{label}<span className="meta">{done ? "בוצע" : "לביצוע"}</span></Link></li>)}</ul>
        </section>
      )}
      <div className="ct-cols">
        <UndoProvider>
        <Dashboard tiles={tiles} first={first}>{{
          today: <>
            {title("agenda", "מתאמנים היום", <Link href="/coach/calendar" className="ct-go">ליומן</Link>)}
            {pager("today",agenda.total,"עמודי אימונים","agenda")}
            {agenda.total === 0 ? <p className="muted">אין אימונים מתוכננים להיום.</p> : (
              <ul className="ct-agenda">
                {agenda.items.map((e) => (
                  <li key={e.id}>
                    <time className="num" dateTime={e.at}>{workoutTime(e.at)}</time>
                    <div><Link href={e.href}>{e.title}</Link><span className="meta">{[e.kind === "group" ? "קבוצה" : "", { completed: "בוצע · לפירוט", partial: "בוצע חלקית · לפירוט", in_progress: "בביצוע" }[e.state]].filter(Boolean).join(" · ")}</span></div>
                    <WayTag way={e.alone ? "online" : "frontal"} />
                  </li>
                ))}
              </ul>
            )}
          </>,
          care: <>
            {title("queue", urgentOnly?"דיווחים דחופים":"דורש טיפול", urgentOnly ? <Link className="ct-go" href={href({alerts:1},"queue",false)}>לכל ההתראות</Link>
              : urgent > 1 && care.total > urgent && <Link className="ct-go" href={href({alerts:1},"queue",true)}>רק דחופים · {urgent}</Link>)}
            {pager("alerts",care.total,"עמודי התראות","queue")}
            {care.total === 0 ? (urgentOnly || !also) && (
              <div className="empty"><Icon name="check" size={28} /><h3>{urgentOnly?"אין כרגע דיווחים דחופים":"אין כרגע משהו שמחכה לך"}</h3>
                {!urgentOnly && !workouts.total && <p>דיווחי כאב, שאלונים, בקשות לשינוי מועד ומתאמנים בלי פעילות יופיעו כאן.</p>}</div>
            ) : rowsOf(care.items)}
            {!urgentOnly && workouts.total > 0 && <details className="ct-more" open={care.total === 0 || undefined}><summary>אימונים שהסתיימו · <bdi className="num">{workouts.total}</bdi></summary>
              {pager("alerts",workouts.total,"עמודי אימונים שהסתיימו","queue")}<ol className="queue">{workouts.items.map(row)}</ol></details>}
            {!urgentOnly && also > 0 && (
              <ul className={`ct-also ${care.total||workouts.total?"":"is-first"}`} aria-label="כדאי להשלים">
                {todo.map((x) => <li key={x.key}><Link href={x.href}><Icon name={x.icon} size={18} /><span>{x.text}</span></Link></li>)}
              </ul>
            )}
            {!urgentOnly && <HandledList items={handled} />}
          </>,
          messages: <>
            {title("messages", "הודעות חדשות", <Link href="/coach/messages" className="ct-go">לכל ההודעות</Link>)}
            {pager("alerts",messages.total,"עמודי הודעות","messages")}
            {messages.total === 0 ? <p className="muted">אין הודעות שלא נקראו.</p> : rowsOf(messages.items)}
          </>,
          ending: <>
            {title("ending", "חבילות שנגמרות", <Link href="/coach/clients?f=ending" className="ct-go">לרשימה</Link>)}
            {pager("alerts",ending.total,"עמודי חבילות","ending")}
            {ending.total === 0 ? <p className="muted">אין חבילות שמסתיימות בשבועיים הקרובים.</p> : rowsOf(ending.items)}
          </>,
        }}</Dashboard>
        </UndoProvider>
        <div className="ct-side"><NewMeasurements items={measured} />
        <Link className="ct-inv" href="/coach/clients?f=invited"><span className="dash__i"><Icon name="inbox" size={19} /></span><b>הזמנות ממתינות</b><span className="num">{ends.pending}</span><Icon name="arrow" size={18} /></Link></div>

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
    </div>
  );
}
