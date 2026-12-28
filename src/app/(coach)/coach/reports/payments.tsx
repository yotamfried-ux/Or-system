import Link from "next/link";
import { requestDb } from "@/lib/db/server";
import { asUser } from "@/server/trainee";
import { UndoProvider } from "@/components/ui/undo-bar";
import { type ChargesPage } from "@/lib/charges";
import { periodText, type MoneyRow, type Period, type Sums } from "@/lib/business-report";
import { formatShortDate } from "@/lib/dates";
import { METHOD_LABELS } from "@/lib/payment-methods";
import { money } from "@/lib/price";
import { ChargeList } from "./charge-list";
import { LedgerEntryActions, PaymentFold, RecordPaymentForm, type ClientOption } from "./finance-panel";

export const PAGE = 50;
/** A sum in shekels, and what came in another currency beside it. */
export const sums = (values: Record<string, number>) => Object.entries(values).filter(([c, n]) => n || c === "ILS").sort(([a], [b]) => a === "ILS" ? -1 : b === "ILS" ? 1 : a.localeCompare(b)).map(([c, n]) => money(n, c)).join(" ועוד ") || money(0);

export const totalOwed = (items: ChargesPage["open"]) => items.reduce<Record<string, number>>((all, c) => ({ ...all, [c.currency ?? "ILS"]: (all[c.currency ?? "ILS"] ?? 0) + (c.remaining_minor ?? 0) }), {});

/** What waits for the coach: due now, due soon, without a sum, and what trainees paid ahead. The same on the reports page and on one trainee's card. */
export function Charges({ page, confirmed, named = true, level: H = "h2" }: { page: ChargesPage; confirmed: boolean; named?: boolean; level?: "h2" | "h3" }) {
  const shared = { today: page.today, confirmed, named };
  return <>
    {page.asked.length > 0 && <section aria-labelledby="ask-t" className="ch-part"><div className="rp-t"><H id="ask-t">לאימות</H></div>
      <p className="meta">הסכומים חושבו לפי מחיר המסלול ותאריכי המסגרת. הם לא נספרים בשום מקום עד שמאשרים אם שולמו. ״התקבל״ רושם את התשלום ביום שבו התקופה התחילה, וב״שינוי״ אפשר לתקן סכום ותאריך.</p><ChargeList items={page.asked} {...shared} /></section>}
    <section aria-labelledby="open-t" className="ch-part">
      <div className="rp-t"><H id="open-t">{named ? "מי צריך לשלם" : "פתוח לתשלום"}</H>{page.open.length > (named ? 0 : 1) && <b className="num"><bdi>{sums(totalOwed(page.open))}</bdi></b>}</div>
      {page.open.length ? <ChargeList items={page.open} {...shared} /> : <p className="muted">{named ? page.asked.length || page.unknown.length ? "אין חובות שאומתו." : "אין תשלומים פתוחים." : page.asked.length || page.unknown.length ? "אין חוב שאומת." : "אין תשלום פתוח."}</p>}
    </section>
    {page.unknown.length > 0 && <section aria-labelledby="unk-t" className="ch-part"><div className="rp-t"><H id="unk-t">חסר סכום</H></div>
      <p className="meta">עד שנקבע סכום, התקופות האלה לא נספרות בחובות.</p><ChargeList items={page.unknown} {...shared} /></section>}
    {page.soon.length > 0 && <section aria-labelledby="soon-t" className="ch-part"><div className="rp-t"><H id="soon-t">{named ? "בשבועיים הקרובים" : "תשלומים הבאים"}</H></div><ChargeList items={page.soon} {...shared} /></section>}
    {page.credit.length > 0 && <section aria-labelledby="cred-t" className="ch-part"><div className="rp-t"><H id="cred-t">שולם יותר מהמצופה</H></div>
      <ul className="ch-list">{page.credit.map((c) => <li key={c.membership_id} className="ch-row"><div className="ch-row__who"><b>{named ? <Link href={`/coach/clients/${c.relationship_id}?tab=membership`}><bdi>{c.name}</bdi></Link> : "זכות"}</b><span>יקוזז מהתקופה הבאה של אותה מסגרת, אם תהיה</span></div><b className="ch-row__sum num"><bdi>{money(c.credit_minor, c.currency)}</bdi></b></li>)}</ul></section>}
  </>;
}

