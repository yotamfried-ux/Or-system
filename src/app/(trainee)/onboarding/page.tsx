import {pendingNotice} from "@/server/collection";
import { localDate } from "@/lib/dates";
import { redirect } from "next/navigation";
import { requireTrainee, serviceAccess } from "@/lib/session";
import { Icon } from "@/components/ui/icons";
import { requestDb } from "@/lib/db/server";
import { must } from "@/lib/db/must";
import { activeHealth, activeTerms, missingDocuments } from "@/lib/onboarding";
import { Wordmark } from "@/components/ui/brand";
import { Wizard } from "./wizard";
import "./onboarding.css";

export const metadata = { title: "הצטרפות" };

export default async function Onboarding({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const s = await requireTrainee();
  const { welcome } = await searchParams;
  if (!s.relationshipId) return <div className="ob"><div className="panel empty"><h3>החשבון עוד לא מחובר לאור</h3><p>צריך לפתוח את קישור ההזמנה שהתקבל מאור.</p></div></div>;
  const storeDb = await requestDb();
  const ob = must(await storeDb.from("onboarding").select("*").eq("relationship_id", s.relationshipId).maybeSingle(), true) as Record<string, unknown> | null;
  // Someone who already joined returns here only to sign documents that were published later.
  const due = ob?.completed_at ? await missingDocuments(s.relationshipId) : null;
  if (due && !due.health && !due.terms) redirect("/app");
  const [mem, health, decl, consents, status] = await Promise.all([
    storeDb.from("memberships").select("tier").eq("relationship_id", s.relationshipId).eq("status", "active").maybeSingle(),
    activeHealth(),
    storeDb.from("health_declarations").select("id, content_version_id, expires_on, clearance_required").eq("relationship_id", s.relationshipId).order("signed_at", { ascending: false }).order("id", { ascending:false }).limit(1),
    storeDb.from("consents").select("content_version_id").eq("relationship_id", s.relationshipId),
    storeDb.rpc("health_status_v1",{p_relationship_id:s.relationshipId}),
  ]);
  const assignedTier = (mem.data?.tier as string | undefined) ?? null;
  const termsByTier = Object.fromEntries(await Promise.all(["basic", "premium", "personal", "group"].map(async (t) => [t, await activeTerms(t)] as const)));
  const today = localDate(new Date());
  const d = decl.data?.[0];
  const hs=status.data as {state?:string;declaration_id?:string}|null;
  const clearanceState=d?.clearance_required?(hs?.declaration_id===d.id?hs.state??"clearance_required":"clearance_required"):null;
  const healthDone = due ? !due.health : !!(d && health && d.content_version_id === health.id && d.expires_on > today);
  const tier = assignedTier ?? (ob?.tier as string | undefined) ?? null;
  const termsDone = due ? !due.terms : !!(tier && termsByTier[tier] && (consents.data ?? []).some((c) => c.content_version_id === termsByTier[tier]!.id));
  const { data: u } = await storeDb.auth.getUser();
  const access = await serviceAccess();
  const selfRegistered = access?.origin === "self_registration" && !access.entitled;
  const initial = { ...ob, full_name: ob?.full_name ?? s.displayName ?? "", email: ob?.email ?? u.user?.email ?? "", equipment_text: ((ob?.equipment as string[] | undefined) ?? []).join(", ") };
  return (
    <div className="ob">
      <Wordmark size={30} />
      {welcome && <p className="banner banner--ok ob-welcome" role="status"><Icon name="check" size={18} />כתובת האימייל אושרה והחשבון נפתח. נשאר רק להכיר.</p>}
      <header><h1 className="display ob-title">{due ? "נשאר רק לחתום" : "נעים להכיר"}</h1><p className="muted">{due
        ? "הצהרת הבריאות והתקנון הם תנאי להמשך הליווי. ממלאים, חותמים וממשיכים מיד לאימונים."
        : selfRegistered
        ? "שלושה שלבים קצרים. אחר כך אור עוברת על הפרטים וחוזרת אלייך לגבי המסלול המתאים. אפשר לשמור טיוטה ולחזור להמשך."
        : "שלושה שלבים קצרים, ואז אור בונה לך תוכנית אישית. אפשר לשמור טיוטה ולחזור להמשך."}</p></header>
      <Wizard signOnly={!!due} onboardingNotice={await pendingNotice("onboarding")} healthNotice={await pendingNotice("health")} initial={initial} revision={Number(ob?.revision ?? 0)} assignedTier={assignedTier} health={health} healthDone={healthDone} clearanceState={clearanceState} termsByTier={termsByTier} termsDone={termsDone} />
    </div>
  );
}
