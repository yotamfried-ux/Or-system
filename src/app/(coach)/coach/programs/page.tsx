import Link from "next/link";
import { requireCoach } from "@/lib/session";
import { asUser } from "@/server/trainee";
import { defaults } from "@/server/training";
import { people, reusablePrograms, storedVersion, type Person } from "@/server/programs";
import { isUuid } from "@/lib/uuid";
import { Icon } from "@/components/ui/icons";
import { UndoProvider } from "@/components/ui/undo-bar";
import { SearchPeople } from "./search-people";
import { ReuseFold } from "./reuse-fold";
import "./programs.css";

export const metadata = { title: "תוכניות" };

const workoutsText = (n: number) => n === 1 ? "אימון אחד" : `${n} אימונים`;
const initials = (name: string) => name.split(/\s+/).slice(0, 2).map((x) => x[0]).join("");
const pageNumber = (v?: string) => v && /^[1-9]\d{0,5}$/.test(v) ? Number(v) : 1;

export default async function ProgramsPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; reuse?: string; copy?: string; v?: string }> }) {
  await requireCoach();
  const sp = await searchParams, q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const page = pageNumber(sp.page), reusePage = pageNumber(sp.reuse), version = pageNumber(sp.v);
  const [prefs, reusable, copied] = await Promise.all([defaults(), reusablePrograms(reusePage),
    isUuid(sp.copy) ? asUser((db) => storedVersion(db, sp.copy!, version)) : null]);
  const list = await people(q, prefs.weeks, page);
  const copy = copied ? `copy=${sp.copy}&v=${version}` : "";
  const now = list.people.filter((p) => p.now), rest = list.people.filter((p) => !p.now);
  const at = (n: number) => "/coach/programs?" + new URLSearchParams({ ...(q ? { q } : {}), ...(copied ? { copy: sp.copy!, v: String(version) } : {}), ...(n > 1 ? { page: String(n) } : {}) });

  function Row({ p }: { p: Person }) {
    const reason = p.draft ? "טיוטה פתוחה" : !p.program ? "בלי תוכנית" : p.reasons.join(" · ");
    return <li><Link className="pp-row" href={`/coach/programs/for/${p.id}${copy && !p.draft ? "?" + copy : ""}`}>
      <span className="pp-av" aria-hidden="true">{initials(p.name)}</span>
      <span className="pp-who"><b><bdi>{p.name}</bdi></b><span className="meta">{p.program ? <><bdi>{p.program}</bdi> · {workoutsText(p.count)}</> : "עוד אין תוכנית"}</span></span>
      {reason && <span className={`chip ${p.draft ? "chip--now" : "chip--schedule"}`}>{reason}</span>}
      <Icon name="arrow" size={18} /></Link></li>;
  }

  return <UndoProvider>
    <div className="stack pp">
      <header className="page-head"><div><h1>תוכניות</h1></div></header>
      <nav className="tabs" aria-label="תוכניות ומאגר"><Link aria-current="page" href="/coach/programs">בניית תוכנית</Link><Link href="/coach/programs/exercises">מאגר תרגילים</Link></nav>
      <div className="stack pp-narrow">
        <h2 className="pp-h2">למי בונים?</h2>
        {copied && <p className="banner banner--info"><Icon name="info" /><span>מתחילים מ״<bdi>{copied.name}</bdi>״. בוחרים למי, והמקור לא משתנה. <Link className="tap" href="/coach/programs">בלי להעתיק</Link></span></p>}
        <SearchPeople initial={q} />
        {now.length > 0 && <section className="stack-sm" aria-labelledby="pp-now"><h3 className="pp-sec" id="pp-now">כדאי לבנות עכשיו</h3><ul className="panel panel--flush pp-rows">{now.map((p) => <Row key={p.id} p={p} />)}</ul></section>}
        {rest.length > 0 && <section className="stack-sm" aria-labelledby="pp-rest"><h3 className="pp-sec" id="pp-rest">{now.length ? "כל השאר" : "מתאמנים"}</h3><ul className="panel panel--flush pp-rows">{rest.map((p) => <Row key={p.id} p={p} />)}</ul></section>}
        {!list.people.length && (q ? <p className="panel muted" role="status">לא מצאנו שם כזה.</p>
          : page > 1 ? <p className="panel muted">אין עוד מתאמנים.</p>
          : <div className="panel empty"><Icon name="users" size={28} /><h3>עוד אין מתאמנים פעילים</h3><p>תוכנית נבנית למישהו מסוים. מתחילים בהזמנה.</p><Link className="btn btn--primary" href="/coach/clients?invite=1">הזמנת מתאמנת</Link></div>)}
        {(page > 1 || list.more) && <nav className="row" aria-label="עמודי מתאמנים">
          {page > 1 && <Link className="btn btn--sm btn--quiet" href={at(page - 1)}>הקודם</Link>}<span className="meta">עמוד {page}</span>
          {list.more && <Link className="btn btn--sm btn--quiet" href={at(page + 1)}>הבא</Link>}</nav>}
        <ReuseFold items={reusable.items} total={reusable.total} page={reusePage} />
      </div>
    </div>
  </UndoProvider>;
}
