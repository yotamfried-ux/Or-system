import { isUuid } from "@/lib/uuid";
import {Collection} from "@/components/collection/field";
import { Upload } from "@/components/media";
import Link from "next/link";
import { PageTitle } from "@/components/ui/page-title";
import { notFound } from "next/navigation";
import { requireService } from "@/lib/session";
import { requestDb } from "@/lib/db/server";
import { must } from "@/lib/db/must";
import { formatShortDate } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import { asUser } from "@/server/trainee";
import { Answers, type Submitted } from "./answers";
import { CheckinForm, DraftDone } from "./checkin-form";
import "./checkin.css";

export const metadata = { title: "שאלון מעקב" };

export default async function CheckinPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireService();
  const { id } = await params;
  if (!isUuid(id) || !s.relationshipId) notFound();
  const storeDb = await requestDb();
  const c = must(await storeDb.from("checkins").select("id, status, scheduled_at, scheduled_date, period_start, overdue_at, submitted_at, weight_kg, average_steps, protein_grams, measurements, scores, worked, challenge, outlook, protein_goal, preparation, pain, pain_notes").eq("id", id).maybeSingle(), true);
  if (!c) notFound();
  const n = await storeDb.rpc("nutrition_settings_v1", { p_relationship_id: s.relationshipId });
  const days=(Date.parse(c.scheduled_date)-Date.parse(c.period_start))/86400000;
  const weekly=days===7;
  const monthly=days>=28;
  // A weekly questionnaire that may not be filled in is hidden by the database. The videos belong to PREMIUM only.
  const videos=weekly && !!(n.data as {technique_video_available:boolean}[]|null)?.[0]?.technique_video_available;
  const mode = (n.data as { protein_mode?: string }[] | null)?.[0]?.protein_mode ?? "hidden";
  const { others, log } = await asUser(async (db) => ({
    others: c.status !== "submitted" ? [] : (await db.query<{ id: string; day: string; earlier: boolean }>(`
      (select id,scheduled_date::text as day,true as earlier from checkins where relationship_id=$1 and status='submitted' and (scheduled_at,id)<($2,$3) order by scheduled_at desc,id desc limit 1)
      union all
      (select id,scheduled_date::text,false from checkins where relationship_id=$1 and status='submitted' and (scheduled_at,id)>($2,$3) order by scheduled_at,id limit 1)`,
      [s.relationshipId, c.scheduled_at, c.id])).rows,
    log: c.status === "submitted" || mode === "hidden" ? null : (await db.query<{ average: number; days: number }>(
      "select round(avg(grams))::int as average,count(*)::int as days from protein_entries where relationship_id=$1 and consumed_on>=$2 and consumed_on<$3 having count(*)>0",
      [s.relationshipId, c.period_start, c.scheduled_date])).rows[0] ?? null,
  }));
  return (
    <div className="stack" style={{ gap: 20, maxWidth: 760, marginInline: "auto", width: "100%" }}>
      <header className="page-head"><div><PageTitle parent="/app">שאלון מעקב</PageTitle>
        <p>{weekly?"שבועי":monthly?"חודשי":"דו־שבועי"} · לתקופה <bdi className="num">{formatShortDate(c.period_start)}</bdi> עד <bdi className="num">{formatShortDate(c.scheduled_date)}</bdi>{c.status === "overdue" ? " · המועד עבר, אפשר עדיין למלא" : ""}</p></div></header>
      {c.status === "submitted" ? (
        <><DraftDone account={s.userId} id={c.id} /><section className="panel stack" role="status"><p className="banner banner--ok"><Icon name="check" /><span>השאלון נשלח ב־<bdi className="num">{formatShortDate(c.submitted_at!)}</bdi>. אור תראה אותו בפרופיל שלך.</span></p><Link className="btn btn--quiet" href="/app" style={{ justifySelf: "start" }}>חזרה להיום</Link></section>
        <Answers c={c as Submitted} />
        {others.length > 0 && <nav className="row" aria-label="שאלונים שנשלחו">{others.map((o) => <Link key={o.id} className="btn btn--quiet" href={`/app/checkin/${o.id}`}>{o.earlier ? "לשאלון הקודם" : "לשאלון הבא"} · <bdi className="num">{formatShortDate(o.day + "T12:00:00Z")}</bdi></Link>)}</nav>}</>
      ) : <>
        {videos&&<section className="panel stack"><h2>סרטוני טכניקה · עד שלושה בשבוע</h2><Collection point="progress_media"><Upload kind="technique_video"/></Collection></section>}
        {monthly&&<section className="panel stack"><h2>תמונות חודשיות · חזית, פרופיל וגב</h2><Collection point="progress_media"><Upload kind="progress_photo"/></Collection>
          <Link href="/app/progress">הנחיות מדידה, בחירת צד קבוע והיסטוריה</Link></section>}
        <Collection point="checkin"><CheckinForm id={c.id} account={s.userId} log={log} proteinMode={mode} weekly={weekly} monthly={monthly} /></Collection>
      </>}
    </div>
  );
}
