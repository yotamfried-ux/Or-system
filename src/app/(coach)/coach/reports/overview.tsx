import Link from "next/link";
import type { ReactNode } from "react";
import { asUser } from "@/server/trainee";
import { Icon } from "@/components/ui/icons";
import { UndoProvider } from "@/components/ui/undo-bar";
import { chartFrom, chartMonths, change, type AttendanceRow, type Overview as Data, type Period, type Sums } from "@/lib/business-report";
import { contactsNow } from "@/lib/contact-rules";
import { contactFacts } from "@/lib/coach";
import type { Charge, ChargesPage } from "@/lib/charges";
import { chargeNote } from "@/lib/charges";
import { money, tierLabel } from "@/lib/price";
import { ContactList } from "./contact-list";
import { MonthChart } from "./month-chart";
import { sums, totalOwed } from "./payments";

export type Link2 = (show: string, extra?: Record<string, string>) => string;
export const net = (s: Sums) => Object.fromEntries(Object.entries(s).map(([c, x]) => [c, x.net]));
const ils = (s: Sums) => s.ILS?.net ?? 0;
/** The rest of the list in one line: "עוד מתאמן אחד, 1,490 ₪". */
function restText(rest: Charge[]) {
  const n = new Set(rest.map((c) => c.relationship_id)).size;
  return `עוד ${n === 1 ? "מתאמן אחד" : `${n} מתאמנים`}, ${sums(totalOwed(rest))}`;
}
const people = (n: number) => n === 1 ? "מתאמן אחד" : `${n} מתאמנים`;

/** Nothing was recorded or confirmed, so there is no sum to show. */
const None = () => <><span aria-hidden="true">–</span><span className="sr-only">אין נתון</span></>;

export function Meter({ a, wide }: { a: Pick<AttendanceRow, "name" | "total" | "done" | "relationship_id"> & { partial?: number }; wide?: boolean }) {
  return <li className="rp-meter"><Link href={`/coach/clients/${a.relationship_id}?tab=training#ps-t`}><bdi>{a.name}</bdi></Link>
    <span className="rp-meter__bar" aria-hidden="true"><span style={{ inlineSize: `${a.done / a.total * 100}%` }} /></span>
    <span className="num">{a.done} מתוך {a.total}{wide && a.partial ? <span className="meta"> · {a.partial === 1 ? "אחד חלקי" : `${a.partial} חלקיים`}</span> : null}</span></li>;
}

