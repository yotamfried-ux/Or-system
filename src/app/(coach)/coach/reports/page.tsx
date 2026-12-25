import "./reports.css";
import Link from "next/link";
import { BusinessExport } from "@/components/coach/export-button";
import { requireCoach } from "@/lib/session";
import { localDate } from "@/lib/dates";
import { PERIODS, periodText, readPeriod } from "@/lib/business-report";
import { DrillView, isDrill } from "./drill";
import { OverviewView } from "./overview";
import { PaymentsView } from "./payments";

export const metadata = { title: "דוחות העסק" };

type Query = { view?: string; period?: string; from?: string; to?: string; show?: string; month?: string; page?: string; tier?: string };

export default async function Reports({ searchParams }: { searchParams: Promise<Query> }) {
  const s = await requireCoach(), raw = await searchParams;
  const q = Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === "string")) as Query;
  if (!s.caps.owner) return <div className="stack report-page"><h1>דוחות העסק</h1><p className="banner banner--info">הדוחות והתשלומים זמינים לבעלת העסק.</p></div>;

  const today = localDate(new Date()), period = readPeriod(q, today);
  const view = q.view === "payments" ? "payments" : "overview";
  const page = /^[1-9]\d{0,4}$/.test(q.page ?? "") ? Number(q.page) : 1;
  const dates: Record<string, string> = period.key === "month" ? {} : period.key === "custom" ? { period: "custom", from: period.from, to: period.to } : { period: period.key };
  const href = (show: string, extra: Record<string, string> = {}) => {
    const p = new URLSearchParams({ ...(view === "payments" && !show ? { view } : {}), ...dates, ...(show ? { show } : {}), ...extra });
    if (p.get("view") === "overview") p.delete("view");
    return "/coach/reports" + (p.size ? "?" + p : "");
  };
  const pick = (key: string) => "/coach/reports?" + new URLSearchParams({ ...(view === "payments" ? { view } : {}), period: key });
  return (
    <div className="stack report-page">
      <header className="rp-head"><h1>דוחות העסק</h1>
        <nav className="rp-seg" aria-label="מה להציג">
          <Link href={href("", { view: "overview" })} aria-current={view === "overview" ? "page" : undefined}>סקירה</Link>
          <Link href={href("", { view: "payments" })} aria-current={view === "payments" ? "page" : undefined}>תשלומים</Link>
        </nav>
        <span className="rp-head__end"><BusinessExport from={period.from} to={period.to} period={periodText(period)} /></span>
      </header>
      <div className="rp-period">
        <nav className="rp-seg" aria-label="תקופה">{PERIODS.map(([k, label]) => <Link key={k} href={pick(k)} aria-current={period.key === k ? "true" : undefined}>{label}</Link>)}</nav>
        <p>{periodText(period)}{view === "overview" && `, בהשוואה ל־${periodText(period.before, period.before.to.slice(0, 4) !== period.to.slice(0, 4))}`}</p>
        {period.key === "custom" && <form className="rp-range" action="/coach/reports" noValidate>
          {view === "payments" && <input type="hidden" name="view" value="payments" />}<input type="hidden" name="period" value="custom" />
          <div className="field"><label htmlFor="r-from">מתאריך</label><input id="r-from" name="from" type="date" className="input" max={today} defaultValue={period.error ? q.from : period.from} aria-describedby={period.error ? "r-err" : undefined} /></div>
          <div className="field"><label htmlFor="r-to">עד תאריך</label><input id="r-to" name="to" type="date" className="input" max={today} defaultValue={period.error ? q.to : period.to} aria-describedby={period.error ? "r-err" : undefined} /></div>
          <button className="btn">הצגה</button>
          {period.error && <p id="r-err" className="error" role="alert">{period.error} בינתיים מוצג החודש.</p>}
        </form>}
      </div>
      {view === "payments" ? <PaymentsView owner={s.userId} confirmed={s.caps.step_up} period={period} today={today} page={page} href={(n) => href("", { page: String(n) }) + "#pays-t"} />
        : <OverviewView period={period} today={today} href={href} />}
      {view === "overview" && isDrill(q.show) && <DrillView show={q.show} period={period} today={today} month={q.month} page={page} tier={q.tier} href={href} />}
    </div>
  );
}
