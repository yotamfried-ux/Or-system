import Link from "next/link";
import type { ReactNode } from "react";
import { asUser } from "@/server/trainee";
import { UndoProvider } from "@/components/ui/undo-bar";
import { monthEnd, monthName, periodText, type AttendanceRow, type DebtRow, type MoneyRow, type Period, type PersonRow, type Range, type Sums } from "@/lib/business-report";
import { contactsNow, HOW_CONTACT, type ContactFacts } from "@/lib/contact-rules";
import { tierLabel } from "@/lib/clients";
import { addDaysIso, formatShortDate } from "@/lib/dates";
import { money } from "@/lib/price";
import { ContactList } from "./contact-list";
import { DrillDialog } from "./drill-dialog";
import { Meter, net, type Link2 } from "./overview";
import { MoneyLine, PAGE, sums } from "./payments";

const KINDS = ["income", "month", "debt", "active", "joined", "left", "ending", "attendance", "contact", "more"] as const;
export type Drill = typeof KINDS[number];
export const isDrill = (v?: string): v is Drill => KINDS.includes(v as Drill);
const TIERS = ["basic", "premium", "personal", "group"];

const How = ({ children }: { children: ReactNode }) => <p className="rp-how"><b>איך זה נספר: </b>{children}</p>;
const list = async <T,>(kind: string, r: Range, page: number) => asUser(async (c) => (await c.query<{ v: { total: number; rows: T[]; sum?: Sums; plans?: { plan: string | null; currency: string; linked: boolean; net: number }[] } }>(
  "select or_private.report_list($1,$2,$3,$4) v", [kind, r.from, r.to, page])).rows[0].v);