export async function OverviewView({ period, today, href }: { period: Period; today: string; href: Link2 }) {
  const { data, charges, contacts } = await asUser(async (c) => {
    const r = (await c.query<{ data: Data; charges: ChargesPage }>(
      "select or_private.report_overview($1,$2,$3,$4,$5) data, or_private.charges_page() charges",
      [period.from, period.to, period.before.from, period.before.to, chartFrom(period, today) + "-01"])).rows[0];
    return { data: r.data, charges: r.charges, contacts: contactsNow(await contactFacts(c)) };
  });
  const income = ils(data.income), before = ils(data.income_before), w = data.workouts, wb = data.workouts_before, { active } = data.people;
  const paidBefore = !!data.first_payment && data.first_payment <= period.before.to, membersBefore = !!data.first_membership && data.first_membership <= period.before.to;
  const figure = (key: string, label: string, value: ReactNode, note: string) => <Link className="rp-fig" href={href(key)} scroll={false} prefetch={false} data-drill={key}>
    <span className="rp-fig__l">{label}<Icon name="arrow" size={18} /></span><b className="num">{value}</b><span className="rp-fig__c">{note}</span></Link>;
  const more = (key: string, label = "כולם") => <Link className="rp-link" href={href(key)} scroll={false} prefetch={false} data-drill={key}>{label}</Link>;
  const names = (p: { count: number; names: string[] }) => !p.count ? "אין" : p.names.join(", ") + (p.count > p.names.length ? ` ועוד ${p.count - p.names.length}` : "");
  const months = chartMonths(data.months, data.first_payment).map((m) => ({ month: m.month, net: ils(m.sum) }));
  return <>
    <section className="rp-figs" aria-label="המספרים העיקריים">
      {figure("income", "הכנסות", data.first_payment ? <bdi>{sums(net(data.income))}</bdi> : <None />, Object.keys(data.income).length === 0 ? "לא נרשמו תשלומים" : change(income, before, paidBefore, (n) => money(n)))}
      {figure("debt", "חובות פתוחים", data.debt.people || !data.debt.unknown ? <bdi>{sums(data.debt.sum)}</bdi> : <None />, data.debt.people ? `${people(data.debt.people)}, נכון להיום` : data.debt.unknown ? `מחכה לאימות אצל ${people(data.debt.unknown)}` : "אין חובות")}
      {figure("active", "מתאמנים פעילים", active.count, change(active.count, data.active_before, membersBefore))}
      {figure("attendance", "אימונים שבוצעו", w.total ? <>{w.done} <small>מתוך {w.total}</small></> : "0", !w.total ? "לא נקבעו אימונים בתקופה" : wb.total ? `לפני כן ${wb.done} מתוך ${wb.total}` : "אין נתונים להשוואה")}
    </section>
    <div className="rp-two">
      <section className="panel rp-p" aria-labelledby="mo-t">
        {!data.first_payment ? <><div className="rp-t"><h2 id="mo-t">הכנסות לפי חודש</h2></div><p className="muted">עוד לא נרשמו תשלומים. הגרף יופיע אחרי הראשון.</p></> : <MonthChart months={months} from={period.from.slice(0, 7)} to={period.to.slice(0, 7)} hrefs={Object.fromEntries(months.map((m) => [m.month, href("month", { month: m.month })]))} />}
      </section>
      <section className="panel rp-p" aria-labelledby="owe-t"><div className="rp-t"><h2 id="owe-t">מי צריך לשלם</h2>{charges.open.length > 0 && <Link className="rp-link" href={href("", { view: "payments" })}>לתשלומים</Link>}</div>
        {charges.open.length ? <ul className="rp-rows">{charges.open.slice(0, 3).map((c) => <li key={c.charge_id}><Link href={href("", { view: "payments" })}><span><b><bdi>{c.name}</bdi></b><span>{(c.title ?? tierLabel[c.tier] ?? c.tier).split(" · ")[0]} · {chargeNote(c, today)}</span></span><b className="num"><bdi>{money(c.remaining_minor!, c.currency!)}</bdi></b><span className="sr-only">, לרישום התשלום</span><Icon name="arrow" size={18} /></Link></li>)}</ul>
          : <p className="muted">{charges.asked.length || charges.unknown.length ? "אין חובות שאומתו." : "אין תשלומים פתוחים."}</p>}
        {charges.open.length > 3 && <p><Link className="rp-link" href={href("", { view: "payments" })}><span>{restText(charges.open.slice(3))}<span className="sr-only">, לרשימת התשלומים</span></span></Link></p>}
        {charges.asked.length > 0 && <p className="meta">{charges.asked.length === 1 ? "תקופה אחת" : `${charges.asked.length} תקופות`} {charges.asked.length === 1 ? "מחכה" : "מחכות"} לאימות, אם שולמו או לא. <Link className="tap" href={href("", { view: "payments" }) + "#ask-t"}>לאימות<span className="sr-only"> התשלומים</span></Link></p>}
        {charges.unknown.length > 0 && <p className="meta">חסר סכום ל־{charges.unknown.length === 1 ? "תקופה אחת" : `${charges.unknown.length} תקופות`}. <Link className="tap" href={href("", { view: "payments" }) + "#unk-t"}>לקביעת סכום</Link></p>}
      </section>
    </div>
    <div className="rp-two rp-two--even">
      <section className="panel rp-p" aria-labelledby="ct-t"><div className="rp-t"><h2 id="ct-t">כדאי לפנות אליהם</h2>{contacts.length > 4 && more("contact", `כל ה־${contacts.length}`)}</div>
        {/* Stays when the last one is put off, so that it can be taken back. */}
        <UndoProvider>{contacts.length ? <ContactList people={contacts.slice(0, 4)} today={today} /> : <p className="muted">אין כרגע מי שמחכה לפנייה.</p>}</UndoProvider>
        {contacts.length > 0 && contacts.length <= 4 && <p>{more("contact", "למה הם מופיעים כאן?")}</p>}
      </section>
      <div className="stack rp-side">
        <section className="panel rp-p" aria-labelledby="mv-t"><div className="rp-t"><h2 id="mv-t">מתאמנים</h2></div>
          <ul className="rp-rows">{([["joined", "הצטרפו בתקופה"], ["ending", "מסתיימים בשבועיים הקרובים"], ["left", "סיימו בתקופה"]] as const).map(([k, label]) =>
            <li key={k}><Link href={href(k)} scroll={false} prefetch={false} data-drill={k}><span className="rp-n num">{data.people[k].count}</span><span><b>{label}</b><span>{names(data.people[k])}</span></span><Icon name="arrow" size={18} /></Link></li>)}</ul>
        </section>
        <section className="panel rp-p" aria-labelledby="at-t"><div className="rp-t"><h2 id="at-t">התמדה באימונים</h2>{data.attendance.length > 0 && more("attendance")}</div>
          {data.attendance.length ? <ul className="rp-meters">{data.attendance.map((a) => <Meter key={a.relationship_id} a={a} />)}</ul> : <p className="muted">לא היו אימונים בתקופה הזאת.</p>}
        </section>
      </div>
    </div>
    <p>{more("more", "עוד מספרים על התקופה")}</p>
  </>;
}
