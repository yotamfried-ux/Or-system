import Link from "next/link";
import { ClientsExport } from "@/components/coach/export-button";
import { requireCoach } from "@/lib/session";
import { clientRows, tierLabel, type ClientRow } from "@/lib/clients";
import { asUser } from "@/server/trainee";
import { dayShort, formatDate, formatShortDate, periodEnd, workoutTime } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import { SituationLine } from "@/components/coach/situation";
import { rosterSituations, situations } from "@/lib/coach";
import { InviteDialog } from "./invite-dialog";
import { FilterDialog } from "./filter-dialog";
import { Meter } from "@/components/ui/meter";
import { WayTag } from "@/components/ui/way-tag";
import { WAY, wayOf, type Way } from "@/lib/price";
import { Invitations, type Invitation } from "./invitations";
import { phoneQuery } from "@/lib/phone";
import "./clients.css";

export const metadata = { title: "מתאמנים" };

const filters = [
  { key: "all", label: "הכול" },
  { key: "attention", label: "דורשות טיפול" },
  { key: "ending", label: "חבילה מסתיימת" },
  { key: "inactive", label: "לא פעילות" },
] as const;
type FilterKey = (typeof filters)[number]["key"];

const PAGE_SIZE = 25;
const SORTS: Record<string, string> = { name: "שם", last_activity: "פעילות אחרונה", remaining_sessions: "אימונים שנותרו", expiry: "תאריך סיום" };

const VALID_TIERS = new Set(["frontal", "online", "basic", "premium", "personal", "group"]);
const VALID_STATUSES = new Set(["active", "frozen", "onboarding", "ended"]);
const VALID_SORTS = new Set(["name", "last_activity", "remaining_sessions", "expiry"]);

