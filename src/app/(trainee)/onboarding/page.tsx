import { localDate } from "@/lib/dates";
import { redirect } from "next/navigation";
import { requireTrainee } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { must } from "@/lib/supabase/must";
import { activeHealth, activeTerms } from "@/lib/onboarding";
import { Wordmark } from "@/components/ui/brand";
import { Wizard } from "./wizard";
import "./onboarding.css";

export const metadata = { title: "הצטרפות" };

export default async function Onboarding() {
  const s = await requireTrainee();
  if (!s.relationshipId) return <main id="main" className="ob"><div className="panel empty"><h3>החשבון עוד לא מחובר לאור</h3><p>צריך לפתוח את קישור ההזמנה שהתקבל מאור.</p></div></main>;
  const supabase = await supabaseServer();
  const ob = must(await supabase.from("onboarding").select("*").eq("relationship_id", s.relationshipId).maybeSingle(), true) as Record<string, unknown> | null;
  if (ob?.completed_at) redirect("/app");
  const [mem, health, decl, consents] = await Promise.all([
    supabase.from("memberships").select("tier").eq("relationship_id", s.relationshipId).eq("status", "active").maybeSingle(),
    activeHealth(),
    supabase.from("health_declarations").select("content_version_id, expires_on").eq("relationship_id", s.relationshipId).order("signed_at", { ascending: false }).limit(1),
    supabase.from("consents").select("content_version_id").eq("relationship_id", s.relationshipId),
  ]);
  const assignedTier = (mem.data?.tier as string | undefined) ?? null;
  const termsByTier = Object.fromEntries(await Promise.all(["basic", "premium", "personal", "group"].map(async (t) => [t, await activeTerms(t)] as const)));
  const today = localDate(new Date());
  const d = decl.data?.[0];
  const healthDone = !!(d && health && d.content_version_id === health.id && d.expires_on > today);
  const tier = assignedTier ?? (ob?.tier as string | undefined) ?? null;
  const termsDone = !!(tier && termsByTier[tier] && (consents.data ?? []).some((c) => c.content_version_id === termsByTier[tier]!.id));
  const { data: u } = await supabase.auth.getUser();
  const initial = { ...(ob ?? {}), full_name: ob?.full_name ?? s.displayName ?? "", email: ob?.email ?? u.user?.email ?? "", equipment_text: ((ob?.equipment as string[] | undefined) ?? []).join(", ") };
  return (
    <main id="main" className="ob">
      <Wordmark size={30} />
      <header><h1 className="display ob-title">נעים להכיר</h1><p className="muted">שלושה שלבים קצרים, ואז אור בונה לך תוכנית אישית. אפשר לעצור ולחזור; הפרטים נשמרים.</p></header>
      <Wizard initial={initial} revision={Number(ob?.revision ?? 0)} assignedTier={assignedTier} health={health} healthDone={healthDone} termsByTier={termsByTier} termsDone={termsDone} />
    </main>
  );
}