export async function PaymentsView({ owner, confirmed, period, today, page, href }: { owner: string; confirmed: boolean; period: Period; today: string; page: number; href: (page: number) => string }) {
  const db = await requestDb();
  const [{ charges, entries }, clients] = await Promise.all([
    asUser(async (c) => (await c.query<{ charges: ChargesPage; entries: { total: number; sum: Sums; rows: MoneyRow[] } }>(
      "select or_private.charges_page() charges, or_private.report_list('income',$1,$2,$3) entries", [period.from, period.to, page])).rows[0]),
    db.rpc("owner_customers_v1", { p_filters: {}, p_sort: "name", p_offset: 0, p_limit: 25 }),
  ]);
  const options = ((clients.data ?? null) as { rows?: { relationship_id: string; name: string | null; membership_id: string | null; plan_title: string | null }[] } | null)?.rows ?? [];
  const last = Math.max(1, Math.ceil(entries.total / PAGE));
  return (
    <UndoProvider>
      <div className="rp-pay">
        <div className="panel rp-p"><Charges page={charges} confirmed={confirmed} /></div>
        <section className="panel rp-p" aria-labelledby="pays-t">
          <div className="rp-t"><h2 id="pays-t">התקבלו בתקופה</h2><b className="num"><bdi>{sums(Object.fromEntries(Object.entries(entries.sum).map(([c, x]) => [c, x.net])))}</bdi></b></div>
          <p className="meta">{periodText(period)}</p>
          <PaymentFold owner={owner} title="רישום תשלום שלא מופיע ברשימה">
            <RecordPaymentForm owner={owner} confirmed={confirmed} defaultDate={today} clients={options.map((r): ClientOption => ({ relationship_id: r.relationship_id, name: r.name || "מתאמנת", membership_id: r.membership_id, plan_title: r.plan_title }))} />
          </PaymentFold>
          {entries.total === 0 ? <p className="muted">לא נרשמו תשלומים בתקופה הזאת.</p> : <ul className="rp-money">{entries.rows.map((e) => <MoneyLine key={e.id} e={e}>
            <LedgerEntryActions owner={owner} confirmed={confirmed} kind={e.kind} id={e.id} relationshipId={e.relationship_id} defaultDate={today} maxRefundMajor={e.kind === "payment" ? (e.amount_minor - e.refunded_minor) / 100 : undefined} />
          </MoneyLine>)}</ul>}
          {last > 1 && <nav className="row" aria-label="עמודי תשלומים">{page > 1 && <Link href={href(page - 1)}>הקודם</Link>}<span>עמוד {page} מתוך {last}</span>{page < last && <Link href={href(page + 1)}>הבא</Link>}</nav>}
        </section>
      </div>
    </UndoProvider>
  );
}

export function MoneyLine({ e, children }: { e: MoneyRow; children?: React.ReactNode }) {
  const back = e.kind === "refund";
  return <li><span className="num rp-money__d">{formatShortDate(e.on_date)}</span>
    <span className="rp-money__m"><Link href={`/coach/clients/${e.relationship_id}?tab=membership`}><bdi>{e.name}</bdi></Link>
      <span>{back ? "החזר" : METHOD_LABELS[e.method] ?? e.method}{!back && e.refunded_minor > 0 && ` · הוחזרו ${money(e.refunded_minor, e.currency)}`}{!back && !e.linked && " · בלי שיוך למסגרת"}</span>
      {(e.note || e.reference) && <span className="meta">{[e.reference && `אסמכתה ${e.reference}`, e.note].filter(Boolean).join(" · ")}</span>}</span>
    <b className="num rp-money__v"><bdi>{back ? `${money(-e.amount_minor, e.currency)} הוחזרו` : money(e.amount_minor, e.currency)}</bdi></b>
    {children && <div className="rp-money__a">{children}</div>}</li>;
}
