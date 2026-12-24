import { METHOD_LABELS } from "@/lib/payment-methods";
import "./reports.css";
import { asUser } from "@/server/trainee";
import Link from "next/link";
import { requireCoach } from "@/lib/session";
import { requestDb } from "@/lib/db/server";
import { addDaysIso, formatShortDate, localDate } from "@/lib/dates";
import { tierLabel } from "@/lib/clients";
import { ExportPanel } from "./export-panel";
import { LedgerEntryActions, RecordPaymentForm, type ClientOption } from "./finance-panel";

export const metadata = { title: "דוחות העסק" };

type PeriodSummary = {
  period: { from: string; to: string };
  customers: { new: number; active: number; returning: number };
  packages: { sold: number; active: number; expiring: number; ended: number; renewed: number; churned: number };
  sessions: { scheduled: number; completed: number; partial: number; not_attended: number; cancelled: number; upcoming: number };
  checkins: { due: number; submitted: number; overdue: number };
};
type Report = { current: PeriodSummary; previous: PeriodSummary | null };

type CurrencyBucket = {
  received_gross_minor: number;
  refunded_minor: number;
  net_received_minor: number;
  contracted_minor: number;
  outstanding_active_minor: number;
  outstanding_ended_minor: number;
  customer_credit_minor: number;
};

const sections = ["payments","refunds","outstanding","by_plan"] as const;
type Section = typeof sections[number];
type FinancialReport = {
  counts: Record<Section,number>;
  generated_at: string;
  period: { from: string; to: string; time_zone: string };
  basis: string;
  by_currency: Record<string, CurrencyBucket>;
  unknown: {
    memberships_without_price: number;
    payments_not_linked_to_membership: number;
    balances_unknown_renewal_price: number;
    balances_unknown_tier_change: number;
  };
  by_plan: { plan_code: string; currency: string; received_gross_minor: number; refunded_minor: number; net_received_minor: number }[];
  payments: { customer_name: string; id: string; relationship_id: string; membership_id: string | null; received_on: string; amount_minor: number; currency: string; method: string; external_reference: string | null }[];
  refunds: { id: string; payment_id: string; refunded_on: string; amount_minor: number; currency: string }[];
  outstanding: { relationship_id: string; customer_name: string | null; membership_id: string; tier: string; membership_status: string; currency: string; contracted_minor: number; paid_minor: number; refunded_minor: number; outstanding_minor: number; credit_minor: number; balance_status: string }[];
};

const VALID_TIERS = new Set(["basic", "premium", "personal", "group"]);

