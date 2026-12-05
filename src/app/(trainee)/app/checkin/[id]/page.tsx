import Link from "next/link";
import { notFound } from "next/navigation";
import { requireTrainee } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { must } from "@/lib/supabase/must";
import { formatShortDate } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import { CheckinForm } from "./checkin-form";
import "./checkin.css";

export const metadata = { title: "שאלון מעקב" };

export default async function CheckinPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireTrainee();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id) || !s.relationshipId) notFound();
  const supabase = await supabaseServer();
  const c = must(await supabase.from("checkins").select("id, status, scheduled_date, period_start, overdue_at, submitted_at").eq("id", id).maybeSingle(), true);
  if (!c) notFound();
  const n = await supabase.rpc("nutrition_settings_v1", { p_relationship_id: s.relationshipId });
  const mode = (n.data as { protein_mode?: string }[] | null)?.[0]?.protein_mode ?? "hidden";
  return (
    <div className="stack" style={{ gap: 20, maxWidth: 760, marginInline: "auto", width: "100%" }}>
      <header className="page-head"><div><p className="meta"><Link href="/app">היום</Link></p><h1>שאלון מעקב</h1>
        <p>על השבוע שמתחיל ב־<bdi className="num">{formatShortDate(c.period_start + "T12:00:00Z")}</bdi>{c.status === "overdue" ? " · המועד עבר, אפשר עדיין למלא" : ""}</p></div></header>
      {c.status === "submitted" ? (
        <section className="panel stack" role="status"><p className="banner banner--ok"><Icon name="check" />השאלון נשלח ב־<bdi className="num">{formatShortDate(c.submitted_at!)}</bdi>. אור תראה אותו בפרופיל שלך.</p><Link className="btn btn--quiet" href="/app" style={{ justifySelf: "start" }}>חזרה להיום</Link></section>
      ) : <CheckinForm id={c.id} proteinMode={mode} />}
    </div>
  );
}
