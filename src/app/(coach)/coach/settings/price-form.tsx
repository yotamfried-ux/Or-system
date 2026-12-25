"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/coach/confirm-dialog";
import { KeepForm } from "@/components/keep-form";
import { formatShortDate } from "@/lib/dates";
import { priceLine, priceSet, reach, type PriceRow, type PriceVersion } from "@/lib/price";
import { savePrice, withdrawPrice } from "./price-actions";

const kinds = [["basic", "ליווי Basic"], ["premium", "ליווי Premium"], ["personal", "אימונים אישיים"], ["group", "אימונים קבוצתיים"]];

/** `row` is null for a new package. Saving publishes; the old price stays with whoever agreed to it. */
export function PriceForm({ row, plan, today }: { row: PriceRow | null; plan: string; today: string }) {
  return (
    <KeepForm action={savePrice} submit={row ? "שמירת השינוי" : "הוספת המסלול"}>
      {/* New values after a save come from the server; a refusal keeps what was typed. */}
      <Fields key={row?.seen ?? plan} row={row} plan={plan} today={today} />
    </KeepForm>
  );
}

function Fields({ row, plan, today }: { row: PriceRow | null; plan: string; today: string }) {
  const v: PriceVersion | null = row?.last ?? null;
  const [version] = useState(() => crypto.randomUUID());
  const [tier, setTier] = useState(row?.tier ?? "basic");
  const [from, setFrom] = useState(v && v.effective_from > today ? v.effective_from : today);
  const [offered, setOffered] = useState(v?.available ?? true);
  const packaged = tier === "personal" || tier === "group";
  return <>
    {/* The id is made in the browser, so a second press of the same form is the same change. */}
    <input type="hidden" name="version" value={version} suppressHydrationWarning />
    <input type="hidden" name="plan" value={plan} />
    <input type="hidden" name="seen" value={row?.seen ?? ""} />
    {row ? <input type="hidden" name="tier" value={tier} /> : <input type="hidden" name="new" value="1" />}
    <div className="price-grid">
      <label className="field price-wide"><span>שם המסלול</span><input className="input" name="title" required maxLength={120} defaultValue={v?.title ?? ""} /></label>
      {!row && <label className="field"><span>סוג הליווי</span><select className="select" name="tier" value={tier} onChange={(e) => setTier(e.target.value)}>
        {kinds.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>}
      <label className="field"><span>מחיר בשקלים</span><input className="input ltr" name="price" required inputMode="decimal" autoComplete="off" defaultValue={v && priceSet(v) ? String(v.price_minor / 100) : ""} /></label>
      <label className="field"><span>המחיר הוא</span><select className="select" name="basis" required defaultValue={v?.price_basis ?? ""}>
        {!v?.price_basis && <option value="">לבחור</option>}
        <option value="month">לחודש</option><option value="term">לכל התקופה</option></select></label>
      <label className="field"><span>אורך המסלול</span><select className="select" name="months" defaultValue={v?.contract_months ?? 3}><option value="3">3 חודשים</option><option value="6">6 חודשים</option></select></label>
      {packaged && <label className="field"><span>מספר מפגשים</span><input className="input ltr" name="sessions" inputMode="numeric" defaultValue={v?.session_count ?? ""} placeholder="בלי הגבלה" /></label>}
      <label className="field"><span>בתוקף מ־</span><input className="input" type="date" name="from" required min={today} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
      <label className="field price-wide"><span>מה כלול</span><textarea className="input" name="included" rows={4} defaultValue={(v?.entitlements.included ?? []).join("\n")} placeholder={"כל דבר בשורה משלו"} /></label>
    </div>
    <label className="price-check"><input type="checkbox" name="offered" checked={offered} onChange={(e) => setOffered(e.target.checked)} /> <span>המסלול מוצע למצטרפות חדשות</span></label>
    <p className="price-reach">{offered ? reach(row?.members ?? 0, from || today, today)
      : `${from <= today ? "מהיום" : `מ־${formatShortDate(from + "T12:00:00Z")}`} אי אפשר לפתוח את המסלול למישהי חדשה והוא יורד מהאתר. מסגרות שכבר נפתחו ממשיכות כרגיל.`}</p>
  </>;
}

export function ScheduledPrice({ next }: { next: PriceVersion }) {
  const router = useRouter();
  const from = formatShortDate(next.effective_from + "T12:00:00Z");
  return <div className="price-next">
    <p><b>שינוי שממתין</b><span>מ־<bdi className="num">{from}</bdi>: {next.available ? priceLine(next) : "המסלול לא יוצע יותר"}</span></p>
    <ConfirmDialog trigger="ביטול השינוי" className="btn btn--sm btn--quiet" title="לבטל את השינוי שממתין?" confirm="ביטול השינוי" busy="מבטלת…"
      run={() => withdrawPrice(next.id)} done={() => router.refresh()}>
      <p>המחיר של היום יישאר גם אחרי <bdi className="num">{from}</bdi>.</p>
    </ConfirmDialog>
  </div>;
}