export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; f?: string; invite?: string; ended?: string; invitations?: string; page?: string; tier?: string; status?: string; exp?: string; sort?: string }>;
}) {
  const s = await requireCoach();
  const sp = await searchParams;
  // The invitations are a list of their own: whoever was invited is not a trainee yet.
  const invited = sp.f === "invited" || sp.invitations === "1";
  const f = (filters.find((x) => x.key === sp.f)?.key ?? "all") as FilterKey;
  const q = (sp.q ?? "").trim();
  const tier = sp.tier && VALID_TIERS.has(sp.tier) ? sp.tier : "";
  const status = sp.status && VALID_STATUSES.has(sp.status) ? sp.status : "";
  const exp = sp.exp && /^\d+$/.test(sp.exp) && Number(sp.exp) > 0 ? Number(sp.exp) : 0;
  const sort = sp.sort && VALID_SORTS.has(sp.sort) ? sp.sort : "name";
  const statusLabel:Record<string,string>={active:"פעיל",frozen:"מוקפא",onboarding:"בהצטרפות",ended:"המסגרת הסתיימה"};
  type Member = {relationship_id:string;trainee_id:string;coach_id:string;active:boolean;name:string|null;
    plan_title:string|null;tier:string|null;status:string;starts_on:string|null;ends_on:string|null;
    remaining_sessions:number|null;last_activity_at:string|null;joined_at:string;ended_at:string|null;days_to_expiry:number|null;restricted:boolean;attention:boolean;ending:boolean};
  type Roster = {total:number;offset:number;counts:Record<FilterKey,number>;rows:Member[]};
  const offset=Math.min(2000000000,Math.max(0,Math.trunc(Number(sp.page)||1)-1)*PAGE_SIZE);
  const scope={quick:f,query:phoneQuery(q)||undefined,tier:tier||undefined,status:status||undefined,expiring_within_days:exp||undefined};
  const listing=await asUser(async db=>{
    // Who waits is worked out by the same rule that writes the rows, so the count, the filter and the sentences agree.
    const [{all,attention},{rows:invitations}]=await Promise.all([rosterSituations(db,s.userId,s.caps.owner),
      db.query<Invitation>(`select id,email,to_char(expires_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') "expiresAt",
        expires_at<=now() expired,returned from or_private.my_invitations()`)]);
    const result=await db.query<{roster:Roster}>("select or_private.roster_page($1,$2,$3,$4,$5) roster",
      [{...scope,attention},sort,offset,PAGE_SIZE,s.caps.owner]);
    const roster=result.rows[0].roster;
    const [detail,said]=await Promise.all([clientRows(roster.rows.map(r=>({relationshipId:r.relationship_id,traineeId:r.trainee_id,
      name:r.name||"מתאמנת",active:r.active})),db), all??situations(db,s.caps.owner,roster.rows.map(r=>r.relationship_id))]);
    const now=new Map(said.map(x=>[x.id,x]));
    return {...roster,detail,invitations,now};
  },{readOnly:true}).catch(()=>null);
  if(!listing) return <p role="alert">טעינת הלקוחות נכשלה. בדקו את המסננים ונסו שוב. <Link href="/coach/clients">איפוס</Link></p>;
  const {counts,detail:pagedVisible,total:totalFiltered}=listing;
  const page=1+listing.offset/PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / PAGE_SIZE));
  const buildHref = (over: Partial<Record<"f" | "q" | "tier" | "status" | "exp" | "sort" | "page", string | number>>) => {
    const p = new URLSearchParams();
    const nf = over.f !== undefined ? String(over.f) : f;
    const nq = over.q !== undefined ? String(over.q) : q;
    const nt = over.tier !== undefined ? String(over.tier) : tier;
    const ns = over.status !== undefined ? String(over.status) : status;
    const ne = over.exp !== undefined ? String(over.exp) : (exp ? String(exp) : "");
    const nso = over.sort !== undefined ? String(over.sort) : (sp.sort ? sort : "");
    const np = over.page !== undefined ? Number(over.page) : 1;
    if (nf && nf !== "all") p.set("f", nf);
    if (nq) p.set("q", nq);
    if (nt) p.set("tier", nt);
    if (ns) p.set("status", ns);
    if (ne) p.set("exp", ne);
    if (nso) p.set("sort", nso);
    if (np > 1) p.set("page", String(np));
    const qs = p.toString();
    return qs ? `/coach/clients?${qs}` : "/coach/clients";
  };
  const exportFilters = { quick: f, sort, ...(q ? { query: scope.query ?? q } : {}), ...(tier ? { tier } : {}), ...(status ? { status } : {}), ...(exp ? { expiring_within_days: exp } : {}) };
  // Each filter that is on, with the address of the list without it.
  const on: { label: string; href: string }[] = invited ? [{ label: "הזמנות ממתינות", href: buildHref({ f: "all" }) }] : [
    ...(f !== "all" ? [{ label: filters.find((x) => x.key === f)!.label, href: buildHref({ f: "all" }) }] : []),
    ...(tier ? [{ label: WAY[tier as Way] ?? tierLabel[tier], href: buildHref({ tier: "" }) }] : []),
    ...(status ? [{ label: statusLabel[status], href: buildHref({ status: "" }) }] : []),
    ...(exp ? [{ label: exp === 1 ? "מסתיים עד מחר" : `מסתיים בתוך ${exp} ימים`, href: buildHref({ exp: "" }) }] : []),
    ...(sort !== "name" ? [{ label: `מיון: ${SORTS[sort]}`, href: buildHref({ sort: "" }) }] : []),
  ];
  const waiting = listing.invitations.length;
  return (
    <div className="stack cl">
      <header className="page-head">
        <div><h1>מתאמנים</h1><p><bdi className="num">{counts.all}</bdi> {counts.all === 1 ? "מתאמן" : "מתאמנים"} · <Link className="tap" href="/coach/clients?f=invited">{waiting === 1 ? "הזמנה אחת ממתינה" : <><bdi className="num">{waiting}</bdi> הזמנות ממתינות</>}</Link></p></div>
        <div className="row">
          {s.caps.owner && !invited && <ClientsExport key={JSON.stringify(exportFilters)} filters={exportFilters} />}
          <InviteDialog defaultOpen={sp.invite === "1"} />
        </div>
      </header>

      {sp.ended === "1" && <p className="banner banner--ok" role="status"><Icon name="check" /><span>הליווי הסתיים. הכול נשמר, ואפשר למצוא את הכרטיס תחת <Link href="/coach/clients?f=inactive">לא פעילות</Link>.</span></p>}

      <div className="cl-bar">
        <form key={JSON.stringify([scope,sort,invited])} className="cl-search" role="search" action="/coach/clients">
          <label className="sr-only" htmlFor="q">חיפוש לפי שם, מייל או טלפון</label>
          <Icon name="search" />
          {!invited && Object.entries({ f: f === "all" ? "" : f, tier, status, exp: exp || "", sort: sort === "name" ? "" : sort }).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
          <input maxLength={100} id="q" name="q" type="search" enterKeyHint="search" defaultValue={q} placeholder="שם, מייל או טלפון" />
          <button className="iconbtn" aria-label="חיפוש"><Icon name="arrow" /></button>
        </form>
        <FilterDialog key={JSON.stringify([scope, sort, invited, "d"])} value={{ q, f: invited ? "invited" : f, tier, status, exp, sort }} on={on.length}
          show={[...filters.map((x) => ({ value: x.key, label: x.label, count: counts[x.key] })), { value: "invited", label: "הזמנות ממתינות", count: waiting }]}
          tiers={[{ value: "", label: "הכול" }, { value: "frontal", label: WAY.frontal }, { value: "online", label: WAY.online }, ...["personal", "group", "basic", "premium"].map((t) => ({ value: t, label: tierLabel[t] }))]}
          {...(s.caps.owner && { statuses: [{ value: "", label: "כל הסטטוסים" }, ...Object.entries(statusLabel).map(([value, label]) => ({ value, label }))], sorts: Object.entries(SORTS).map(([value, label]) => ({ value, label })) })} />
      </div>
      {(on.length > 0 || q) && <div className="cl-on" role="group" aria-label="סינון פעיל">
        {on.map((x) => <Link key={x.label} href={x.href}>{x.label}<Icon name="x" size={15} /><span className="sr-only">, הסרה</span></Link>)}
        <Link className="cl-on__all" href="/coach/clients">ניקוי הכול</Link>
      </div>}

      {invited ? <Invitations items={listing.invitations} /> : <section aria-label="רשימת מתאמנים ומתאמנות">
        {pagedVisible.length === 0 ? (
          <div className="panel empty"><Icon name="users" size={28} /><h3>{q ? `אין תוצאות עבור “${q}”` : counts.all === 0 && !on.length ? "עוד אין מתאמנים" : "אין מתאמנים בסינון הזה"}</h3>{!on.length && !q && counts.all === 0 && <p>אפשר להזמין מתאמנת ראשונה בכפתור ההזמנה.</p>}</div>
        ) : (
          <ul className="cl-cards">
              {pagedVisible.map((r,i) => {
                const entry=listing.rows[i];
                const available=entry.active && entry.coach_id===s.userId, now=available?listing.now.get(r.relationshipId):undefined;
                // Nothing to show yet: one calm line in its place.
                const fresh=entry.active && !entry.starts_on && !entry.last_activity_at && !r.weekPlanned;
                const until=periodEnd(entry.ends_on,entry.ended_at), { done, due }=r.adherence;
                const plan=entry.plan_title ?? (entry.tier ? tierLabel[entry.tier] : null);
                return (
                <li key={r.relationshipId} className="cl-card">
                  <div className="cl-card__h">
                    <span className="cl-face" aria-hidden="true">{[...r.name.trim()][0]}</span>
                    <div>{available ? <Link id={`cl-${r.relationshipId}`} className="rowlink" href={`/coach/clients/${r.relationshipId}`}><bdi>{r.name}</bdi></Link> : <b className="rowlink"><bdi>{r.name}</bdi></b>}
                      <span className="meta">{[entry.active?statusLabel[entry.status]:"הליווי הסתיים",entry.restricted&&"הזמנות מוגבלות",plan].filter(Boolean).join(" · ")}{entry.remaining_sessions !== null && <> · נותרו <bdi className="num">{entry.remaining_sessions}</bdi></>}</span></div>
                    <WayTag way={wayOf(entry.tier)} />
                  </div>
                  <div className="cl-now">
                    {now ? <SituationLine s={now} by={`cl-${r.relationshipId}`} /> : <span className="meta">{entry.active ? "אצל מאמנת אחרת" : `הליווי נסגר${entry.ended_at ? ` ב־${formatShortDate(entry.ended_at)}` : ""}, הכרטיס אינו פתוח לצפייה`}</span>}
                  </div>
                  {fresh ? <p className="meta">הצטרפות ב־<bdi className="num">{formatShortDate(entry.joined_at)}</bdi>. {available && "מסלול, אימונים ומעקב יופיעו כאן אחרי פתיחת מסגרת."}</p> : <>
                    {available && due > 0 && <div className="cl-keep"><span>התמדה בארבעה שבועות <span className="meta">· <bdi className="num">{done}</bdi> מתוך <bdi className="num">{due}</bdi></span></span><b className="num"><bdi>{Math.round(100 * done / due)}%</bdi></b><Meter done={done} due={due} /></div>}
                    {r.weekPlanned > 0 && <WeekMarks days={r.weekDays} done={r.weekDone} planned={r.weekPlanned} />}
                    <dl className="cl-facts">
                      {available && <div><dt>האימון הבא</dt><dd>{r.next ? <>{formatDate(r.next.at, { weekday: "short", day: "numeric", month: "numeric" })}{r.next.hasTime && <>, <bdi className="num">{workoutTime(r.next.at)}</bdi></>}</> : "לא נקבע"}</dd></div>}
                      {entry.starts_on && until && <div><dt>המסגרת עד</dt><dd><bdi className="num">{formatShortDate(until)}</bdi>
                        {entry.ending && entry.days_to_expiry! <= 14 && <span className="cl-left"> · {entry.days_to_expiry === 1 ? "מסתיימת מחר" : `עוד ${entry.days_to_expiry} ימים`}</span>}</dd></div>}
                      {sort === "last_activity" && <div><dt>פעילות אחרונה</dt><dd>{entry.last_activity_at ? <bdi className="num">{formatShortDate(entry.last_activity_at)}</bdi> : "עוד לא התחילה"}</dd></div>}
                    </dl></>}
                  {available && <div className="cl-card__go"><Link className="btn btn--sm" href={`/coach/clients/${r.relationshipId}`} aria-describedby={`cl-${r.relationshipId}`}>לכרטיס</Link><Link className="btn btn--sm" href={`/coach/messages/${r.relationshipId}`} aria-describedby={`cl-${r.relationshipId}`}><Icon name="chat" size={17} />הודעה</Link></div>}
                </li>
              );})}
          </ul>
        )}
      </section>}
      {!invited && totalPages > 1 && (
        <nav className="row" aria-label="דפדוף ברשימת המתאמנים" style={{ justifyContent: "space-between" }}>
          <span className="meta">עמוד <bdi className="num">{page}</bdi> מתוך <bdi className="num">{totalPages}</bdi> · <bdi className="num">{totalFiltered}</bdi> תוצאות</span>
          <div className="row">
            {page > 1 && <Link className="btn btn--sm btn--quiet" href={buildHref({ page: page - 1 })}>הקודם</Link>}
            {page < totalPages && <Link className="btn btn--sm btn--quiet" href={buildHref({ page: page + 1 })}>הבא</Link>}
          </div>
        </nav>
      )}
    </div>
  );
}

/** 7-day horizon. Shape carries state (filled = done, half = partial, ring = planned, ring+slash = missed, dash = no workout); the text count is always shown. */
function WeekMarks({ days, done, planned }: { days: ClientRow["weekDays"]; done: number; planned: number }) {
  return (
    <div className="cl-week">
      <ol className="cl-week__days" aria-hidden="true">
        {days.map((d) => {
          const state = d.planned === 0 ? "rest" : d.done === d.planned ? "done" : d.done + d.partial > 0 ? "partial" : d.past ? "missed" : "planned";
          return <li key={d.date} className={`is-${state}${d.today ? " is-today" : ""}`}><span>{dayShort(d.date)}</span><i /></li>;
        })}
      </ol>
      <span className="cl-week__txt">השבוע <bdi className="num">{done}/{planned}</bdi> אימונים</span>
    </div>
  );
}