const MEMBERSHIP_STATUS: Record<string, string> = { active: "פעיל", frozen: "מוקפא", pending: "טרם התחיל", ended: "הסתיים", expired: "הסתיים", cancelled: "בוטל", changed: "הוחלף" };
const BALANCE_STATUS: Record<string, string> = { unknown_renewal_price: "חסר מחיר חידוש", unknown_tier_change: "חסר מחיר אחרי מעבר מסלול" };
const fmtMoney = (minor: number | undefined | null, currency = "ILS") =>
  minor === undefined || minor === null
    ? "לא ידוע"
    : new Intl.NumberFormat("he-IL", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(minor / 100);

function deltaLabel(cur: number | undefined, prev: number | undefined, money = false, currency = "ILS"): string | undefined {
  if (cur === undefined || prev === undefined) return undefined;
  const d = cur - prev;
  if (d === 0) return "ללא שינוי מתקופה קודמת";
  const sign = d > 0 ? "+" : "";
  return money ? `${sign}${fmtMoney(d, currency)} מתקופה קודמת` : `${sign}${d} מתקופה קודמת`;
}

function prevRange(from: string, to: string) {
  const f = new Date(`${from}T00:00:00Z`).getTime();
  const t = new Date(`${to}T00:00:00Z`).getTime();
  const days = Math.max(1, Math.round((t - f) / 86400000) + 1);
  return { from: addDaysIso(from, -days), to: addDaysIso(from, -1) };
}

export default async function Reports({
  searchParams,
}: {
  searchParams: Promise<Partial<Record<Section,string>> & { from?: string; to?: string; tier?: string; compare?: string; custQuick?:string; custSort?:string; custQuery?: string; custTier?: string; custStatus?: string; custExpiring?: string }>;
}) {
  const s = await requireCoach();
  const sp = await searchParams;
  const today = localDate(new Date());
  const from = sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) ? sp.from : today.slice(0, 8) + "01";
  const to = sp.to && /^\d{4}-\d{2}-\d{2}$/.test(sp.to) ? sp.to : today;
  const tier = sp.tier && VALID_TIERS.has(sp.tier) ? sp.tier : "";
  const compare = sp.compare !== "0";
  const initialCustomerFilters = {
    quick:sp.custQuick,sort:sp.custSort,
    query: (sp.custQuery ?? "").trim() || undefined,
    tier: sp.custTier && VALID_TIERS.has(sp.custTier) ? sp.custTier : undefined,
    status: (sp.custStatus ?? "").trim() || undefined,
    expiring_within_days: sp.custExpiring && /^\d+$/.test(sp.custExpiring) ? Number(sp.custExpiring) : undefined,
  };

  const db = await requestDb();
  const validDate = (v:string) => Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10)===v;
  if (!validDate(from)||!validDate(to)||to<from||Date.parse(to)-Date.parse(from)>366*86400000)
    return <p role="alert">טווח התאריכים אינו תקין. <Link href="/coach/reports">איפוס</Link></p>;
  const prev = prevRange(from, to);
  const pages = Object.fromEntries(sections.map(k=>[k,Math.max(1,Math.min(1000000,Math.trunc(Number(sp[k]))||1))]));
  async function financial(start:string,end:string,summary=false) {
    try {
      const {rows}=await asUser(client=>client.query<{data:FinancialReport}>(
        "select or_private.financial_page($1,$2,$3,$4,$5) data",[start,end,tier||null,pages,summary]));
      return {data:rows[0].data,error:false};
    } catch { return {data:null,error:true}; }
  }

  const [bizRes, finRes, prevFinRes, custRes] = s.caps.owner
    ? await Promise.all([
        db.rpc("business_report_v1", { p_from: from, p_to: to, p_tier: tier || undefined, p_compare: compare }),
        financial(from,to),
        compare ? financial(prev.from,prev.to,true) : Promise.resolve({ data: null, error: null }),
        db.rpc("owner_customers_v1", { p_filters: {}, p_sort: "name", p_offset: 0, p_limit: 25 }),
      ])
    : [null, null, null, null];

  const rep = (bizRes?.data ?? null) as Report | null;
  const c = rep?.current;
  const p = rep?.previous;
  const fin = (finRes?.data ?? null) as FinancialReport | null;
  const prevFin = (prevFinRes?.data ?? null) as FinancialReport | null;

  const custPayload = (custRes?.data ?? null) as { total?: number; rows?: { relationship_id: string; name: string | null; membership_id: string | null; plan_title: string | null }[] } | null;
  const clientOptions: ClientOption[] = (custPayload?.rows ?? []).map((row) => ({
    relationship_id: row.relationship_id,
    name: row.name || "מתאמנת",
    membership_id: row.membership_id,
    plan_title: row.plan_title,
  }));
  const currencies = Array.from(new Set([...Object.keys(fin?.by_currency??{}),...Object.keys(prevFin?.by_currency??{})]));
  if(!currencies.length) currencies.push("ILS");
  const pager = (key:Section,title:string,anchor:string) => {
    const page=pages[key], last=Math.max(1,Math.ceil((fin?.counts[key]??0)/25));
    if(last===1 && page===1) return null;
    const href=(target:number)=>{
      const params=new URLSearchParams({from,to,tier,compare:compare?"1":"0"});
      for(const k of sections) params.set(k,String(k===key?target:pages[k]));
      return "/coach/reports?"+params.toString()+"#"+anchor;
    };
    return <nav className="row" aria-label={title}>
      {page>1 && <Link href={href(Math.min(page-1,last))}>הקודם</Link>}
      {page<=last ? <span>עמוד {page} מתוך {last}</span> : <span role="alert">עמוד מחוץ לטווח</span>}
      {page<last && <Link href={href(page+1)}>הבא</Link>}
    </nav>;
  };

  const unknownTotal = fin
    ? fin.unknown.memberships_without_price +
      fin.unknown.payments_not_linked_to_membership +
      fin.unknown.balances_unknown_renewal_price +
      fin.unknown.balances_unknown_tier_change
    : 0;

  const maxPlanGross = Math.max(1, ...(fin?.by_plan ?? []).map((x) => Math.abs(x.received_gross_minor)));

  const tile = (label: string, v: string | number | undefined, sub?: string) => (
    <div className="tile">
      <span>{label}</span>
      <b className="num">{v ?? "—"}</b>
      {sub && <small className="meta">{sub}</small>}
    </div>
  );

  return (
    <div className="stack report-page" style={{ gap: 20 }}>
      <header className="page-head">
        <div>
          <h1>דוחות העסק וניהול כספי</h1>
          <p>נתונים מהשרת לתקופה שנבחרה. ההכנסות מבוססות על קבלות ותשלומים ידניים מאומתים בלבד — ללא חיוב אוטומטי, ללא הוצאות וללא חישוב רווח.</p>
        </div>
      </header>

      {!s.caps.owner ? (
        <p className="banner banner--info">הדוחות והניהול הכספי זמינים לבעלת העסק.</p>
      ) : (
        <>
          <form className="form-grid" action="/coach/reports" aria-label="סינון דוחות">
            <div className="field">
              <label htmlFor="r-from">מתאריך</label>
              <input id="r-from" name="from" type="date" className="input" defaultValue={from} />
            </div>
            <div className="field">
              <label htmlFor="r-to">עד תאריך</label>
              <input id="r-to" name="to" type="date" className="input" defaultValue={to} />
            </div>
            <div className="field">
              <label htmlFor="r-tier">מסלול</label>
              <select id="r-tier" name="tier" className="input" defaultValue={tier}>
                <option value="">כל המסלולים</option>
                <option value="basic">Basic</option>
                <option value="premium">Premium</option>
                <option value="personal">אישי</option>
                <option value="group">קבוצתי</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="r-cmp">השוואה לתקופה קודמת</label>
              <select id="r-cmp" name="compare" className="input" defaultValue={compare ? "1" : "0"}>
                <option value="1">כולל השוואה</option>
                <option value="0">ללא השוואה</option>
              </select>
            </div>
            <div className="row span-all"><button className="btn btn--primary">עדכון</button>
            <Link className="btn btn--ghost" href={`/coach/reports?from=${addDaysIso(today, -29)}&to=${today}&tier=${tier}&compare=${compare ? "1" : "0"}`}>30 יום</Link>
            <Link className="btn btn--ghost" href={`/coach/reports?from=${addDaysIso(today, -89)}&to=${today}&tier=${tier}&compare=${compare ? "1" : "0"}`}>90 יום</Link></div>
          </form>
          <nav className="rp-jump" aria-label="חלקי הדוח">
            {[...(fin ? [["#pay-add-t", "רישום תשלום"], ["#out-t", "יתרות פתוחות"], ["#pays-t", "תשלומים"]] : []), ["#export", "ייצוא"]].map(([to, label]) => <a key={to} href={to}>{label}</a>)}
          </nav>

          {(bizRes?.error || finRes?.error || prevFinRes?.error || custRes?.error) && (
            <p className="banner banner--urgent" role="alert">חלק מנתוני הדוח לא נטענו. בדקי את טווח התאריכים ונסי שוב.</p>
          )}

          {fin && (
            <>
              {currencies.map(primaryCurrency=>{
                const finCur=fin.by_currency[primaryCurrency], finPrev=prevFin?.by_currency[primaryCurrency];
                return <section key={primaryCurrency} aria-labelledby={"fin-"+primaryCurrency} className="stack" style={{ gap: 12 }}>
                <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap" }}>
                  <h2 id={"fin-"+primaryCurrency} className="rp-h">סיכום כספי ({primaryCurrency})</h2>
                  {compare && <span className="meta">תקופת השוואה: <bdi className="num">{formatShortDate(prev.from)}</bdi> עד <bdi className="num">{formatShortDate(prev.to)}</bdi></span>}
                </div>
                <div className="tiles">
                  {tile("תשלומים שהתקבלו", fmtMoney(finCur?.received_gross_minor ?? 0, primaryCurrency), compare ? deltaLabel(finCur?.received_gross_minor, finPrev?.received_gross_minor, true, primaryCurrency) : undefined)}
                  {tile("החזרים מאושרים", fmtMoney(finCur?.refunded_minor ?? 0, primaryCurrency), compare ? deltaLabel(finCur?.refunded_minor, finPrev?.refunded_minor, true, primaryCurrency) : undefined)}
                  {tile("נטו שהתקבל (לפני עלויות)", fmtMoney(finCur?.net_received_minor ?? 0, primaryCurrency), compare ? deltaLabel(finCur?.net_received_minor, finPrev?.net_received_minor, true, primaryCurrency) : undefined)}
                  {tile("סכום חוזים בתקופה", fmtMoney(finCur?.contracted_minor ?? 0, primaryCurrency), compare ? deltaLabel(finCur?.contracted_minor, finPrev?.contracted_minor, true, primaryCurrency) : undefined)}
                  {tile("יתרה לגבייה (פעילות)", fmtMoney(finCur?.outstanding_active_minor ?? 0, primaryCurrency), "הכנסה צפויה ממנויים פעילים")}
                  {tile("יתרה לגבייה (הסתיימו)", fmtMoney(finCur?.outstanding_ended_minor ?? 0, primaryCurrency))}
                  {tile("זכות מתאמנות", fmtMoney(finCur?.customer_credit_minor ?? 0, primaryCurrency))}
                </div>
              </section>;})}

              {unknownTotal > 0 && (
                <section className="banner banner--info stack" style={{ gap: 6 }} aria-label="נתונים חלקיים או לא ידועים">
                  <strong>שימי לב: קיימים {unknownTotal} פריטים עם מידע כספי לא ידוע (אינם מוצגים כ-0):</strong>
                  <ul className="meta" style={{ margin: 0, paddingInlineStart: 20 }}>
                    {fin.unknown.memberships_without_price > 0 && <li>מנויים ללא מחיר מוגדר: {fin.unknown.memberships_without_price}</li>}
                    {fin.unknown.payments_not_linked_to_membership > 0 && <li>תשלומים שאינם משויכים למנוי: {fin.unknown.payments_not_linked_to_membership}</li>}
                    {fin.unknown.balances_unknown_renewal_price > 0 && <li>יתרות עם מחיר חידוש לא ידוע: {fin.unknown.balances_unknown_renewal_price}</li>}
                    {fin.unknown.balances_unknown_tier_change > 0 && <li>יתרות לאחר שינוי מסלול לא ידוע: {fin.unknown.balances_unknown_tier_change}</li>}
                  </ul>
                </section>
              )}

              <section className="panel stack" style={{ gap: 12 }} aria-labelledby="plan-chart-t">
                <div className="panel-title"><h2 id="plan-chart-t">פירוט והשוואה לפי תוכנית</h2></div>
                {fin.counts.by_plan === 0 ? (
                  <p className="meta">אין תנועות כספיות משויכות לתוכניות בתקופה זו.</p>
                ) : (
                  <div className="stack" style={{ gap: 10 }}>
                    {fin.by_plan.map((row) => {
                      const pct = Math.max(4, Math.round((Math.abs(row.received_gross_minor) / maxPlanGross) * 100));
                      return (
                        <div key={`${row.plan_code}-${row.currency}`} className="stack" style={{ gap: 4 }}>
                          <div className="row" style={{ justifyContent: "space-between", fontSize: 14 }}>
                            <strong>{row.plan_code}</strong>
                            <span className="num">
                              התקבל: {fmtMoney(row.received_gross_minor, row.currency)} · הוחזר: {fmtMoney(row.refunded_minor, row.currency)} · נטו: {fmtMoney(row.net_received_minor, row.currency)}
                            </span>
                          </div>
                          <svg width="100%" height="10" role="img" aria-label={`${row.plan_code}: ${fmtMoney(row.net_received_minor, row.currency)}`}>
                            <rect x="0" y="0" width="100%" height="10" rx="5" fill="var(--surface-2, #eee)" />
                            <rect x="0" y="0" width={`${pct}%`} height="10" rx="5" fill="var(--brand, #1e3a5f)" />
                          </svg>
                        </div>
                      );
                    })}
                  </div>
                )}
                {pager("by_plan","תוכניות","plan-chart-t")}
              </section>

              <section className="panel stack" style={{ gap: 12 }} aria-labelledby="pay-add-t">
                <div className="panel-title"><h2 id="pay-add-t">רישום תשלום חיצוני ידני</h2></div>
                <RecordPaymentForm owner={s.userId} confirmed={s.caps.step_up} clients={clientOptions} defaultDate={today} />
              </section>

              <section className="panel stack" style={{ gap: 12 }} aria-labelledby="out-t">
                <div className="panel-title"><h2 id="out-t">יתרות פתוחות לפי מתאמנת ({fin.counts.outstanding})</h2></div>
                {fin.counts.outstanding === 0 ? (
                  <p className="meta">אין יתרות פתוחות לתשלום.</p>
                ) : (
                  <div tabIndex={0} role="region" aria-labelledby="out-t">
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                      <thead>
                        <tr style={{ textAlign: "right", borderBottom: "1px solid var(--line, #ddd)" }}>
                          <th scope="col">מתאמנת</th><th scope="col">מסלול</th><th scope="col">סטטוס מנוי</th><th scope="col">מחיר חוזה</th><th scope="col">שולם</th><th scope="col">יתרה פתוחה</th><th scope="col">מצב חישוב</th>
                        </tr>
                      </thead>
                      <tbody>
                        {fin.outstanding.map((b) => (
                          <tr key={b.membership_id} style={{ borderBottom: "1px solid var(--line, #eee)" }}>
                            <td>
                              <Link href={`/coach/clients/${b.relationship_id}`}>{b.customer_name || "מתאמנת"}</Link>
                            </td>
                            <td>{tierLabel[b.tier] ?? b.tier}</td>
                            <td>{MEMBERSHIP_STATUS[b.membership_status] ?? "לא ידוע"}</td>
                            <td className="num">{fmtMoney(b.contracted_minor, b.currency)}</td>
                            <td className="num">{fmtMoney(b.paid_minor - b.refunded_minor, b.currency)}</td>
                            <td className="num"><strong>{b.balance_status === "known" ? fmtMoney(b.outstanding_minor, b.currency) : "לא ידוע"}</strong></td>
                            <td>{b.balance_status === "known" ? "מאומת" : BALANCE_STATUS[b.balance_status] ?? "לא ידוע"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {pager("outstanding","יתרות","out-t")}
              </section>

              <section className="panel stack" style={{ gap: 12 }} aria-labelledby="pays-t">
                <div className="panel-title"><h2 id="pays-t">תשלומים שהתקבלו בתקופה ({fin.counts.payments})</h2></div>
                {fin.counts.payments === 0 ? (
                  <p className="meta">לא נרשמו תשלומים בתקופה זו.</p>
                ) : (
                  <div tabIndex={0} role="region" aria-labelledby="pays-t">
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                      <thead>
                        <tr style={{ textAlign: "right", borderBottom: "1px solid var(--line, #ddd)" }}>
                          <th scope="col">תאריך</th><th scope="col">מתאמנת</th><th scope="col">סכום</th><th scope="col">אמצעי</th><th scope="col">אסמכתא</th><th scope="col">פעולות ביקורת</th>
                        </tr>
                      </thead>
                      <tbody>
                        {fin.payments.map((pay) => (
                          <tr key={pay.id} style={{ borderBottom: "1px solid var(--line, #eee)" }}>
                            <td className="num">{formatShortDate(pay.received_on)}</td>
                            <td>
                              <Link href={`/coach/clients/${pay.relationship_id}`}>{pay.customer_name || "פרופיל מתאמנת"}</Link>
                            </td>
                            <td className="num">{fmtMoney(pay.amount_minor, pay.currency)}</td>
                            <td>{METHOD_LABELS[pay.method] ?? pay.method}</td>
                            <td className="num">{pay.external_reference ?? "לא נרשמה"}</td>
                            <td>
                              <LedgerEntryActions owner={s.userId}
                                kind="payment"
                                id={pay.id}
                                relationshipId={pay.relationship_id}
                                defaultDate={today}
                                maxRefundMajor={pay.amount_minor / 100}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {pager("payments","תשלומים","pays-t")}
              </section>

              <section className="panel stack" style={{ gap: 12 }} aria-labelledby="refs-t">
                <div className="panel-title"><h2 id="refs-t">החזרים בתקופה ({fin.counts.refunds})</h2></div>
                {fin.counts.refunds === 0 ? (
                  <p className="meta">לא נרשמו החזרים בתקופה זו.</p>
                ) : (
                  <div tabIndex={0} role="region" aria-labelledby="refs-t">
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                      <thead>
                        <tr style={{ textAlign: "right", borderBottom: "1px solid var(--line, #ddd)" }}>
                          <th scope="col">תאריך</th><th scope="col">סכום</th><th scope="col">מזהה תשלום</th><th scope="col">פעולות ביקורת</th>
                        </tr>
                      </thead>
                      <tbody>
                        {fin.refunds.map((rf) => (
                          <tr key={rf.id} style={{ borderBottom: "1px solid var(--line, #eee)" }}>
                            <td className="num">{formatShortDate(rf.refunded_on)}</td>
                            <td className="num">{fmtMoney(rf.amount_minor, rf.currency)}</td>
                            <td className="num">{rf.payment_id.slice(0, 8)}…</td>
                            <td><LedgerEntryActions owner={s.userId} kind="refund" id={rf.id} defaultDate={today} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {pager("refunds","החזרים","refs-t")}
              </section>
            </>
          )}

          {c && (
            <>
              <section aria-labelledby="cu-t">
                <h2 id="cu-t" className="rp-h">מתאמנות</h2>
                <div className="tiles">
                  {tile("פעילות", c.customers.active, compare ? deltaLabel(c.customers.active, p?.customers.active) : undefined)}
                  {tile("חדשות בתקופה", c.customers.new, compare ? deltaLabel(c.customers.new, p?.customers.new) : undefined)}
                  {tile("חוזרות", c.customers.returning, compare ? deltaLabel(c.customers.returning, p?.customers.returning) : undefined)}
                </div>
              </section>
              <section aria-labelledby="pk-t">
                <h2 id="pk-t" className="rp-h">מסגרות</h2>
                <div className="tiles">
                  {tile("נמכרו", c.packages.sold, compare ? deltaLabel(c.packages.sold, p?.packages.sold) : undefined)}
                  {tile("פעילות", c.packages.active, compare ? deltaLabel(c.packages.active, p?.packages.active) : undefined)}
                  {tile("מסתיימות בקרוב", c.packages.expiring)}
                  {tile("חודשו", c.packages.renewed, compare ? deltaLabel(c.packages.renewed, p?.packages.renewed) : undefined)}
                </div>
              </section>
              <section aria-labelledby="ss-t">
                <h2 id="ss-t" className="rp-h">אימונים</h2>
                <div className="tiles">
                  {tile("שובצו", c.sessions.scheduled, compare ? deltaLabel(c.sessions.scheduled, p?.sessions.scheduled) : undefined)}
                  {tile("בוצעו", c.sessions.completed, compare ? deltaLabel(c.sessions.completed, p?.sessions.completed) : undefined)}
                  {tile("חלקיים", c.sessions.partial)}
                  {tile("לא התקיימו", c.sessions.not_attended, "מועד שעבר בלי אימון רשום")}
                </div>
              </section>
              <section aria-labelledby="ck-t">
                <h2 id="ck-t" className="rp-h">שאלוני מעקב</h2>
                <div className="tiles">
                  {tile("נדרשו", c.checkins.due)}
                  {tile("מולאו", c.checkins.submitted, compare ? deltaLabel(c.checkins.submitted, p?.checkins.submitted) : undefined)}
                  {tile("באיחור", c.checkins.overdue)}
                </div>
              </section>
            </>
          )}

          <section className="panel" id="export" aria-labelledby="ex-t">
            <div className="panel-title"><h2 id="ex-t">ייצוא Excel מאובטח (מתאמנות וכספים)</h2></div>
            <ExportPanel from={from} to={to} tier={tier} customerFilters={initialCustomerFilters} key={JSON.stringify([from,to,tier,initialCustomerFilters])} />
          </section>
        </>
      )}
    </div>
  );
}
