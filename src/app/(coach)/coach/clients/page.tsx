import Link from "next/link";
import { requireCoach } from "@/lib/session";
import { clientFilterCounts, clientPageRows, followUpCadence, tierLabel, type ClientRow } from "@/lib/clients";
import { asUser } from "@/server/trainee";
import { dayShort, formatShortDate } from "@/lib/dates";
import { Icon, type IconName } from "@/components/ui/icons";
import { InviteDialog } from "./invite-dialog";
import "./clients.css";

export const metadata = { title: "הלקוחות שלי" };

const filters = [
  { key: "all", label: "הכול" },
  { key: "attention", label: "דורשות טיפול" },
  { key: "ending", label: "מסגרת מסתיימת" },
  { key: "inactive", label: "לא פעילות" },
] as const;
type FilterKey = (typeof filters)[number]["key"];

const chip: Record<ClientRow["signals"][number]["key"], [string, IconName]> = {
  pain: ["chip chip--urgent", "alert"], checkin_low: ["chip chip--info", "file"], checkin_due: ["chip", "file"], ending: ["chip chip--schedule", "clock"], health: ["chip chip--urgent", "heart"], none: ["chip chip--ok", "check"],
};

function matches(r: ClientRow, f: FilterKey) {
  if (f === "attention") return r.signals.some((s) => s.key === "pain" || s.key === "checkin_low");
  if (f === "ending") return r.signals.some((s) => s.key === "ending");
  if (f === "inactive") return !r.active;
  return r.active;
}

const PAGE_SIZE = 25;

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ q?: string; f?: string; invite?: string; page?: string }> }) {
  const s = await requireCoach();
  const sp = await searchParams;
  const f = (filters.find((x) => x.key === sp.f)?.key ?? "all") as FilterKey;
  const q = (sp.q ?? "").trim();
  const rawPage = Number(sp.page ?? 1);
  const { counts, pagedVisible, page, totalPages, totalFiltered } = await asUser(async (db) => {
    const counts = await clientFilterCounts(q, db);
    const totalFiltered = counts[f];
    const totalPages = Math.max(1, Math.ceil(totalFiltered / PAGE_SIZE));
    const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.min(Math.floor(rawPage), totalPages) : 1;
    const pagedVisible = await clientPageRows({ filter: f, search: q, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }, db);
    return { counts, pagedVisible, page, totalPages, totalFiltered };
  });
  const count = (k: FilterKey) => counts[k];
  return (
    <div className="stack" style={{ gap: 20 }}>
      <header className="page-head">
        <div><h1>הלקוחות שלי</h1><p>רשימה אחת לכל המתאמנים והמתאמנות, עם מה שחשוב עכשיו.</p></div>
        <div className="row">
          {s.caps.owner && <Link className="btn btn--quiet" href="/coach/reports#export"><Icon name="download" />ייצוא לאקסל</Link>}
          <InviteDialog defaultOpen={sp.invite === "1"} />
        </div>
      </header>

      <form className="cl-search" role="search" action="/coach/clients">
        <label className="sr-only" htmlFor="q">חיפוש לפי שם</label>
        <Icon name="search" />
        <input id="q" name="q" type="search" defaultValue={q} placeholder="חיפוש לפי שם" className="cl-search__input" />
        {f !== "all" && <input type="hidden" name="f" value={f} />}
        <button className="btn btn--sm btn--quiet" type="submit">חיפוש</button>
      </form>

      <nav className="cl-filters" aria-label="סינון">
        {filters.map((x) => (
          <Link key={x.key} href={`/coach/clients?f=${x.key}${q ? `&q=${encodeURIComponent(q)}` : ""}`} className="cl-filter" aria-current={x.key === f ? "true" : undefined}>
            {x.label}<span className="num">{count(x.key)}</span>
          </Link>
        ))}
      </nav>

      <section className="panel panel--flush" aria-label="רשימת מתאמנים ומתאמנות">
        {pagedVisible.length === 0 ? (
          <div className="empty"><Icon name="users" size={28} /><h3>{q ? `אין תוצאות עבור “${q}”` : "אין מתאמנים/ות בסינון הזה"}</h3>{counts.all + counts.inactive === 0 && <p>אפשר להזמין מתאמנת ראשונה בכפתור ההזמנה.</p>}</div>
        ) : (
          <table className="dtable cl-table">
            <caption className="sr-only">מתאמנים/ות, מסלול, התקדמות השבוע, מועד המעקב הבא וסיום מסגרת</caption>
            <thead><tr><th scope="col">שם</th><th scope="col">מה חשוב עכשיו</th><th scope="col">מסלול</th><th scope="col">השבוע</th><th scope="col">מעקב הבא</th><th scope="col">אימון אחרון</th><th scope="col">סיום מסגרת</th></tr></thead>
            <tbody>
              {pagedVisible.map((r) => (
                <tr key={r.relationshipId}>
                  <td><Link className="rowlink" href={`/coach/clients/${r.relationshipId}`}><bdi>{r.name}</bdi></Link></td>
                  <td>
                    <div className="row cl-signals">
                      {(r.signals.length ? r.signals : [{ key: "none" as const, label: "הכול בסדר" }]).map((sg) => { const [cls, icon] = chip[sg.key]; return <span key={sg.key} className={cls}><Icon name={icon} size={15} />{sg.label}</span>; })}
                    </div>
                  </td>
                  <td data-label="מסלול" className="cl-detail">{r.tier ? tierLabel[r.tier] : "אין מסגרת פעילה"}{r.remaining !== null ? <span className="meta"> · נותרו <bdi className="num">{r.remaining}</bdi></span> : null}</td>
                  <td data-label="השבוע"><WeekMarks days={r.weekDays} done={r.weekDone} planned={r.weekPlanned} /></td>
                  <td data-label="מעקב הבא" className="cl-detail">{r.nextFollowUp ? <span className={r.nextFollowUp.overdue ? "cl-due is-urgent" : "cl-due"}><bdi className="num">{r.nextFollowUp.date.split("-").reverse().slice(0, 2).join(".")}</bdi><span className="meta"> · {followUpCadence(r.nextFollowUp.cadence)}{r.nextFollowUp.overdue ? " · באיחור" : ""}</span></span> : <span className="meta">לא הוגדר</span>}</td>
                  <td data-label="אימון אחרון" className="cl-detail">{r.lastWorkoutAt ? <bdi className="num">{formatShortDate(r.lastWorkoutAt)}</bdi> : "עוד לא"}</td>
                  <td data-label="סיום מסגרת" className="cl-detail">{r.endsOn ? <bdi className="num">{r.endsOn.split("-").reverse().join(".")}</bdi> : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      {totalPages > 1 && (
        <nav className="row" aria-label="דפדוף ברשימת הלקוחות" style={{ justifyContent: "space-between" }}>
          <span className="meta">עמוד <bdi className="num">{page}</bdi> מתוך <bdi className="num">{totalPages}</bdi> · <bdi className="num">{totalFiltered}</bdi> תוצאות</span>
          <div className="row">
            {page > 1 && <Link className="btn btn--sm btn--quiet" href={`/coach/clients?f=${f}${q ? `&q=${encodeURIComponent(q)}` : ""}&page=${page - 1}`}>הקודם</Link>}
            {page < totalPages && <Link className="btn btn--sm btn--quiet" href={`/coach/clients?f=${f}${q ? `&q=${encodeURIComponent(q)}` : ""}&page=${page + 1}`}>הבא</Link>}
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
