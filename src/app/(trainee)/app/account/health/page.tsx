import {Collection} from "@/components/collection/field";
import Link from "next/link";
import { requireTrainee } from "@/lib/session";
import { activeHealth } from "@/lib/onboarding";
import { HealthForm } from "@/components/health/health-form";

export const metadata = { title: "הצהרת בריאות" };

export default async function HealthRenewal() {
  const s = await requireTrainee();
  const content = await activeHealth();
  return (
    <div className="stack" style={{ gap: 20, maxWidth: 760, marginInline: "auto", width: "100%" }}>
      <header className="page-head"><div><p className="meta"><Link href="/app/account">חשבון</Link></p><h1>הצהרת בריאות</h1><p>ההצהרה נשמרת באופן פרטי ואינה מוצגת למאמנת.</p></div></header>
      <section className="panel">{content ? <Collection point="health"><HealthForm content={content} defaultName={s.displayName ?? ""} /></Collection> : <p className="banner banner--info">אין כרגע נוסח הצהרה מאושר.</p>}</section>
    </div>
  );
}
