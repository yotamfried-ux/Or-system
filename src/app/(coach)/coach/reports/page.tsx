import Link from "next/link";
import { requireCoach } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { addDaysIso, localDate } from "@/lib/dates";
import { ExportPanel } from "./export-panel";

export const metadata = { title: "דוחות העסק" };
type Report = { current: { period: { from: string; to: string }; customers: { new: number; active: number; returning: number }; packages: { sold: number; active: number; expiring: number; ended: number; renewed: number; churned: number }; sessions: { scheduled: number; completed: number; partial: number; not_attended: number; cancelled: number; upcoming: number }; checkins: { due: number; submitted: number; overdue: number } } };

export default async function Reports({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; export?: string }> }) {
  const s = await requireCoach();
  const sp = await searchParams;
  const today = localDate(new Date());
  const from = sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) ? sp.from : today.slice(0, 8) + "01";
  const to = sp.to && /^\d{4}-\d{2}-\d{2}$/.test(sp.to) ? sp.to : today;
  const supabase = await supabaseServer();
  const r = s.caps.owner ? await supabase.rpc("business_report_v1", { p_from: from, p_to: to, p_compare: false }) : null;
  const rep = (r?.data ?? null) as Report | null;
  const c = rep?.current;
  const tile = (label: string, v: number | undefined, sub?: string) => <div className="tile"><span>{label}</span><b className="num">{v ?? "—"}</b>{sub && <small className="meta">{sub}</small>}</div>;
  return (
    <div className="stack" style={{ gap: 20 }}>
      <header className="page-head"><div><h1>דוחות העסק</h1><p>נתונים מהשרת לתקופה שנבחרה. אין כאן הכנסות או רווח מחושבים מביקורים.</p></div></header>
      {!s.caps.owner ? <p className="banner banner--info">הדוחות זמינים לבעלת העסק.</p> : <>
        <form className="row" action="/coach/reports" aria-label="תקופה">
          <div className="field"><label htmlFor="r-from">מתאריך</label><input id="r-from" name="from" type="date" className="input" defaultValue={from} /></div>
          <div className="field"><label htmlFor="r-to">עד תאריך</label><input id="r-to" name="to" type="date" className="input" defaultValue={to} /></div>
          <button className="btn btn--quiet" style={{ alignSelf: "end" }}>עדכון</button>
          <Link className="btn btn--ghost" style={{ alignSelf: "end" }} href={`/coach/reports?from=${addDaysIso(today, -29)}&to=${today}`}>30 הימים האחרונים</Link>
        </form>
        {r?.error ? <p className="banner banner--urgent" role="alert">הדוח לא נטען. נסי שוב.</p> : c && <>
          <section aria-labelledby="cu-t"><h2 id="cu-t" className="rp-h">מתאמנות</h2><div className="tiles">{tile("פעילות", c.customers.active)}{tile("חדשות בתקופה", c.customers.new)}{tile("חוזרות", c.customers.returning)}</div></section>
          <section aria-labelledby="pk-t"><h2 id="pk-t" className="rp-h">מסגרות</h2><div className="tiles">{tile("נמכרו", c.packages.sold)}{tile("פעילות", c.packages.active)}{tile("מסתיימות בקרוב", c.packages.expiring)}{tile("חודשו", c.packages.renewed)}</div></section>
          <section aria-labelledby="ss-t"><h2 id="ss-t" className="rp-h">אימונים</h2><div className="tiles">{tile("שובצו", c.sessions.scheduled)}{tile("בוצעו", c.sessions.completed)}{tile("חלקיים", c.sessions.partial)}{tile("לא התקיימו", c.sessions.not_attended, "מועד שעבר בלי אימון רשום")}</div></section>
          <section aria-labelledby="ck-t"><h2 id="ck-t" className="rp-h">שאלוני מעקב</h2><div className="tiles">{tile("נדרשו", c.checkins.due)}{tile("מולאו", c.checkins.submitted)}{tile("באיחור", c.checkins.overdue)}</div></section>
        </>}
        <section className="panel" id="export" aria-labelledby="ex-t"><div className="panel-title"><h2 id="ex-t">ייצוא רשימת מתאמנות</h2></div><ExportPanel /></section>
      </>}
    </div>
  );
}
