import Link from "next/link";
import { ClientsExport } from "@/components/coach/export-button";
import { requireCoach } from "@/lib/session";
import { clientRows, followUpCadence, tierLabel, type ClientRow } from "@/lib/clients";
import { asUser } from "@/server/trainee";
import { dayShort, formatShortDate, periodEnd } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import { SituationLine } from "@/components/coach/situation";
import { rosterSituations, situations } from "@/lib/coach";
import { InviteDialog } from "./invite-dialog";
import { PendingInvitations, type Invitation } from "./invitations";
import { phoneQuery } from "@/lib/phone";
import "./clients.css";

export const metadata = { title: "הלקוחות שלי" };

const filters = [
  { key: "all", label: "הכול" },
  { key: "attention", label: "דורשות טיפול" },
  { key: "ending", label: "מסגרת מסתיימת" },
  { key: "inactive", label: "לא פעילות" },
] as const;
type FilterKey = (typeof filters)[number]["key"];

const PAGE_SIZE = 25;

const VALID_TIERS = new Set(["basic", "premium", "personal", "group"]);
const VALID_STATUSES = new Set(["active", "frozen", "onboarding", "ended"]);
const VALID_SORTS = new Set(["name", "last_activity", "remaining_sessions", "expiry"]);

export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; f?: string; invite?: string; ended?: string; invitations?: string; page?: string; tier?: string; status?: string; exp?: string; sort?: string }>;
}) {
  const s = await requireCoach();
  const sp = await searchParams;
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
  const hasAnyFilter = Boolean(q || tier || status || exp || sp.sort || f !== "all");
  const count = (k: FilterKey) => counts[k];
  return (
    <div className="stack" style={{ gap: 20 }}>
      <header className="page-head">
        <div><h1>הלקוחות שלי</h1><p>רשימה אחת לכל המתאמנים והמתאמנות, עם מה שחשוב עכשיו.</p></div>
        <div className="row">
          {s.caps.owner && <ClientsExport key={JSON.stringify(exportFilters)} filters={exportFilters} />}
          <InviteDialog defaultOpen={sp.invite === "1"} />
        </div>
      </header>

      {sp.ended === "1" && <p className="banner banner--ok" role="status"><Icon name="check" /><span>הליווי הסתיים. הכול נשמר, ואפשר למצוא את הלקוחה תחת <Link href="/coach/clients?f=inactive">לא פעילות</Link>.</span></p>}
      <PendingInvitations items={listing.invitations} open={sp.invitations === "1"} />

      <form key={JSON.stringify([scope,sort])} className="cl-search" role="search" action="/coach/clients">
        <div className="cl-search__field">
          <label className="sr-only" htmlFor="q">חיפוש לפי שם, מייל או טלפון</label>
          <Icon name="search" />
          <input type="hidden" name="f" value={f} />
          <input maxLength={100} id="q" name="q" type="search" defaultValue={q} placeholder="חיפוש לפי שם, מייל או טלפון" className="cl-search__input" />
        </div>
        {s.caps.owner && (
          <div className="cl-search__filters">
            <select name="tier" aria-label="סינון לפי מסלול" className="input" defaultValue={tier}>
              <option value="">כל המסלולים</option>
              <option value="basic">Basic</option>
              <option value="premium">Premium</option>
              <option value="personal">אישי</option>
              <option value="group">קבוצתי</option>
            </select>
            <select name="status" aria-label="סינון לפי סטטוס" className="input" defaultValue={status}>
              <option value="">כל הסטטוסים</option>
              <option value="active">פעיל</option>
              <option value="frozen">מוקפא</option>
              <option value="onboarding">בהצטרפות</option>
              <option value="ended">הסתיים</option>
            </select>
            <input name="exp" type="number" min="1" max="365" defaultValue={exp || ""} placeholder="תפוגה (ימים)" aria-label="מסתיים בתוך ימים" className="input" />
            <select name="sort" aria-label="מיון" className="input" defaultValue={sort}>
              <option value="name">מיון: שם</option>
              <option value="last_activity">מיון: פעילות אחרונה</option>
              <option value="remaining_sessions">מיון: אימונים שנותרו</option>
              <option value="expiry">מיון: תאריך סיום</option>
            </select>
          </div>
        )}
        <div className="cl-search__actions">
          <button className="btn btn--sm btn--primary" type="submit">חיפוש וסינון</button>
          {hasAnyFilter && <Link className="btn btn--sm btn--quiet" href="/coach/clients">איפוס</Link>}
        </div>
      </form>

      <nav className="cl-filters" aria-label="סינון">
        {filters.map((x) => (
          <Link key={x.key} href={buildHref({ f: x.key, page: 1 })} className="cl-filter" aria-current={x.key === f ? "true" : undefined}>
            {x.label}<span className="num">{count(x.key)}</span>
          </Link>
        ))}
      </nav>

      <section className="panel panel--flush" aria-label="רשימת מתאמנים ומתאמנות">
        {pagedVisible.length === 0 ? (
          <div className="empty"><Icon name="users" size={28} /><h3>{q ? `אין תוצאות עבור “${q}”` : "אין מתאמנים/ות בסינון הזה"}</h3>{!hasAnyFilter && counts.all === 0 && <p>אפשר להזמין מתאמנת ראשונה בכפתור ההזמנה.</p>}</div>
        ) : (
          <table className="dtable cl-table">
            <caption className="sr-only">מתאמנים/ות, מסלול, התקדמות השבוע, מועד המעקב הבא וסיום מסגרת</caption>
            <thead><tr><th scope="col">שם</th><th scope="col">מה חשוב עכשיו</th><th scope="col">מסלול</th><th scope="col">השבוע</th><th scope="col">מעקב הבא</th><th scope="col">פעילות אחרונה</th><th scope="col">תקופת מסגרת</th></tr></thead>
            <tbody>
              {pagedVisible.map((r,i) => {
                const entry=listing.rows[i];
                const available=entry.active && entry.coach_id===s.userId, now=available?listing.now.get(r.relationshipId):undefined;
                // Nothing to show yet in any column: one calm line in their place.
                const fresh=entry.active && !entry.starts_on && !entry.last_activity_at && !r.weekPlanned;
                const until=periodEnd(entry.ends_on,entry.ended_at);
                return (
                <tr key={r.relationshipId}>
                  <td>{available ? <Link id={`cl-${r.relationshipId}`} className="rowlink" href={`/coach/clients/${r.relationshipId}`}><bdi>{r.name}</bdi></Link> : <b className="rowlink"><bdi>{r.name}</bdi></b>}
                    <div className="meta">{entry.active?statusLabel[entry.status]:"הליווי הסתיים"}{entry.restricted?" · הזמנות מוגבלות":""}</div></td>
                  <td className="cl-now">
                    {now ? <SituationLine s={now} by={`cl-${r.relationshipId}`} /> : <span className="meta">{entry.active ? "אצל מאמנת אחרת" : `הליווי נסגר${entry.ended_at ? ` ב־${formatShortDate(entry.ended_at)}` : ""}, הכרטיס אינו פתוח לצפייה`}</span>}
                  </td>
                  {fresh ? <td colSpan={5} className="cl-fresh meta"><p>הצטרפות ב־<bdi className="num">{formatShortDate(entry.joined_at)}</bdi>. {available && "מסלול, אימונים ומעקב יופיעו כאן אחרי פתיחת מסגרת."}</p></td> : <>
                  <td data-label="מסלול" className="cl-detail">{entry.plan_title ?? (entry.tier ? tierLabel[entry.tier] : <span className="meta">עוד אין מסגרת</span>)}{entry.remaining_sessions !== null ? <span className="meta"> · נותרו <bdi className="num">{entry.remaining_sessions}</bdi></span> : null}</td>
                  <td data-label="השבוע" className={r.weekPlanned ? undefined : "cl-detail"}>{r.weekPlanned ? <WeekMarks days={r.weekDays} done={r.weekDone} planned={r.weekPlanned} /> : <span className="meta">{available ? "אין אימונים השבוע" : "–"}</span>}</td>
                  <td data-label="מעקב הבא" className="cl-detail">{r.nextFollowUp ? <span className={r.nextFollowUp.overdue ? "cl-due is-urgent" : "cl-due"}><bdi className="num">{r.nextFollowUp.date.split("-").reverse().slice(0, 2).join(".")}</bdi><span className="meta"> · {followUpCadence(r.nextFollowUp.cadence)}{r.nextFollowUp.overdue ? " · באיחור" : ""}</span></span> : <span className="meta">{available ? "אין מעקב קבוע" : "–"}</span>}</td>
                  <td data-label="פעילות אחרונה" className="cl-detail">{entry.last_activity_at ? <bdi className="num">{formatShortDate(entry.last_activity_at)}</bdi> : <span className="meta">עוד לא התחילה</span>}</td>
                  <td data-label="תקופת מסגרת" className="cl-detail">{entry.starts_on && until ? <><bdi className="num">{formatShortDate(entry.starts_on)}</bdi> – <bdi className="num">{formatShortDate(until)}</bdi>
                    {entry.ending && entry.days_to_expiry! <= 14 && <span className="meta cl-left">{entry.days_to_expiry === 1 ? "מסתיימת מחר" : `עוד ${entry.days_to_expiry} ימים`}</span>}</> : <span className="meta">עוד לא נקבעה</span>}</td></>}
                </tr>
              );})}
            </tbody>
          </table>
        )}
      </section>
      {totalPages > 1 && (
        <nav className="row" aria-label="דפדוף ברשימת הלקוחות" style={{ justifyContent: "space-between" }}>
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
      <span className="cl-week__txt"><bdi className="num">{done}/{planned}</bdi> אימונים</span>
    </div>
  );
}
