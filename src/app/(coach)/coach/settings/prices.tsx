import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { asUser } from "@/server/trainee";
import { localDate } from "@/lib/dates";
import { tierLabel } from "@/lib/clients";
import { priceLine, type PriceRow } from "@/lib/price";
import { Fold } from "@/components/ui/fold";
import { Bidi } from "@/components/ui/bidi";
import { PriceForm, ScheduledPrice } from "./price-form";
import "./prices.css";

const read = async (db: Pick<PoolClient, "query">) => (await db.query<{ rows: PriceRow[] }>("select or_private.price_list() as rows")).rows[0].rows;
const offered = (row: PriceRow) => !!row.now?.available;

/** What the line in the settings list says about prices today. */
export async function pricesNow(db: Pick<PoolClient, "query">) {
  const rows = await read(db), open = rows.filter(offered).length, waiting = rows.filter((x) => x.next).length;
  if (!rows.length) return "עוד אין מסלולים";
  return `${open === 0 ? "אין מסלול מוצע" : open === 1 ? "מסלול אחד מוצע" : `${open} מסלולים מוצעים`}${waiting ? ` · ${waiting === 1 ? "שינוי אחד ממתין" : `${waiting} שינויים ממתינים`}` : ""}`;
}

export async function PricesSection() {
  const today = localDate(new Date());
  const rows = await asUser(read).catch(() => null);
  if (!rows) return <p className="banner banner--urgent" role="alert">המחירון לא נטען. מרעננים את העמוד כדי לנסות שוב.</p>;
  return (
    <section id="catalog" className="stack" aria-label="מסלולים ומחירים">
      {rows.length === 0 && <p className="panel muted">עוד אין מסלולים. מוסיפים את הראשון כאן למטה.</p>}
      {rows.map((row) => {
        const shown = row.now ?? row.last;
        return (
          <Fold key={row.plan_id} className="panel price-row" title={<h2 className="fold__t"><Bidi text={shown?.title ?? tierLabel[row.tier]} /></h2>}
            value={<>{shown && row.now ? priceLine(shown) : row.next ? "עוד לא התחיל" : "לא פורסם"}{row.now && !row.now.available && <> · <b>לא מוצע</b></>}{row.next && <> · <b>יש שינוי ממתין</b></>}</>}>
            {row.next && <ScheduledPrice next={row.next} />}
            {row.next && <p className="meta">שמירה כאן מחליפה את השינוי שממתין.</p>}
            <PriceForm row={row} plan={row.plan_id} today={today} />
          </Fold>
        );
      })}
      <Fold title={<h2 className="fold__t">הוספת מסלול</h2>}><PriceForm key={rows.length} row={null} plan={randomUUID()} today={today} /></Fold>
    </section>
  );
}