/** The rows behind one figure and one sentence on how they are counted. */
export async function DrillView({ show, period, today, month, page, tier, href }: { show: Drill; period: Period; today: string; month?: string; page: number; tier?: string; href: Link2 }) {
  const box = (title: ReactNode, sub: string, body: ReactNode, total = 0, extra: Record<string, string> = {}) => {
    const last = Math.ceil(total / PAGE);
    return <DrillDialog key={show + (month ?? "")} from={show === "month" ? month! : show} close={href("")} title={title} sub={sub}>{body}
      {last > 1 && <nav className="row" aria-label="עמודים">{page > 1 && <Link scroll={false} href={href(show, { ...extra, page: String(page - 1) })}>הקודם</Link>}<span>עמוד {page} מתוך {last}</span>{page < last && <Link scroll={false} href={href(show, { ...extra, page: String(page + 1) })}>הבא</Link>}</nav>}
    </DrillDialog>;
  };
  const text = periodText(period), nobody = <p className="muted">אין מתאמנים ברשימה הזאת.</p>;

  if (show === "income" || show === "month") {
    const inMonth = show === "month" && month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month <= today.slice(0, 7);
    const range = inMonth ? { from: month + "-01", to: monthEnd(month) > today ? today : monthEnd(month) } : period;
    const d = await list<MoneyRow>("income", range, page), back = Object.fromEntries(Object.entries(d.sum!).filter(([, x]) => x.back).map(([c, x]) => [c, x.back]));
    return box(<>{inMonth ? monthName(month) : "הכנסות"}: <bdi className="num">{sums(net(d.sum!))}</bdi></>, periodText(range), <>
      <How>תשלומים שרשמת, פחות החזרים{Object.keys(back).length > 0 && <> ({sums(back)})</>}. כל תשלום והחזר נספר ביום שבו הכסף עבר. רישום שבוטל לא נספר. בלי הוצאות ובלי רווח.</How>
      {d.plans!.length > 1 && <section><h3>לפי מסלול</h3><table><tbody>{d.plans!.map((p) => <tr key={`${p.plan}${p.currency}${p.linked}`}><th scope="row">{p.plan ?? (p.linked ? "מסגרת בלי מסלול מהמחירון" : "בלי שיוך למסגרת")}</th><td className="num"><bdi>{money(p.net, p.currency)}</bdi></td></tr>)}</tbody></table></section>}
      <section><div className="rp-t"><h3>התשלומים</h3><Link className="rp-link" href={href("", { view: "payments", period: "custom", from: range.from, to: range.to }) + "#pays-t"}>החזר או תיקון</Link></div>
        {d.rows.length ? <ul className="rp-money">{d.rows.map((e) => <MoneyLine key={e.id} e={e} />)}</ul> : <p className="muted">לא נרשמו תשלומים בתקופה הזאת.</p>}</section>
    </>, d.total, inMonth ? { month } : {});
  }
  if (show === "debt") {
    const d = await list<DebtRow>("debt", period, page);
    return box("חובות פתוחים", "נכון להיום", <>
      <How>המחיר שסוכם לכל תקופה שמועד התשלום שלה הגיע, פחות מה ששולם ועוד החזרים. תקופה שחסר בה סכום, או שלא ידוע אם שולמה, לא נספרת. היא מופיעה בתשלומים.</How>
      {d.rows.length ? <ul className="rp-rows">{d.rows.map((r) => <li key={r.relationship_id + r.currency}><Link href={`/coach/clients/${r.relationship_id}?tab=membership#cpay-t`}><span><b><bdi>{r.name}</bdi></b><span>מ־{formatShortDate(r.since)}{r.charges > 1 && ` · ${r.charges} תקופות`}</span></span><b className="num"><bdi>{money(r.owed_minor, r.currency)}</bdi></b></Link></li>)}</ul> : <p className="muted">אין חובות פתוחים.</p>}
      <p><Link className="btn btn--quiet" href={href("", { view: "payments" })}>לרישום תשלומים</Link></p>
    </>, d.total);
  }
  if (show === "active" || show === "joined" || show === "left" || show === "ending") {
    const d = await list<PersonRow>(show, period, page);
    const [title, sub, how] = {
      active: [`מתאמנים פעילים: ${d.total}`, `נכון ל־${formatShortDate(period.to)}`, "מי שהייתה להם מסגרת בתוקף ביום הזה, כולל מסגרת מוקפאת. מי שהליווי שלהם נסגר לא נספרים."],
      joined: [`הצטרפו בתקופה: ${d.total}`, text, "מי שהמסגרת הראשונה שלהם התחילה בתקופה הזאת."],
      left: [`סיימו בתקופה: ${d.total}`, text, "מי שהמסגרת שלהם הסתיימה או שהליווי נסגר בתקופה הזאת, ולא נפתחה מסגרת חדשה."],
      ending: [`מסתיימים בקרוב: ${d.total}`, `עד ${formatShortDate(addDaysIso(today, 14))}`, "מי שהמסגרת האחרונה שלהם מסתיימת בתוך 14 יום מהיום."],
    }[show];
    return box(title, sub, <><How>{how}</How>
      {d.rows.length ? <ul className="rp-rows">{d.rows.map((p) => <li key={p.relationship_id}><Link href={`/coach/clients/${p.relationship_id}?tab=membership`}><span><b><bdi>{p.name}</bdi></b><span>{p.plan ?? tierLabel[p.tier] ?? p.tier} · {show === "left" || show === "ending" ? `עד ${formatShortDate(p.until)}` : `מ־${formatShortDate(p.starts_on)}`}</span></span></Link></li>)}</ul> : nobody}</>, d.total);
  }
  if (show === "attendance") {
    const d = await list<AttendanceRow>("attendance", period, page);
    return box("התמדה באימונים", text, <><How>כמה אימונים בוצעו מתוך אלה שהמועד שלהם עבר. אימון חלקי נספר כבוצע. אימון שהתחיל ולא הסתיים נספר כלא בוצע, ואימון שבוטל לא נספר.</How>
      {d.rows.length ? <ul className="rp-meters">{d.rows.map((a) => <Meter key={a.relationship_id} a={a} wide />)}</ul> : <p className="muted">לא היו אימונים בתקופה הזאת.</p>}</>, d.total);
  }
  if (show === "contact") {
    const contacts = contactsNow(await asUser(async (c) => (await c.query<{ v: ContactFacts }>("select or_private.contact_facts() v")).rows[0].v));
    return box("כדאי לפנות אליהם", contacts.length ? "הדחוף ביותר ראשון" : "", <><How>{HOW_CONTACT}</How>
      <UndoProvider>{contacts.length ? <ContactList people={contacts} today={today} /> : <p className="muted">אין כרגע מי שמחכה לפנייה.</p>}</UndoProvider></>);
  }

  const only = tier && TIERS.includes(tier) ? tier : null;
  type Now = { customers: { returning: number }; packages: { sold: number; renewed: number }; sessions: { completed: number; partial: number; not_attended: number; upcoming: number }; checkins: { due: number; submitted: number; overdue: number } };
  type Fin = { by_currency: Record<string, { refunded_minor: number; contracted_minor: number; outstanding_active_minor: number; outstanding_ended_minor: number; customer_credit_minor: number }>;
    unknown: { memberships_without_price: number; payments_not_linked_to_membership: number; balances_unknown_renewal_price: number; balances_unknown_payment: number; balances_unknown_tier_change: number } };
  const { now, fin } = await asUser(async (c) => (await c.query<{ now: { current: Now }; fin: Fin }>(
    "select public.business_report_v1($1,$2,$3,false) now, or_private.financial_page($1,$2,$3,'{}',true) fin", [period.from, period.to, only])).rows[0]);
  const n = now.current, cash = (k: keyof Fin["by_currency"][string]) => sums(Object.fromEntries(Object.entries(fin.by_currency).map(([c, x]) => [c, x[k]])));
  const groups: [string, [string, ReactNode][]][] = [
    ["כסף", [["מחיר המסגרות שהתחילו בתקופה", cash("contracted_minor")], ["החזרים", cash("refunded_minor")], ["חובות של מסגרות פעילות", cash("outstanding_active_minor")], ["חובות של מסגרות שהסתיימו", cash("outstanding_ended_minor")], ["זכות של מתאמנים ששילמו יותר", cash("customer_credit_minor")]]],
    ["מסגרות", [["נפתחו", n.packages.sold], ["חודשו", n.packages.renewed], ["מתאמנים שחזרו אחרי הפסקה", n.customers.returning]]],
    ["אימונים", [["בוצעו במלואם", n.sessions.completed], ["בוצעו חלקית", n.sessions.partial], ["עברו בלי שנרשם אימון", n.sessions.not_attended], ["עוד לפנינו בתקופה", n.sessions.upcoming]]],
    ["שאלוני מעקב", [["נשלחו", n.checkins.due], ["מולאו", n.checkins.submitted], ["לא מולאו בזמן", n.checkins.overdue]]],
    ["מידע חסר", [["מסגרות בלי מחיר", fin.unknown.memberships_without_price], ["תשלומים בלי שיוך למסגרת", fin.unknown.payments_not_linked_to_membership], ["מסגרות שלא ידוע אם שולמו", fin.unknown.balances_unknown_payment], ["חידושים בלי מחיר", fin.unknown.balances_unknown_renewal_price], ["מסלולים שהוחלפו באמצע", fin.unknown.balances_unknown_tier_change]]],
  ];
  return box("עוד מספרים", text, <>
    <nav className="rp-seg rp-seg--wrap" aria-label="מסלול">{[["", "הכול"], ...TIERS.map((t) => [t, tierLabel[t]])].map(([t, label]) => <Link key={t} scroll={false} href={href("more", t ? { tier: t } : {})} aria-current={(only ?? "") === t ? "true" : undefined}>{label}</Link>)}</nav>
    {groups.map(([title, rows]) => <section key={title}><h3>{title}</h3><table><tbody>{rows.map(([label, v]) => <tr key={label}><th scope="row">{label}</th><td className="num"><bdi>{v}</bdi></td></tr>)}</tbody></table></section>)}
  </>);
}
