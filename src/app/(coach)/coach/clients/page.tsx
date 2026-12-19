import Link from "next/link";
import { requireCoach } from "@/lib/session";
import { clientFilterCounts, clientPageRows, followUpCadence, tierLabel, type ClientRow } from "@/lib/clients";
import { parsePageParam } from "@/lib/coach";
import { asUser } from "@/server/trainee";
import { dayShort, formatShortDate } from "@/lib/dates";
import { Icon, type IconName } from "@/components/ui/icons";
import { InviteDialog } from "./invite-dialog";
import { requestDb } from "@/lib/db/server";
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

const VALID_TIERS = new Set(["basic", "premium", "personal", "group"]);
const VALID_STATUSES = new Set(["active", "frozen", "onboarding", "ended"]);
const VALID_SORTS = new Set(["name", "last_activity", "remaining_sessions", "expiry"]);

export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; f?: string; invite?: string; page?: string; tier?: string; status?: string; exp?: string; sort?: string }>;
}) {
  const s = await requireCoach();
  const sp = await searchParams;
  const f = (filters.find((x) => x.key === sp.f)?.key ?? "all") as FilterKey;
  const q = (sp.q ?? "").trim();
  const tier = sp.tier && VALID_TIERS.has(sp.tier) ? sp.tier : "";
  const status = sp.status && VALID_STATUSES.has(sp.status) ? sp.status : "";
  const exp = sp.exp && /^\d+$/.test(sp.exp) && Number(sp.exp) > 0 ? Number(sp.exp) : 0;
  const sort = sp.sort && VALID_SORTS.has(sp.sort) ? sp.sort : "name";
  const ownerMode = s.caps.owner && Boolean(tier || status || exp || sp.sort);
  const statusLabel: Record<string, string> = { active: "פעיל", frozen: "מוקפא", onboarding: "בהצטרפות", ended: "הסתיים" };
  const { counts, pagedVisible, page: coachPage, totalFiltered: coachTotalFiltered } = await asUser(async (db) => {
    const counts = await clientFilterCounts(q, db);
    const totalFiltered = counts[f];
    const totalPages = Math.max(1, Math.ceil(totalFiltered / PAGE_SIZE));
    const page = parsePageParam(sp.page, totalPages);
    const pagedVisible = ownerMode ? [] : await clientPageRows({ filter: f, search: q, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }, db);
    return { counts, pagedVisible, page, totalPages, totalFiltered };
  });
  type OwnerRow = { relationship_id: string; name: string | null; plan_title: string | null; tier: string | null; status: string | null; starts_on: string | null; ends_on: string | null; remaining_sessions: number | null; last_activity_at: string | null; restricted: boolean };
  let ownerData: null | { total: number; rows: OwnerRow[] } = null;
  let ownerPage = parsePageParam(sp.page);
  if (ownerMode) {
    const reqDb = await requestDb();
    const oFilters: Record<string, string | number> = {};
    if (q) oFilters.query = q;
    if (tier) oFilters.tier = tier;
    if (status) oFilters.status = status;
    if (exp) oFilters.expiring_within_days = exp;
    const res = await reqDb.rpc("owner_customers_v1", { p_filters: oFilters, p_sort: sort, p_offset: (ownerPage - 1) * PAGE_SIZE, p_limit: PAGE_SIZE });
    ownerData = (res.data ?? { total: 0, rows: [] }) as unknown as { total: number; rows: OwnerRow[] };
    const maxOwnerPage = Math.max(1, Math.ceil((ownerData.total ?? 0) / PAGE_SIZE));
    if (ownerPage > maxOwnerPage) {
      ownerPage = maxOwnerPage;
      const clamped = await reqDb.rpc("owner_customers_v1", { p_filters: oFilters, p_sort: sort, p_offset: (ownerPage - 1) * PAGE_SIZE, p_limit: PAGE_SIZE });
      ownerData = (clamped.data ?? { total: 0, rows: [] }) as unknown as { total: number; rows: OwnerRow[] };
    }
  }
  const page = ownerMode ? ownerPage : coachPage;
  const totalFiltered = ownerMode ? (ownerData?.total ?? 0) : coachTotalFiltered;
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
  const exportParams = new URLSearchParams();
  if (q) exportParams.set("custQuery", q);
  if (tier) exportParams.set("custTier", tier);
  if (status) exportParams.set("custStatus", status);
  if (exp) exportParams.set("custExpiring", String(exp));
  const exportHref = `/coach/reports${exportParams.toString() ? `?${exportParams.toString()}` : ""}#export`;
  const hasAnyFilter = Boolean(q || tier || status || exp || sp.sort || f !== "all");
  const count = (k: FilterKey) => counts[k];
  return (
    <div className="stack" style={{ gap: 20 }}>
      <header className="page-head">
        <div><h1>הלקוחות שלי</h1><p>רשימה אחת לכל המתאמנים והמתאמנות, עם מה שחשוב עכשיו.</p></div>
        <div className="row">
          {s.caps.owner && <Link className="btn btn--quiet" href={exportHref}><Icon name="download" />ייצוא לאקסל</Link>}
          <InviteDialog defaultOpen={sp.invite === "1"} />
        </div>
      </header>

      <form className="cl-search" role="search" action="/coach/clients">
        <div className="cl-search__field">
          <label className="sr-only" htmlFor="q">חיפוש לפי שם, מייל או טלפון</label>
          <Icon name="search" />
          <input id="q" name="q" type="search" defaultValue={q} placeholder="חיפוש לפי שם, מייל או טלפון" className="cl-search__input" />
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
          <Link key={x.key} href={buildHref({ f: x.key, tier: "", status: "", exp: "", sort: "", page: 1 })} className="cl-filter" aria-current={!ownerMode && x.key === f ? "true" : undefined}>
            {x.label}<span className="num">{count(x.key)}</span>
          </Link>
        ))}
      </nav>

      <section className="panel panel--flush" aria-label="רשימת מתאמנים ומתאמנות">
        {ownerMode ? (
          (ownerData?.rows ?? []).length === 0 ? (
            <div className="empty"><Icon name="users" size={28} /><h2>אין תוצאות תואמות לסינון</h2></div>
          ) : (
            <table className="dtable cl-table">
              <thead><tr><th>שם</th><th>מסלול</th><th>סטטוס</th><th>התחלה</th><th>סיום</th><th>אימונים שנותרו</th><th>פעילות אחרונה</th><th>הגבלה</th></tr></thead>
              <tbody>
                {(ownerData?.rows ?? []).map((r) => (
                  <tr key={r.relationship_id}>
                    <td data-label="שם"><Link className="rowlink" href={`/coach/clients/${r.relationship_id}`}><bdi>{r.name || "מתאמנת"}</bdi></Link></td>
                    <td data-label="מסלול">{r.plan_title ?? (r.tier ? tierLabel[r.tier] : "—")}</td>
                    <td data-label="סטטוס">{(r.status && statusLabel[r.status]) ?? r.status ?? "—"}</td>
                    <td data-label="התחלה" className="num">{r.starts_on ? r.starts_on.split("-").reverse().join(".") : "—"}</td>
                    <td data-label="סיום" className="num">{r.ends_on ? r.ends_on.split("-").reverse().join(".") : "—"}</td>
                    <td data-label="אימונים שנותרו" className="num">{r.remaining_sessions ?? "—"}</td>
                    <td data-label="פעילות אחרונה" className="num">{r.last_activity_at ? formatShortDate(r.last_activity_at) : "עוד לא"}</td>
                    <td data-label="הגבלה">{r.restricted ? "מוגבלת" : "ללא"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : pagedVisible.length === 0 ? (
          <div className="empty"><Icon name="users" size={28} /><h2>{q ? `אין תוצאות עבור “${q}”` : "אין מתאמנים/ות בסינון הזה"}</h2>{counts.all + counts.inactive === 0 && <p>אפשר להזמין מתאמנת ראשונה בכפתור ההזמנה.</p>}</div>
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
        <nav className="row" aria-label="דפדוף בין עמודים" style={{ justifyContent: "space-between" }}>
          <span className="meta" role="status" aria-live="polite">עמוד <bdi className="num">{page}</bdi> מתוך <bdi className="num">{totalPages}</bdi> · <bdi className="num">{totalFiltered}</bdi> תוצאות</span>
          <div className="row">
            {page > 1 && <Link className="btn btn--sm btn--quiet" rel="prev" aria-label="עמוד קודם" href={buildHref({ page: page - 1 })}>הקודם</Link>}
            {page < totalPages && <Link className="btn btn--sm btn--quiet" rel="next" aria-label="עמוד הבא" href={buildHref({ page: page + 1 })}>הבא</Link>}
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
